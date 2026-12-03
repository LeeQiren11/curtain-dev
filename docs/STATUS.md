# 实现状态（对照开发手册 V1.1）

更新：2026-11-29。代码对账基线：`25e3e24bf4f3b67782a7becc48464cad0dec02b0`。本次任务 0 只修改本文件及 README，不修改代码、测试、0001–0010 迁移或手册，不连接数据库，不部署。

## 状态口径与总体结论

- **已实现**：有实际代码，不表示功能正确、完整或已运行。
- **已运行**：在明确提交、环境下实际执行命令，记录结果；单测或构建成功不等于业务端到端验收。
- **已验收**：该任务全部手册验收标准满足且项目负责人确认。历史 feat 提交和代码存在不能替代确认记录。本次没有将任何待修任务标为已验收。
- **未完成/未运行/待确认**必须分别记录，不能用“基本通过”替代。

当前仓库不是可正式上线的完整产品。公开图册、认证、购物车、结算、付款及财务审核已有实际实现；仍有 21 个 PagePlaceholder 页面，且已实现流程存在权限、种子数据及付款提交缺陷。任务 0–6 必须逐个经负责人确认，才能准备 staging；本轮和后续指定预发布均不得触碰 prod。

## 可追溯的运行记录

以下为本次对账前的实际运行/读取证据，不表示任务 0 重新执行了这些测试。

| 提交与环境 | 实际命令/检查 | 已取得结果 | 限制 |
| --- | --- | --- | --- |
| 25e3e24，独立克隆 audit-curtain-dev，2026-11-29 | npm ci --no-audit --no-fund | added 499 packages in 1m | 不是线上运行 |
| 同上 | npm run lint；npm run typecheck | exit 0，无代码错误 | 不覆盖真实登录和数据库交互 |
| 同上 | npm run test | Test Files 18 passed (18)；Tests 82 passed (82) | 不能证明测试未覆盖的权限与业务路径 |
| 同上 | npm run check:i18n | 4 个文件，277 个键，全部一致 | 键一致不等于使用处无硬编码或命名空间错误 |
| 同上，无真实环境密钥 | npm run build | Compiled successfully；生成 122 个静态页面 | 不证明真实 Supabase/邮件/Chatwoot 配置可运行 |
| 同上 | npm run check:secrets | 检查 1 项，浏览器产物未发现服务端密钥 | 本次无真实密钥，只检查服务端密钥变量名 |
| 25e3e24，GitHub Actions run 46259993193 | web job | success，含 build 和占位服务端密钥样本扫描 | 不等于业务验收或部署 |
| 同一 GitHub run | database job | failure；psql 读取 supabase-stub.sql 报 Permission denied | PostgreSQL 16 安装已成功；不是数据库断言失败，断言未跑到 |
| 既有 dev 项目，修复前版本记录 | Node + pg，官方 CA 校验证书，执行现有 pgTAP 文件 | 9 + 61 + 91 + 90 + 37 = 288 通过，测试事务回滚 | 历史 dev 运行，不是本任务重跑，不覆盖审计新发现；staging 未验证 |
| 原开发工作目录，2026-11-29 | npm run build | SAFE_DELETE_BULK_CONFIRM_REQUIRED，中止 | 这是该目录的缓存清理拦截，不能概括成仓库代码不能构建 |
| Playwright 业务端到端 | 未运行 | 仅有 tests/e2e/smoke.spec.ts 的 5 个 smoke 用例 | 全款/定金/财务/客服/工厂闭环未验收 |

本机独立审计时无 psql/PostgreSQL/Docker，未执行会重建本地数据库的 `supabase/scripts/verify-local.sh`。不得把历史验证或 CI 未跑到测试的结果写为本次从空库通过。

## 任务与 git 历史对账

路径简称均相对仓库根目录。下表“未验收”表示完整手册验收/负责人确认尚不能据当前证据认定，不否定已正确实现的部分。

