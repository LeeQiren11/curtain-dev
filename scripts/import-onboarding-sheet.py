#!/usr/bin/env python3
"""把《上线资料填写表.xlsx》转成可直接执行的 SQL。

用法：
    python3 scripts/import-onboarding-sheet.py docs/上线资料填写表.xlsx            # 预览
    python3 scripts/import-onboarding-sheet.py docs/上线资料填写表.xlsx --sql      # 输出 SQL

设计：
- 只读、只生成 SQL，不连接数据库（和 generate-permission-batches.py 一样，避免脚本持有密钥）；
- 任何一行填得不完整就整表拒绝，并指出第几行第几列——宁可报错，不可导入半张表；
- 占位值（TODO / PLACEHOLDER / 例）一律拒绝，防止把示例当成真实账号导入。
"""
from __future__ import annotations

import json
import sys

from openpyxl import load_workbook

BAD_MARKERS = ("TODO", "PLACEHOLDER", "待填", "示例", "example")
COUNTRIES = {"VN", "ID"}
PAY_TYPES = {"bank", "qr"}
CHANNELS = {"whatsapp", "zalo", "messenger", "wechat", "line"}
CURRENCIES = {"VND", "IDR", "USD"}


def q(value: str | None) -> str:
    """SQL 字符串字面量；None → NULL。"""
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def j(value) -> str:
    """jsonb 字面量。"""
    return q(json.dumps(value, ensure_ascii=False)) + "::jsonb"


def bad(value: str | None) -> bool:
    if not value:
        return False
    up = value.upper()
    return any(m.upper() in up for m in BAD_MARKERS)


class Reject(Exception):
    pass


def cell(ws, row: int, col: int) -> str:
    value = ws.cell(row=row, column=col).value
    if value is None:
        return ""
    return str(value).strip()


def read_payment_accounts(ws) -> list[dict]:
    out = []
    for row in range(5, ws.max_row + 1):
        country = cell(ws, row, 1).upper()
        if not country:
            continue
        where = f"「② 收款账户」第 {row} 行"
        kind = cell(ws, row, 2).lower()
        name_zh = cell(ws, row, 3)
        name_en = cell(ws, row, 4)
        name_vi = cell(ws, row, 5)
        account_name = cell(ws, row, 6)
        account_no = cell(ws, row, 7)
        currency = cell(ws, row, 8).upper()
        bank = cell(ws, row, 9)
        branch = cell(ws, row, 10)
        swift = cell(ws, row, 11)
        note = cell(ws, row, 12)

        if country not in COUNTRIES:
            raise Reject(f"{where}：国家只能填 VN 或 ID，现在是「{country}」")
        if kind not in PAY_TYPES:
            raise Reject(f"{where}：收款方式只能填 bank 或 qr，现在是「{kind}」")
        if not name_zh:
            raise Reject(f"{where}：展示名称-中文 必填（客户在付款页看到的就是它）")
        if kind == "bank":
            if not account_name:
                raise Reject(f"{where}：银行转账必须填户名")
            if not account_no:
                raise Reject(f"{where}：银行转账必须填账号")
            if not account_no.replace(" ", "").isdigit():
                raise Reject(f"{where}：账号应为纯数字，现在是「{account_no}」")
        if currency not in CURRENCIES:
            raise Reject(f"{where}：币种只能填 VND / IDR / USD，现在是「{currency}」")
        for label, value in (("户名", account_name), ("账号", account_no), ("银行名称", bank), ("备注", note)):
            if bad(value):
                raise Reject(f"{where}：{label} 里还有占位字样「{value}」，请填真实信息")

        label = {"zh": name_zh}
        if name_en:
            label["en"] = name_en
        if name_vi:
            label["vi"] = name_vi
        details = {}
        if bank:
            details["bank"] = bank
        if branch:
            details["branch"] = branch
        if swift:
            details["swift"] = swift
        if note:
            details["note"] = note

        out.append(
            {
                "country_code": country,
                "type": kind,
                "label": label,
                "account_name": account_name or None,
                "account_no": account_no or None,
                "currency": currency,
                "details": details,
                "row": row,
            }
        )
    return out


def read_contact_channels(ws) -> list[dict]:
    out = []
    for row in range(5, ws.max_row + 1):
        country = cell(ws, row, 1).upper()
        if not country:
            continue
        where = f"「③ 联系方式」第 {row} 行"
        channel = cell(ws, row, 2).lower()
        value = cell(ws, row, 3)
        sort_raw = cell(ws, row, 4)
        enabled_raw = cell(ws, row, 5).lower()

        if country not in COUNTRIES:
            raise Reject(f"{where}：国家只能填 VN 或 ID，现在是「{country}」")
        if channel not in CHANNELS:
            raise Reject(f"{where}：渠道只能填 {'/'.join(sorted(CHANNELS))}，现在是「{channel}」")
        if not value:
            raise Reject(f"{where}：链接或号码必填")
        if bad(value):
            raise Reject(f"{where}：链接里还有占位字样「{value}」，请填真实链接")
        if channel != "wechat" and not value.lower().startswith("http"):
            raise Reject(f"{where}：{channel} 需要完整链接（以 http 开头），现在是「{value}」")
        try:
            sort = int(sort_raw) if sort_raw else 1
        except ValueError:
            raise Reject(f"{where}：显示顺序要填数字，现在是「{sort_raw}」") from None
        enabled = enabled_raw in ("yes", "y", "是", "true", "1", "")

        out.append(
            {"country_code": country, "channel": channel, "value": value, "sort": sort, "enabled": enabled, "row": row}
        )
    return out


