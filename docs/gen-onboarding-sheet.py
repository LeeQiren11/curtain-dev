"""生成《上线资料填写表》——把要负责人提供的信息整理成一张可填的表。

设计原则：
1. 只问必须的，不问能推出来的；
2. 每项写清"填什么格式""去哪儿拿""不填会怎样"；
3. 敏感项（密钥）明确写"不要填在这张表里"，避免密钥流入聊天或仓库。
"""
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

DARK = "1A1A1A"
LIGHT = "F5F5F5"
HEAD_FILL = PatternFill("solid", fgColor=DARK)
SUB_FILL = PatternFill("solid", fgColor="E8E8E8")
THIN = Side(style="thin", color="CCCCCC")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

wb = Workbook()

# ---------------------------------------------------------------- 说明页
ws = wb.active
ws.title = "① 先读我"
ws.column_dimensions["A"].width = 4
ws.column_dimensions["B"].width = 22
ws.column_dimensions["C"].width = 96

rows = [
    ("title", "上线资料填写表"),
    ("sub", "窗帘软装共享选材平台 · velunofabrics.com"),
    ("blank", ""),
    ("h", "怎么用这张表"),
    ("p", "1. 只填三张表：「② 收款账户」「③ 联系方式」「④ 系统配置」。"),
    ("p", "2. 每张表的第 1 行是表头，请从第 2 行开始逐行填；不需要的行留空即可。"),
    ("p", "3. 填完保存，把文件发回给我，我直接导入数据库并做发布。"),
    ("p", "4. 灰色底纹的列是「说明」，不用填。"),
    ("blank", ""),
    ("h", "三个重要提醒"),
    ("warn", "不要在表里填任何密钥（API Key、Secret、密码）。密钥一旦出现在聊天或表格里就等于泄露。"),
    ("p", "   —— 表格只需要「公开信息」：账号、链接、二维码图片。"),
    ("warn", "二维码图片不要贴在 Excel 里，直接给我图片文件，或告诉我它放在哪个目录。"),
    ("p", "   —— Excel 压缩图片会失真，扫码会失败。"),
    ("warn", "收款账号填错会导致客户打款打丢，请务必核对两遍。"),
    ("p", "   —— 填完我会先给你一个预览页，你确认后才真正上线。"),
    ("blank", ""),
    ("h", "不需要你提供的东西"),
    ("p", "· Supabase / 数据库密钥 —— 我已经配好，不需要你给。"),
    ("p", "· 服务器 / 域名 —— 已在 Cloudflare 和 ChatGPT Sites 上跑着。"),
    ("p", "· GPS 追踪 —— 已取消，改用人工上传物流进度。"),
    ("blank", ""),
    ("h", "下面这些我后续会主动问你，先不用填"),
    ("p", "· 真实厂家资料（名称、简介、产能、认证）—— 有厂家入驻时再录。"),
    ("p", "· 面料产品与价格 —— 可以先小批量试录，跑通再批量。"),
    ("p", "· 法务条款文案（隐私政策、服务条款）—— 需要律师出稿。"),
]

r = 1
for kind, text in rows:
    cell = ws.cell(row=r, column=2 if kind in ("h", "p", "warn") else 2, value=("" if kind == "blank" else text))
    if kind == "title":
        cell.font = Font(size=20, bold=True, color=DARK)
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
    elif kind == "sub":
        cell.font = Font(size=11, color="666666")
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
    elif kind == "h":
        cell.font = Font(size=13, bold=True, color=DARK)
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
        ws.row_dimensions[r].height = 26
    elif kind == "warn":
        cell.font = Font(size=11, bold=True, color="B00000")
        cell.alignment = Alignment(wrap_text=True, vertical="top")
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
        ws.row_dimensions[r].height = 20
    elif kind == "p":
        cell.font = Font(size=11)
        cell.alignment = Alignment(wrap_text=True, vertical="top")
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
        ws.row_dimensions[r].height = 18
    r += 1

# ---------------------------------------------------------------- 收款账户
PAY_HEADERS = [
    ("国家", 10, "填国家代码：VN（越南）/ ID（印尼）"),
    ("收款方式", 12, "填 bank（银行转账）或 qr（扫码）"),
    ("展示名称-中文", 20, "客户在付款页看到的名字，如「银行转账」"),
    ("展示名称-英文", 22, "同上，英文。越南客户主要看越南语，英文可留空自动回退"),
    ("展示名称-越南语", 22, "越南客户看这个，建议填"),
    ("户名", 26, "银行账户的持有人全名，必须与银行记录完全一致"),
    ("账号", 26, "银行账号，纯数字，不要加空格或横线"),
    ("币种", 10, "VND / IDR / USD"),
    ("银行名称", 24, "如 Vietcombank、Bank Central Asia (BCA)"),
    ("分行/支行", 24, "可选。有的银行需要，填在 details.branch"),
    ("SWIFT", 18, "可选。跨境电汇才需要"),
    ("备注", 30, "可选。客户付款时需注意的其他信息"),
]