| 任务 | 已实现的证据 | 已运行证据/已知缺口 | 已验收口径 |
| --- | --- | --- | --- |
| T01 骨架 | 9f28b99；Next.js/四语路由、组件、目录、CI | 25e3e24 干净克隆 build/lint 成功；初始提交混入后续任务 | 基础检查通过；流程偏离仍待处理 |
| T02 数据库与种子 | 9f28b99 导入 0001–0010；其中 0001–0005 为基础迁移 | 历史 dev 288 断言通过；seed SKU 与 zod uuid 不兼容；CI 从空库未跑通 | 待任务 2 修复及完整复验 |
| T03 RLS/审计 | 39 张 public 业务表均启用 RLS；0010:26–43 已有 profiles 字段白名单 | NULL role 非封闭校验、warehouse 经 sub_order_items 读取成本；原权限测试未覆盖 | 未完成，待任务 1 |
| T04 认证 | 6a24991；lib/auth/actions.ts、AuthForm 与登录/注册/找回页 | 非占位；有角色单测；登录注册不限流，finance/admin 未强制 AAL2，7角色实登未验收 | 未完成，待任务 4 |
| T05 设计系统 | 87c65d7 补组件预览；components/ui 与 dev/ui | 已编译；三宽度、键盘、真实越南语页面未取得完整验收证据 | 已实现，待专项验收 |
| T06 语言/国家 | 769362d；CountrySelect、LanguageSwitcher、profiles 偏好写回、推荐语言 | 四语键、pick/推荐单测存在；完整浏览器偏好优先级与回退需复验 | 已实现部分，待完整验收 |
| T07 公开图册 | 8843342；首页、factories 列表/详情、products 详情 | 非占位；显式公开字段视图；全页面/接口安全与无障碍仍需专项验收 | 已实现部分，待完整验收 |
| T07A 工厂产品/资料 | 0009/0010 有提交和审核数据库函数 | factory/products/page.tsx、factory/profile/page.tsx 仍占位；上传缩略图未做 | 未完成；不得视作已按序完成 |
| T08 定价 | ec39780；admin/pricing 页面和 actions；0010:480–525 自动重算函数/触发器 | 非占位；历史 dev 有调价核验；完整端到端待复验 | 已实现部分，未完整验收 |
| T09 购物车/订单 | c7681fb；localStorage SKU+数量、结算、fn_create_order RPC | 非占位；单测通过但 seed UUID 被 z.string().uuid() 拒绝 | 未完成，待任务 2 |
| T10 付款凭证 | c3b5742；订单付款页、上传及 fn_submit_payment 调用 | 非占位；选填的必传 RPC 参数被 undefined 省略、原始错误直接输出 | 未完成，待任务 3 的真实 PostgREST 验证 |
| T11 财务 | ed8f1f6 WIP；审核/驳回/二次复核入口、订单对账、五分钟签名、四语邮件、24h供应商幂等键 | 82单测覆盖部分路径；真实邮件/Webhook、超时审核提醒、重复凭证通知、站内信/聊天与全链路未验收 | 未完成，待任务 5；不能因 build 成功认定任务完成 |
| T12 工厂履约 | 0008/0009/0010 拆单及工厂接单/生产/发货函数；2026-12-03 备货单详情页（接单、开工、发货登记、出货照片） | 2026-12-03 0022 补质检返工与 closed | 页面已实现，待端到端验收 |
| T13 仓库 | 数据库有验收、放行和应付计算；2026-12-03 finance/settlements 完成（与 T23 合并） | 实收 SKU 数量模型缺漏 | 结算页已实现，待验收 |
| T14 批次/GPS mock | 批次/拼货/GPS绑定函数、mock同步与轨迹过滤；2026-12-03 批次列表与详情页（0019 补标签入库、解绑、报关资料） | 围栏、通知缺口 | 页面已实现，待端到端验收 |
| T15 追踪 | 2026-12-03：订单页物流节点、包裹 GPS 最新位置、确认收货；送达满 7 天自动完成（0022 + Worker 定时任务） | 真实 GPS 待 T21 | 已实现，待验收 |
| T16 Chatwoot | compose、悬浮入口与 widget 代码 | 无实际部署/供应商契约验证记录 | 未验收 |
| T17 客服/翻译 | 2026-12-03：报价单、代客下单、站内收件箱客户侧栏、消息翻译与“预览译文后发送”（Workers AI 兜底） | Chatwoot Webhook 事件分派仍 TODO（站内对话为主，见 HANDBOOK-REVISIONS.md） | 已实现，待验收 |
| T17A 审核 | 数据库审核函数已存在 | admin/products 占位；自动翻译草稿/校对发布未接 | 未完成 |
| T18 管理后台 | 定价页已实现，其余配置表RLS存在 | 厂家、国家、用户、审计管理仍占位 | 未完成 |
| T19 E2E | 仅 smoke.spec.ts，四语首页与未登录跳转 | 没有真实付款/权限/履约闭环测试 | 未完成 |
| T20 安全/预发布 | 有部分审计、签名、响应头、环境校验 | 限流/MFA、备份恢复、工厂实测、staging全链路未完成 | 未完成；不得操作prod |
| T21–T25 | 部分结构/适配预留 | 真实GPS待供应商文档，二期不提前实施 | 未完成 |
| 第三期 | 2026-12-03 负责人要求提前：finance/reports（国家、工厂、月份、客服绩效） | — | 报表已实现 |
| 电子图册（新增） | 2026-12-03：工厂/管理员上传 PDF 或图片自动生成翻页图册，前台按分类展示 | — | 已实现 |