def read_settings(ws) -> list[dict]:
    out = []
    for row in range(4, ws.max_row + 1):
        key = cell(ws, row, 1)
        value = cell(ws, row, 2)
        if not key or not value:
            continue
        where = f"「④ 系统配置」第 {row} 行"
        if bad(value):
            raise Reject(f"{where}：值里还有占位字样「{value}」")
        if key in ("payment_variance_threshold",):
            try:
                float(value)
            except ValueError:
                raise Reject(f"{where}：{key} 必须是小数，如 0.01") from None
        if key in ("payment_expire_hours", "auto_complete_days", "review_reminder_hours"):
            if not value.isdigit():
                raise Reject(f"{where}：{key} 必须是整数")
        if key == "allow_machine_translation" and value.lower() not in ("true", "false"):
            raise Reject(f"{where}：{key} 只能是 true 或 false")
        out.append({"key": key, "value": value, "row": row})
    return out


def build_sql(accounts, channels, settings) -> str:
    lines = ["-- 由《上线资料填写表》生成，请人工复核后再执行", "begin;", ""]

    if accounts:
        countries = sorted({a["country_code"] for a in accounts})
        lines.append("-- 先停用旧账户，避免占位账号继续展示给客户")
        lines.append(
            "update payment_accounts set is_active = false where country_code in ("
            + ", ".join(q(c) for c in countries)
            + ");"
        )
        lines.append("")
        for a in accounts:
            lines.append(
                "insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, is_active) values ("
                f"{q(a['country_code'])}, {q(a['type'])}, {j(a['label'])}, {q(a['account_name'])}, "
                f"{q(a['account_no'])}, {q(a['currency'])}, {j(a['details'])}, true);"
            )
        lines.append("")

    if channels:
        countries = sorted({c["country_code"] for c in channels})
        lines.append("-- 清掉旧的占位渠道，再写入真实渠道")
        lines.append(
            "delete from contact_channels where country_code in ("
            + ", ".join(q(c) for c in countries)
            + ");"
        )
        for c in channels:
            lines.append(
                "insert into contact_channels (country_code, channel, value, sort, enabled) values ("
                f"{q(c['country_code'])}, {q(c['channel'])}, {q(c['value'])}, {c['sort']}, "
                f"{'true' if c['enabled'] else 'false'});"
            )
        lines.append("")

    for s in settings:
        raw = s["value"]
        if s["key"] == "allow_machine_translation":
            literal = "true" if raw.lower() == "true" else "false"
        elif s["key"] in ("payment_expire_hours", "auto_complete_days", "review_reminder_hours"):
            literal = raw
        else:
            literal = raw
        lines.append(
            f"insert into app_settings (key, value) values ({q(s['key'])}, {q(literal)}::jsonb) "
            f"on conflict (key) do update set value = excluded.value, updated_at = now();"
        )

    lines.append("")
    lines.append("commit;")
    return "\n".join(lines)


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    path = sys.argv[1]
    emit = "--sql" in sys.argv

    wb = load_workbook(path, data_only=True)
    try:
        accounts = read_payment_accounts(wb["② 收款账户"])
        channels = read_contact_channels(wb["③ 联系方式"])
        settings = read_settings(wb["④ 系统配置"])
    except Reject as exc:
        print(f"✗ 拒绝导入：{exc}")
        return 1

    print(f"收款账户 {len(accounts)} 条")
    for a in accounts:
        print(f"  · {a['country_code']} {a['type']} {a['label'].get('zh')} {a['currency']} 尾号…{(a['account_no'] or '')[-4:]}")
    print(f"联系方式 {len(channels)} 条")
    for c in channels:
        print(f"  · {c['country_code']} {c['channel']} {c['value']} 顺序{c['sort']} {'启用' if c['enabled'] else '停用'}")
    print(f"系统配置 {len(settings)} 条")
    for s in settings:
        print(f"  · {s['key']} = {s['value']}")

    if not (accounts or channels or settings):
        print("\n表里还没有内容，先填写再导入。")
        return 0

    if accounts:
        placeholder = [a for a in accounts if not a["account_no"] and a["type"] == "bank"]
        if placeholder:
            print("\n✗ 有银行账户没填账号")
            return 1

    sql = build_sql(accounts, channels, settings)
    if emit:
        print("\n" + sql)
    else:
        print("\n（预览模式；加 --sql 输出可执行 SQL）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())