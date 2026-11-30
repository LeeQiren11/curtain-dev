#!/usr/bin/env bash
# =====================================================================
# 本地数据库验证：从空库按顺序执行全部迁移与种子，再运行 pgTAP 权限测试。
# 用于没有 Docker / Supabase CLI 的环境（例如 CI 外的临时机器）。
# 连接：默认使用本机 unix socket（可用 PGHOST、PGUSER 覆盖）。
# 依赖：PostgreSQL 16（含 pgtap 扩展包，如 postgresql-16-pgtap）。
# 注意：只连接本机 localhost 的开发库，不要指向 staging 或 prod。
# 用法：bash supabase/scripts/verify-local.sh
# =====================================================================
set -euo pipefail

DB="${VERIFY_DB:-curtain_verify}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -U "${PGUSER:-postgres}" -d "$DB")

# ---- CI 自愈（A12）----------------------------------------------------------
# 在 GitHub Actions 中以 postgres 用户运行时，仓库位于 /home/runner 下，
# psql 读取仓库内 SQL 会报 Permission denied（run 46474873357 job 142046220762 实证），
# 此时一条断言都跑不到。先复制到临时目录再执行：临时目录对任何用户可读。
# 只改变执行位置，不改变迁移、种子与任何断言；本地执行（无 CI 变量）不受影响。
if [ -z "${VERIFY_RELOCATED:-}" ] && { [ -n "${CI:-}" ] || [ ! -r "$ROOT/scripts/supabase-stub.sql" ]; }; then
  RELOC="$(mktemp -d)"
  # 先试普通复制；再试 sudo（部分环境 postgres 有 NOPASSWD）；都失败就打印诊断。
  if ! cp -R "$ROOT" "$RELOC/repo" 2>"$RELOC/cp.err"; then
    if sudo -n cp -R "$ROOT" "$RELOC/repo" 2>>"$RELOC/cp.err"; then
      sudo chmod -R a+rX "$RELOC"
    else
      echo "✗ 复制仓库到临时目录失败"
      echo "  用户=$(id -un) ROOT=$ROOT"
      ls -ld "$ROOT" "$(dirname "$ROOT")" "$(dirname "$(dirname "$ROOT")")" 2>&1 | sed 's/^/  /'
      sed 's/^/  cp: /' "$RELOC/cp.err" | head -10
      exit 1
    fi
  else
    chmod -R a+rX "$RELOC"
  fi
  export VERIFY_RELOCATED=1
  exec bash "$RELOC/repo/scripts/verify-local.sh" "$@"
fi

echo "== 重建数据库 $DB"
psql -X -q -U "${PGUSER:-postgres}" -d postgres -c "drop database if exists $DB;" -c "create database $DB;"

echo "== 模拟 Supabase 角色与 auth/storage（仅本地）"
"${PSQL[@]}" -f "$ROOT/scripts/supabase-stub.sql"

for f in "$ROOT"/migrations/*.sql; do
  echo "== 迁移 $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done

echo "== 种子数据"
"${PSQL[@]}" -f "$ROOT/seed.sql" > /dev/null

for t in "$ROOT"/tests/*.test.sql; do
  echo "== pgTAP $(basename "$t")"
  # Supabase 测试环境的 search_path 包含 extensions；这里保持一致
  { echo "set search_path to extensions, public;"; cat "$t"; } > "/tmp/$(basename "$t")"
  out="$(psql -X -U "${PGUSER:-postgres}" -d "$DB" -f "/tmp/$(basename "$t")" 2>&1)"
  echo "$out" | grep -E "^ (ok|not ok)" | sed 's/^/   /' || true
  # 失败条件：有 not ok、有 ERROR、或计划数与实际执行数不一致（pgTAP 的 "Looks like you planned/failed"）
  if echo "$out" | grep -qE "^ *not ok|ERROR:|Looks like you (failed|planned)"; then
    echo "$out"
    echo "✗ $(basename "$t") 失败"
    exit 1
  fi
done
echo "✓ 全部迁移与权限测试通过"