## 审计 A01–A19 逐项复核（修复前）

“成立”仅针对下面限定的证据；历史审批、远端配置和未执行的场景一律不推断。①明文偏离，②手册未规定而实现自行补充，③规范矛盾/缺漏；②不自动等于代码不安全。

| 编号 | 复核结论 | 当前证据与准确范围 | 后续最小处理/依据 |
| --- | --- | --- | --- |
| A01 | 成立 | git 9f28b99 单次导入10迁移，0009_fulfillment_flow.sql:2–4 标T07A/T12–T14/T17A；factory/products/page.tsx:8、factory/profile/page.tsx:8仍占位，已有ec39780至ed8f1f6 | §0/15/20.2：恢复顺序；不能从同一次提交证明当时是否逐文件运行 |
| A02 | 成立 | ed8f1f6 是main历史中的WIP；该提交STATUS:32–38承认验收未完成 | §0/15：后续隔离任务分支，确认后才合并；无merge提交不能证明从未使用分支 |
| A03 | 成立（静态，未远程复现） | 0001_base.sql:48–51 停用返回NULL；0008_orders_flow.sql:340–347 用NOT IN，515–516授权authenticated；App守卫不阻止直接RPC | §5/9.2：任务1逐个函数fail-closed并新增停用角色矩阵；不把提交函数有额外ELSE拦截的路径一概判绕过 |
| A04 | 成立（静态） | 0003_orders.sql:127–133有成本；0006_rls_policies.sql:209–217让仓库跟随备货单读取明细整行 | §16.1：任务1限制底表，受限视图需名称确认，不放宽RLS |
| A05 | 成立 | lib/order/payment-actions.ts:28–37省略选填键；0010_review_fixes.sql:128–136对应参数无DEFAULT；审计无网络mock已证实JSON缺键，真实PostgREST尚未复现 | §9.2/T10：任务3选择NULL传参或新迁移默认值，并真实验证 |
| A06 | 成立（应用层） | lib/auth/actions.ts:25–72无rateLimit；lib/auth/session.ts:19–24、guard.ts:17–26无AAL2；外部控制台配置无法确认 | §14.4：任务4代码和测试，负责人完成控制台MFA配置 |
| A07 | 成立 | payment-actions.ts:17–36无完整zod，PaymentSection.tsx:157–161直接错误输出；api/chatwoot/route/route.ts:20–25只有JSON断言 | §0/7.3/14.4：任务3校验付款和四语错误，其余缺口按所属任务安排 |
| A08 | 成立 | seed.sql:60–61的SKU；lib/validation/order.ts:6严格uuid；order/actions.ts:38–39拒绝；锁定zod实际safeParse=false | T02/T09：任务2改guid，不能改写既有seed id和测试 |
| A09 | 成立 | 0010_review_fixes.sql:196–217只查重+审计；api/cron/payment-reminders/route.ts:9–19仅超时取消，审核提醒TODO | §9.3/9.4/9.6：任务5通知与去重测试；旧哈希覆盖的历史复用另待明确模型，禁止自行加表 |
| A10 | 成立 | 0008_orders_flow.sql:344–354只核付款submitted，394–410差额说明未必填；不等于普通用户能任意制造脏状态 | §8.1/9.2/9.3：任务5补前置校验和fx_note；管理员直确超阈值另需测试并确认业务约束 |
| A11 | 成立（缺少实现，不等于非法跳转已发生） | 0009_fulfillment_flow.sql:73–106,136–151；0010_review_fixes.sql:390–408只推进到delivered；CHANGELOG.md:7承认恢复与completed缺失 | §8.2–8.3：如实保留待办；此次不提前开发T12–T20 |
| A12 | 成立 | CI run46259993193：web success，database安装成功后Permission denied；.github/workflows/ci.yml:52–56、verify-local.sh:13–20以postgres读取工作目录绝对路径 | T02/T03/§16：任务6仅修执行环境，不改测试 |
| A13 | 成立 | 基线STATUS:46–54与6a24991/8843342/ec39780/c7681fb/c3b5742相矛盾；基线README:4,22,38–40过时/优先级含糊 | §0/16.5：本任务只更新STATUS、README；FRAMEWORK其他过时声明未动，不作规范 |
| A14 | 成立（名称确实额外；是否获批准无法确认） | 0009_fulfillment_flow.sql:59,166,283,322分别新增fn_factory_transition/建批次/报关/推进名，手册全文无这些名字；内部transition在:531撤回执行权 | §20.1：不得说这些名字是规定名拼错；后续新增名必须先请示，旧扩展清单待负责人确认 |
| A15 | 成立（实现自定，批准情况无法确认） | 0005_cs.sql:19,26,30–42,71,93为时间戳、lead_id、draft、quote_items字段、cache_key；QUESTIONS.md:11记录缺漏 | §6.5/20.2：不可把TODO当批准；本轮不改模型 |
| A16 | 成立（手册优先级缺漏） | §8.1/9.2/9.3/9.6少付与超阈值交叉；0008_orders_flow.sql:391–416先阈值后partial | 任务5保持现状，等负责人明确；本轮不裁决 |
| A17 | 成立（模型缺漏） | §9.4要求站内信但§6无对应表；§8.2按实收算应付，0009_fulfillment_flow.sql:113–149无逐SKU实收数量且按派单qty算 | TODO(question)：站内信与实收模型先问，不自行新增 |
| A18 | 成立（契约差异/日志范围待确认） | api/webhooks/payment/route.ts:20–21为共享秘密校验非body签名；0001_base.sql:130–142原行审计含潜在敏感字段 | §14.4/6.4：不能称“无鉴权”；供应商签名契约、审计脱敏范围待确认 |
| A19 | 成立（手册矛盾/缺漏） | §6.1示例auth_role/auth_factory_id/recompute_sell_price与fn_统名前缀冲突；0002_catalog.sql:99–101按示例输出厂家id，手册文字不输出内部id；gps/visibility.ts:9缺围栏来源 | §6.1/13.4/20.2：只报告，不改手册，不擅定新名/字段 |