ws2 = wb.create_sheet("② 收款账户")
ws2.cell(row=1, column=1, value="收款账户（一行一个账户；同一国家可以有多个）").font = Font(size=14, bold=True)
ws2.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(PAY_HEADERS))
ws2.cell(row=2, column=1, value="客户下单后看到的收款信息就来自这里。填错会导致打款打丢，请核对两遍。").font = Font(
    size=10, color="B00000"
)
ws2.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(PAY_HEADERS))

for i, (name, width, hint) in enumerate(PAY_HEADERS, start=1):
    ws2.column_dimensions[get_column_letter(i)].width = width
    c = ws2.cell(row=3, column=i, value=name)
    c.font = Font(bold=True, color="FFFFFF", size=11)
    c.fill = HEAD_FILL
    c.border = BORDER
    c.alignment = Alignment(horizontal="center", vertical="center")
ws2.row_dimensions[3].height = 24

for i, (_n, _w, hint) in enumerate(PAY_HEADERS, start=1):
    ws2.cell(row=4, column=i, value=hint).font = Font(size=9, color="777777")
    ws2.cell(row=4, column=i).fill = SUB_FILL
    ws2.cell(row=4, column=i).border = BORDER
    ws2.cell(row=4, column=i).alignment = Alignment(wrap_text=True, vertical="top")
ws2.row_dimensions[4].height = 40

for row in range(5, 15):
    for col in range(1, len(PAY_HEADERS) + 1):
        ws2.cell(row=row, column=col).border = BORDER

dv_country = DataValidation(type="list", formula1='"VN,ID"', allow_blank=True)
dv_type = DataValidation(type="list", formula1='"bank,qr"', allow_blank=True)
dv_cur = DataValidation(type="list", formula1='"VND,IDR,USD"', allow_blank=True)
for dv, col in ((dv_country, "A"), (dv_type, "B"), (dv_cur, "H")):
    ws2.add_data_validation(dv)
    dv.add(f"{col}5:{col}14")

# ---------------------------------------------------------------- 联系方式
CON_HEADERS = [
    ("国家", 10, "VN / ID，或填 ALL 表示所有国家通用"),
    ("渠道", 14, "whatsapp / zalo / messenger / wechat / line"),
    ("链接或号码", 40, "WhatsApp 填 https://wa.me/84xxxxxxxxx；Zalo 填 https://zalo.me/84xxxxxxxxx"),
    ("显示顺序", 10, "数字，越小越靠前；越南 Zalo 一般 1，WhatsApp 2"),
    ("是否启用", 12, "填 yes / no"),
]

ws3 = wb.create_sheet("③ 联系方式")
ws3.cell(row=1, column=1, value="联系方式（右下角悬浮按钮）").font = Font(size=14, bold=True)
ws3.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(CON_HEADERS))
ws3.cell(row=2, column=1, value="站内网页聊天已取消。没有真实联系方式时按钮不显示，这是正常状态。").font = Font(
    size=10, color="777777"
)
ws3.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(CON_HEADERS))

for i, (name, width, hint) in enumerate(CON_HEADERS, start=1):
    ws3.column_dimensions[get_column_letter(i)].width = width
    c = ws3.cell(row=3, column=i, value=name)
    c.font = Font(bold=True, color="FFFFFF", size=11)
    c.fill = HEAD_FILL
    c.border = BORDER
    c.alignment = Alignment(horizontal="center", vertical="center")
ws3.row_dimensions[3].height = 24

for i, (_n, _w, hint) in enumerate(CON_HEADERS, start=1):
    ws3.cell(row=4, column=i, value=hint).font = Font(size=9, color="777777")
    ws3.cell(row=4, column=i).fill = SUB_FILL
    ws3.cell(row=4, column=i).border = BORDER
    ws3.cell(row=4, column=i).alignment = Alignment(wrap_text=True, vertical="top")
ws3.row_dimensions[4].height = 40

for row in range(5, 13):
    for col in range(1, len(CON_HEADERS) + 1):
        ws3.cell(row=row, column=col).border = BORDER

dv_c2 = DataValidation(type="list", formula1='"VN,ID,ALL"', allow_blank=True)
dv_ch = DataValidation(type="list", formula1='"whatsapp,zalo,messenger,wechat,line"', allow_blank=True)
dv_yn = DataValidation(type="list", formula1='"yes,no"', allow_blank=True)
for dv, col in ((dv_c2, "A"), (dv_ch, "B"), (dv_yn, "E")):
    ws3.add_data_validation(dv)
    dv.add(f"{col}5:{col}12")

