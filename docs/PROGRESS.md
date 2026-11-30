# 项目接手进度

## 2026-11-30：任务0基线

- 权威仓库：LeeQiren11/curtain-dev；本地独立目录为当前工作区 curtain-dev，桌面旧文件保留。
- 当前任务分支 task1-permission-hardening，提交 a6595a565a556be240c26d158965b145fd010539。
- 已取得独立工作副本并安装依赖；安装输出 added 500 packages, audited 502 packages。
- 已实际执行 npm run verify：四语言277键一致；lint通过；typecheck通过；18个测试文件、82条单元测试通过。
- 完整构建：未验证（负责人提供完整结果前的当前验收状态）；此前本机运行失败记录保留。首次编译及122个页面生成完成，最后因本机文件安全保护中断；后续分别出现 state lock timeout 和 SAFE_DELETE_BULK_CONFIRM_REQUIRED。不得将编译成功当成完整构建成功。
- npm run check:secrets 单独执行退出0，输出“检查1项”。仅检查现存浏览器产物中的服务端密钥变量名；实际密钥值未注入检查环境，且产物来自中断构建，不构成完整密钥泄漏验收。
- npm audit返回eslint/minimatch共2项moderate问题；尚未升级，不运行强制修复。
- 数据库与真实接口测试：未运行；未连接云端数据库。
- 0011与050/051仍是既有分支内容；历史387/387事务回滚演练不代表本次运行或持久迁移。

## 安全拦截记录与边界

- 来源：npm run build -> workspace web -> next build。
- 最近日志唯一列明目标：当前工作副本 apps/web/.next/trace-build；count=50、threshold=50、scope=turn、targetCount=1。count为保护计数，不是该目录内部文件数量。
- 早先日志还列出npm历史日志删除和系统临时编译缓存删除，并省略2388项；因此现有输出无法还原完整历史删除路径清单，不能断言所有目标均为构建产物。
- 未删除旧文件、未删除构建目录、未修改安全保护。不重跑构建取得清单，不通过新目录规避拦截。

## 任务1：正在准备

- 静态审查发现客户可按现有行策略直读tracking_points的battery_pct/tag_id/raw列；管理员对leads/quotes/chat_links缺少只读策略，quote_items随quotes可见性受影响。
- 计划新增权限失败测试，取得实际失败证据后才实现新迁移；不修改0001–0010，不弱化旧测试。
- 当前尚未新增权限迁移，尚未运行pgTAP，任务1未验收、未合并。
- 仓库用户按角色读安全投影；手册未明确用户到物理仓库映射，不擅自新增模型。

## 2026-11-30 负责人澄清与任务1范围修正

- DECISIONS原“已批准业务默认”撤销：此前仅推定接手文件代表批准，无独立批准人或确认时间。所有业务默认均改待确认；尤其少付阈值优先级、站内信模型、短收结算不得实施。
- 新增052_disabled_rpc_and_warehouse_cost.test.sql：18个客户端业务RPC × 四停用角色及缺profile/空UID两类NULL身份，共108条严格forbidden_role断言；另2条NULL角色断言与2条仓库成本/投影断言，拟112条。尚未运行，不算失败证据。
- 052仅覆盖18个客户端业务入口，不等于全部fn_*函数；内部RPC执行拒绝、权限辅助函数只返回安全空值的契约须分别盘点后补测试，不能强行把正常辅助函数要求成抛异常。
- 053为另发现的管理员客服只读问题，依据0006中leads/quotes/chat_links策略缺admin及手册16.1；不计入任务1a/1b验收，不推进该修复。
- 测试环境拟采用本机Docker+Supabase CLI的独立本地数据库，负责人先准备Docker Desktop启动可用；尚未安装/启动CLI及容器。不使用dev托管库试跑，不连接staging/prod。红灯环境只应用0001–0010，随后同环境应用既有0011验证绿灯；不改历史迁移文件，不写新修复迁移，直至红灯证据取得。

## 2026-11-30 从头复核：运行失败根因