## 边界、未能确认与不应误报

- `git log --diff-filter=M -- supabase/tests apps/web/tests` 在当前历史无输出；0001–0010也未在初始导入后变更。未发现提交后削弱测试或放宽策略；首次导入之前的行为及先测试后实现顺序无法由git证明。
- 39张public业务表均开启RLS，不表示权限矩阵正确；核心三表对anon/authenticated撤回写权限，未发现应用admin直接写三表的实现。公开SKU视图没有出厂价/加价/联系方式。
- 邮件按§7.3独立四语模板合法；财务“确认到账”动作按钮不是提前宣称“已到账”。目前状态文案通过静态测试，但聊天等未完成路径不能宣称全部验收。
- 普通应用用户不能修改/删除audit_logs；数据库超级用户能力不等于应用admin权限。完整快照与日志禁令仍应澄清。
- 迁移编号连续，初始一次提交不等于逐迁移提交/运行证据完整；历史任务负责人确认、删除的分支、快进/压缩合并无法仅凭现有git复原。
- 不能由仓库确认Supabase/Cloudflare外部限流、MFA、真实发件账号、staging部署状态或生产配置；任务0没有连接它们。

## 任务1权限回修（分支内，尚未完成验收）

- 项目负责人已批准任务0及迁移名 `0011_permission_hardening.sql`、视图名 `v_warehouse_sub_order_items`；任务0经4aa8b7f合并main。权限修复隔离在 `task1-permission-hardening`，未合并。
- 先新增050测试并实际取得修复前失败证据，再编写0011；未修改0001–0010或既有测试。0011重建15个既有security definer函数，仅将NULL不安全角色判断改为显式拒绝；不改变业务状态规则或执行授权。
- 仓库不再经sub_order_items底表读取成本；批准视图仅暴露id/sub_order_id/sku_id/qty，显式限制warehouse/admin。未新增表、字段、角色、状态或函数名。
- 在限定的既有dev项目、TLS根证书验证下进行回滚事务演练；没有持久应用0011，也没有写入迁移历史。最终修复前新测试：11通过、71失败；演练0011后原288条及新增82条全部通过（370/370）。包括既有030仓库验收/放行/拼货/GPS/报关流程。
- 新测试覆盖4种停用角色对18个业务RPC的早期角色拒绝、仓库成本隔离、视图读取及字段白名单、内部/cron函数执行权限保持。内部和定时RPC不向客户端开放，不把不可调用的内部函数算成业务接口。
- 后续增加051视图访问矩阵：customer/factory/finance/cs/cs_lead经仓库视图读不到行；warehouse/admin可读安全数量；warehouse底表为空且视图不存在成本列；factory保留本厂成本，finance/admin保留底表权限；停用warehouse与anon均拒绝。新增17条通过。
- 最新回滚演练：原288 + 050新增82 + 051新增17 = 387/387通过；比较迁移前后所有public函数OID、执行授权、security definer、search_path均保持不变。既有迁移/测试未修改。
- 静态字段矩阵复核（不是实际角色登录验收）：成本sku_costs和sub_order_items对customer/warehouse/cs/cs_lead拒绝，本厂factory及finance/admin允许；pricing_rules仅finance/admin；orders/order_items对客户本人、finance/admin及按国家/已确认或本人代下单的客服开放，factory/warehouse拒绝；payments对本人客户（尾款受状态限制）和finance/admin开放，factory/warehouse/cs/cs_lead拒绝；factory_private仅finance/admin；sub_order_links仅finance/admin，warehouse只经既有拼货视图取得标签信息。证据：0006:119–222、0010:53–90及0011受限策略。
- 字段排查仍发现需要界定的范围：公开v_public_skus对anon/authenticated均可读售价（0002:103–113），与“工厂仓库看不到售价”绝对表述的适用范围须确认；客户轨迹底表仍可读battery_pct/raw（0004:58–68、0010:113–120），修复安全投影需要另行批准名称；管理员对客服业务表存在未配置读策略的缺口（0006:271–313）。这些不在已批准的15函数NULL与备货成本修复内，本次未扩展权限、未新建其他视图。
- 未完成：逐角色逐表字段矩阵的完整动态证据、正式dev迁移及完整工具链验收。未运行supabase test db或verify-local.sh，不能将回滚演练冒充它们；任务6 CI权限问题未提前修复。后续任务未开始，不部署，不触碰prod。