# ---------------------------------------------------------------- 系统配置
SYS_HEADERS = [
    ("配置项", 34, "固定值，请勿修改"),
    ("当前值", 14, "改这里"),
    ("说明", 78, "这一项影响什么"),
]
SYS_ROWS = [
    ("payment_variance_threshold", "0.01", "实收与应付的差额比例上限。超过则需管理员二次确认。0.01 = 1%。"),
    ("payment_expire_hours", "72", "下单后多久内必须提交付款凭证，超时订单自动取消（小时）。"),
    ("auto_complete_days", "7", "货物签收后客户无异议，自动完成订单的天数。"),
    ("review_reminder_hours", "24", "凭证提交后多久未审核就提醒财务（小时）。"),
    ("allow_machine_translation", "false", "前台是否显示未校对的机器翻译。建议保持 false。"),
]

ws4 = wb.create_sheet("④ 系统配置")
ws4.cell(row=1, column=1, value="系统配置（有默认值，不确定就保持不动）").font = Font(size=14, bold=True)
ws4.merge_cells(start_row=1, start_column=1, end_row=1, end_column=3)
ws4.cell(row=2, column=1, value="这些直接决定业务规则。改错了会影响真实订单，不确定就留空不填。").font = Font(
    size=10, color="777777"
)
ws4.merge_cells(start_row=2, start_column=1, end_row=2, end_column=3)

for i, (name, width, hint) in enumerate(SYS_HEADERS, start=1):
    ws4.column_dimensions[get_column_letter(i)].width = width
    c = ws4.cell(row=3, column=i, value=name)
    c.font = Font(bold=True, color="FFFFFF", size=11)
    c.fill = HEAD_FILL
    c.border = BORDER
ws4.row_dimensions[3].height = 24

for idx, (key, current, desc) in enumerate(SYS_ROWS, start=4):
    ws4.cell(row=idx, column=1, value=key).font = Font(size=10)
    ws4.cell(row=idx, column=1).border = BORDER
    ws4.cell(row=idx, column=2, value=current).border = BORDER
    ws4.cell(row=idx, column=2).alignment = Alignment(horizontal="center")
    c = ws4.cell(row=idx, column=3, value=desc)
    c.font = Font(size=9, color="777777")
    c.border = BORDER
    c.alignment = Alignment(wrap_text=True, vertical="top")
    ws4.row_dimensions[idx].height = 30

# ---------------------------------------------------------------- 待办
TODO_HEADERS = [
    ("事项", 26, ""),
    ("需要谁出", 18, ""),
    ("状态", 12, ""),
    ("说明", 72, ""),
]
TODO_ROWS = [
    ("真实收款账户", "你 / 财务", "等待", "② 表；没有它不能开门，客户会看到占位账号"),
    ("客服联系方式", "你", "等待", "③ 表；没有它右下角按钮不显示，不影响下单"),
    ("隐私政策与服务条款", "律师", "等待", "A6 合规页；上线前必须有，否则有法律风险"),
    ("真实厂家资料", "你 / 厂家", "等待", "厂家入驻后录；现在是测试面料厂"),
    ("真实产品与价格", "你 / 厂家", "等待", "建议先录 5–10 个跑通，再批量"),
    ("人工物流进度录入", "我", "开发中", "替代 GPS；工厂/仓库手动填节点与时间"),
    ("阶段 B 开门", "我", "已批准", "ENTRY_LOCKDOWN 改 false；等收款账户就绪"),
]

ws5 = wb.create_sheet("⑤ 待办与状态")
for i, (name, width, _h) in enumerate(TODO_HEADERS, start=1):
    ws5.column_dimensions[get_column_letter(i)].width = width
    c = ws5.cell(row=1, column=i, value=name)
    c.font = Font(bold=True, color="FFFFFF", size=11)
    c.fill = HEAD_FILL
    c.border = BORDER

for idx, (item, who, status, note) in enumerate(TODO_ROWS, start=2):
    ws5.cell(row=idx, column=1, value=item).font = Font(size=10, bold=True)
    ws5.cell(row=idx, column=2, value=who).font = Font(size=10)
    sc = ws5.cell(row=idx, column=3, value=status)
    sc.font = Font(size=10, color="B00000" if status == "等待" else "666666")
    sc.alignment = Alignment(horizontal="center")
    nc = ws5.cell(row=idx, column=4, value=note)
    nc.font = Font(size=9, color="777777")
    nc.alignment = Alignment(wrap_text=True, vertical="top")
    for col in range(1, 5):
        ws5.cell(row=idx, column=col).border = BORDER
    ws5.row_dimensions[idx].height = 26

out = "/Users/pl/WorkBuddy/spaces/2026_11_27_00-01-17/curtain-dev/docs/上线资料填写表.xlsx"
wb.save(out)
print(out)