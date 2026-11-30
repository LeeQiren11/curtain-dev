/**
 * 可暴露给浏览器的环境变量（只放公开信息，见手册 14.1）。
 * 注意：Next.js 只会内联“字面量”形式的 process.env.NEXT_PUBLIC_xxx，因此这里逐个写出。
 */
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  chatwootUrl: process.env.NEXT_PUBLIC_CHATWOOT_URL ?? "",
  chatwootWebsiteToken: process.env.NEXT_PUBLIC_CHATWOOT_WEBSITE_TOKEN ?? "",
};

export const isSupabaseConfigured = () => Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);

/** Chatwoot 网页小组件是否可用。未配 URL 或 token 时不要在页面上露出“网页聊天”入口。 */
export const isChatwootConfigured = () => Boolean(publicEnv.chatwootUrl && publicEnv.chatwootWebsiteToken);
