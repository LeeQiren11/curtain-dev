# 社交账号登录（微信 / WhatsApp / Zalo / Facebook / Google / Apple）

2026-12-03 新增。登录页、注册页下方显示“或使用以下方式”，“我的账户”里可以关联其他登录方式。
**每种方式只有在对应账号与密钥配置好后才会出现**，没配的不显示，不影响现有邮箱登录。

## 工作方式

| 方式 | 实现 | 账号关联 |
| --- | --- | --- |
| Facebook / Google / Apple | Supabase 自带第三方登录（PKCE），回调 `/api/auth/callback` | 邮箱与已有账号相同 → Supabase 自动并到同一账号；“我的账户”里点关联走 `linkIdentity` |
| 微信 | 开放平台“网站应用”扫码；在微信里打开且配了公众号时用公众号网页授权 | 以 unionid 识别同一人；已登录时点关联即绑定当前账号 |
| Zalo | Zalo 社交登录 v4（PKCE） | 已登录时点关联即绑定 |
| WhatsApp | WhatsApp Cloud API 发送“身份验证”模板 6 位验证码 | 以手机号识别；已登录时点关联即绑定 |

- 微信/Zalo/WhatsApp 新用户：服务端用 service_role 建一个客户账号，邮箱为不收信的内部地址 `…@social.velunofabrics.com`（付款通知邮件会跳过这类地址），再在本次请求里换成登录会话，不发任何邮件。
- 关联记录：`social_identities`（迁移 0020），一个第三方账号只能挂在一个网站账号下，一个网站账号每个平台只挂一个。
- WhatsApp 验证码：`whatsapp_otps` 只存哈希；10 分钟有效、最多试 5 次、60 秒内不重发、每小时最多 5 次（数据库函数原子计数）。
- 阶段 A 入口锁定（`NEXT_PUBLIC_STAGE_B_OPEN` 不为 true）时，微信/Zalo/WhatsApp 不会新建账号，只允许已关联的人登录。

## 配置位置

| 变量 | 放在哪里 | 说明 |
| --- | --- | --- |
| Facebook / Google / Apple 的 App ID 与密钥 | Supabase → Authentication → Sign In / Providers | 打开开关，5 分钟内网站自动显示按钮 |
| `WECHAT_APP_ID` / `WECHAT_APP_SECRET` | Cloudflare → Workers → velunofabrics-web → Settings → Variables and Secrets（类型选 Secret） | 开放平台网站应用 |
| `WECHAT_MP_APP_ID` / `WECHAT_MP_APP_SECRET` | 同上（可选） | 公众号（服务号），微信里打开网站免扫码 |
| `ZALO_APP_ID` / `ZALO_APP_SECRET` | 同上 | |
| `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_OTP_TEMPLATE` | 同上 | `WHATSAPP_OTP_LANG` 可选，默认 `en`，须与模板语言一致 |

回调地址：

- Supabase Redirect URLs 加：`https://velunofabrics.com/api/auth/callback`
- Facebook / Google / Apple 后台填 Supabase 的回调：`https://xzfsljtotirtuzqmnrry.supabase.co/auth/v1/callback`
- 微信“授权回调域”：`velunofabrics.com`
- Zalo 回调地址：`https://velunofabrics.com/api/auth/social/zalo/callback`
- 隐私政策（Facebook 上线必填）：`https://velunofabrics.com/en/privacy`

## 回退

删掉 Cloudflare 里的对应密钥、关掉 Supabase 里的开关，按钮即消失。数据库回退见 `supabase/migrations/0020_social_login.sql` 文件头。