## 后续任务门槛（本提示指定顺序）

任务0文档对账 → 负责人确认 → 任务1权限回修 → 任务2种子与校验 → 任务3付款 → 任务4限流/MFA → 任务5财务补完 → 任务6 CI → 各任务确认后任务7 staging。

- 本次只staging，prod明确禁止；不提前开发T12–T20。
- 新迁移从0011起，不修改0001–0010；任务1迁移文件名和新视图/函数名先列清单请示，未批准不创建。
- 站内信、少付与阈值优先级、实收数量、围栏、额外命名等问题均保留待确认；本次文档对账不是业务规则批准。
- 任务7.0开始才核对staging专用配置；密钥由负责人在服务器环境文件和GitHub Secrets填入，不进入对话、代码或日志。不用占位值冒充真实预发布。
- 任何已运行结果均不能代替负责人逐任务确认。任务0完成后停止，不自行进入任务1或合并main。

## 2026-12-02 负责人新需求：网站与后台重做（偏离手册 V1.1 之处）

负责人审计后指出现网站与手册偏差大，要求按独立站商城架构重做。以下为**负责人明确要求、与手册不同**的地方：

| 项目 | 手册 V1.1 | 现在 | 依据 |
| --- | --- | --- | --- |
| 视觉 | 第 10 章黑白灰、无品牌色 | 高端窗帘面料/酒店工程风格：暖白底、深炭文字、香槟铜点缀、衬线标题、首页轮播 | 负责人 2026-12-02 |
| 多页 | 11.1 只有首页/厂家/产品/购物车等 | 新增平台介绍、厂家介绍、展会、展厅、海外办公室（越/马/印尼/泰）、客服与付款说明；内容全部可在后台改（site_pages、cms_items） | 同上 |
| 登录入口 | 阶段 A 登录不进导航 | 全站页头始终显示“登录”；客户走 /login，客户以外角色走 /admin/login | 同上 |
| 下单流程 | 1.2 下单即显示收款账户 | 下单 → **客服审核**（fn_cs_review_order）→ 系统把 XTransfer 收款账户/收款码与订单一并生成（orders.payment_instructions）→ 客户付款上传凭证 → 财务核实。首付凭证在审核通过前被触发器拒绝；超时取消从审核通过起算 | 同上 |
| 客服可见订单 | 8.1 首付确认后才可见 | 客服可见本人负责国家的全部订单（审核需要），客服主管看全部；付款单（payments）对客服仍不可见 | 同上 |
| 包装 | 未规定标签内容 | 仓库按平台订单号打印外箱标签（Code 39 条码 + 匿名代号 + 目的国 + SKU），不含客户资料与价格。工厂端仍只显示备货单号（1.1 隔离不变） | 同上 |
| 后台 | 各端分散 | 统一后台外壳与工作台 /admin，按角色显示区块；admin 可改网站内容、轮播、图册、合作酒店 logo、产品图片/说明/出厂价、收款账户、客服渠道 | 同上 |
| 合作酒店 logo | 无 | 页尾 logo 墙为后台可替换的**中性占位**。真实酒店品牌 logo 受商标保护，须取得授权后由管理员上传 | 商标风险，未按“随意生成知名品牌 logo”执行 |