- 当前本地副本不是干净的main：分支为task1-permission-hardening，HEAD a6595a5；有本轮未提交文档、测试与脚本。它适合任务1审查，不适合当作“原项目能否运行”的干净基线。
- 当前副本缺少 apps/web/.env.local、supabase/config.toml、infra/server/.env；因此不能直接按README启动、链接数据库或部署。当前无Docker、supabase CLI、psql，不能在Mac本机跑数据库验证。
- README本地启动要求先npm ci、复制.env.example到apps/web/.env.local并填写dev Supabase信息；数据库部分要求首次npx supabase init、确认dev后link、db push。此前没有完成这条前置链路，却尝试在SQL Editor直接跑pgTAP脚本，属于运行方式错误。
- 052使用临时表和动态throws_ok，设计目标是pgTAP/psql单连接的事务测试，不是Supabase SQL Editor的可靠执行入口；42P01只能记为执行方式失败，不能记权限失败。未清理数据库，不能猜测是否有残留。
- Docker不可用不是代码错误；GitHub CI web历史有成功证据，database job曾在读取supabase-stub.sql前因工作目录权限失败，属于CI执行环境问题，不能记pgTAP失败或通过。
- 完整构建：当前工作区仍未验证；本机安全保护阻止过构建。仓库历史25e3e24的干净克隆和对应GitHub web CI有构建成功记录，但不是当前task1工作区的新证据。
- 开发库截图显示迁移登记0001–0010、没有0011；分支0011来自6d5e5ed，仅在task1分支，未采用。不能把0011当修复后对比。
- 密钥曾在聊天暴露后已由负责人停用并创建新版；当前本地副本未发现env文件，未读取或使用任何密钥。

## 正确恢复顺序

1. 先保留当前task1副本用于审查，另以远端main建立干净运行基线；不把旧zip当基线。
2. 负责人本人在干净基线填写apps/web/.env.local；只用开发项目，确认变量名、URL和新版公开/秘密密钥，不把值发聊天。
3. 先运行不触发构建的check:i18n、lint、typecheck、test；dev启动后只验四语公开页。
4. 数据库改用GitHub CI或单连接psql工具链；不在SQL Editor运行pgTAP临时表脚本，不把db push或重建脚本指向staging/prod。CI database job需先修工作目录权限，再取得任务1红灯证据。
5. 任务1红灯后才审查/选择0011或新迁移；任务2、3按顺序；完整构建由负责人自行运行并提供来源/提交/运行编号。
6. 任务7预发布仍未开始，prod禁止连接。

- 新增 supabase/scripts/generate-permission-batches.py，仅生成SQL，不连接数据库；生成 tests/manual-052/00_preflight.sql 及01–07独立测试批次。
- 00只读核对测试残留；01–06各包含18业务RPC和NULL角色断言；07独立检查仓库底表成本读取（允许数据库权限拒绝或无可见成本），不要求尚未批准的0011视图存在。
- 每批显式BEGIN/ROLLBACK，自带夹具；显式pg_temp路径，不依赖前批临时表；存在旧夹具就停止，不清理。无跨批共享事务。事务回滚不保证序列计数或外部触发器副作用可逆，执行前仍需核对dev环境。
- 静态检查通过：Python AST、8文件数量、6批各18RPC、7批ROLLBACK。数据库未运行，不能承诺SQL Editor兼容或计入失败证据。前述“SQL Editor换连接”解释无证据，已撤回为未确认原因。

## 2026-11-30 0011来源核对与运行前提

- 0011不是main内容，也不是本轮新写。Git记录显示文件首次出现于提交 `6d5e5ed92857032677a66bd452634f488338324c`，作者 LeeQiren11，时间 2026-11-29T19:46:48+07:00，提交标题 `fix(task1): add isolated permission-hardening migration 0011`；当前只在 `task1-permission-hardening` 分支历史中，当前HEAD为 `a6595a565a556be240c26d158965b145fd010539`。在负责人审查前不将0011视为已采用修复，也不运行其作为“修复后”对比。
- 0011静态作用：对既有15个SECURITY DEFINER业务函数的已安装定义做NULL角色保护文本替换；重建sub_order_items查询策略；新增仅含id/sub_order_id/sku_id/qty的仓库投影视图并授权authenticated。没有新增表、列、枚举、角色或业务函数。具体清单见本轮汇报。
- Docker当前未安装（`docker --version`返回 command not found）；尚未安装或启动Docker Desktop、Supabase CLI，未执行数据库测试。
- 运行方案待负责人回答Docker状态：优先本机Docker+Supabase CLI隔离库；核对并取消本地supabase远程链接后，所有重建仅作用于本机容器。若本人不使用Docker，则等待负责人提供GitHub CI编号；不使用staging/prod，也不拿托管dev做会重建库的测试。

- 用户允许任务1–3先以test/lint/typecheck/pgTAP推进，完整构建没有证据始终写未通过或未验证。
- 任务7预发布不得开始；生产环境不得连接。
- 本人触发的GitHub Actions只有取得运行编号、提交、环境和完整结果后才能引用，明确记录负责人触发，不冒充本地执行。
