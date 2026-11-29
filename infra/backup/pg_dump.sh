#!/bin/sh
# =====================================================================
# 业务库每日备份（14.3、16.4）。在 Supabase 免费档没有可下载的每日备份时使用；
# 升级到带备份的付费档后可保留作为第二份异地备份。
# 用法（服务器宿主机 crontab，每天 UTC 19:00 = 越南/印尼凌晨）：
#   0 19 * * * cd /opt/curtain/infra/backup && ./pg_dump.sh >> backup.log 2>&1
# 依赖：Docker。连接串取自 ../server/.env 的 SUPABASE_DB_URL。
# 恢复演练：见 docs/DEPLOY.md §8。
# =====================================================================
set -eu
cd "$(dirname "$0")"
. ../server/.env
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL 未设置}"
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p ../../backups
STAMP=$(date -u +%Y%m%d-%H%M)
docker run --rm -v "$(cd ../../backups && pwd)":/b postgres:17-alpine \
  pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-privileges \
  --schema=public --schema=auth --schema=storage -f "/b/curtain-$STAMP.dump"
find ../../backups -name 'curtain-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "[$STAMP] backup ok"
# TODO: 将 backups 目录同步到另一处存储（如 Cloudflare R2），实现异地备份