迁移：`0016_storefront_cms_cs_review.sql`。XTransfer：`lib/payments/xtransfer.ts`（当前手动模式，API 模式预留，见文件注释），到账通知 `/api/webhooks/xtransfer` 只校验密钥、不改数据（9.5）。
测试：新增 `070_cs_review.test.sql`（26 条）；010 中“客服主管看不到未确认订单”与 020 超时起算两处断言按新规则更新，020/030/040/050/063 在事务内把新订单默认为已审核（这些文件测的是审核之后的规则）。本地 PostgreSQL 16 + pgTAP 从空库全部通过（501 条）。
未完成：XTransfer 商户 API 未接（需负责人向 XTransfer 申请文档与沙箱）。

## 2026-12-03 联系客服与网页实时对话（负责人新需求）

- 每页右下角“联系客服”按钮，页头也有入口：第一项是站内在线咨询，其余是后台“客服联系方式”配置的 WhatsApp、Zalo、微信（二维码或微信号）、邮箱、Facebook、Instagram（另支持 Messenger、LINE、Telegram）。
- 访客国家：已选国家（COUNTRY Cookie）优先，其次 Cloudflare 的 cf-ipcountry；面板里可手动切换。渠道按国家显示。
- 在线咨询：访客无需登录，httpOnly Cookie 里的随机令牌识别会话（库里只存 sha256）。第一次发消息时按国家分配该国在岗客服中未结束会话最少的一位（fn_chat_pick_agent），没有则由客服主管/管理员接待。
- 客服在 /cs/inbox 实时收发（Supabase Realtime + 15 秒兜底刷新），支持文字和图片；图片存私有桶 chat-media，只用签名链接读取。
- 管理员在“用户”页给客服设置负责国家（agent_countries）。
- 后台所有页面自动显示返回上一级；注册、找回密码、403 页补了面包屑。
- 迁移 0017_live_chat.sql；pgTAP 080。

## 2026-12-03 在线咨询机器人（免费）

- 访客在“在线咨询”发消息后，机器人先接待：优先用 Cloudflare Workers AI（wrangler.jsonc 的 `ai` 绑定）按知识库作答，每日最多 `BOT_AI_DAILY_LIMIT`（默认 150）次，远低于免费额度；不可用或超出时按关键词匹配知识库；答不了、访客要求人工、或只发图片时转人工（bot_active=false）。客服一回复机器人也停止。
- 知识库 = 后台“网站内容 → 机器人知识库”（cms_items kind=faq），初始 25 条：窗帘面料、订单流程、海运常识。
- 迁移 0018_chat_bot.sql；pgTAP 090；单测 tests/unit/bot-engine.test.ts。
