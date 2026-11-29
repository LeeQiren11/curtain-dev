// Chatwoot 网页小组件在 window 上挂载的对象（12.1、12.2）
export {};

declare global {
  interface Window {
    chatwootSDK?: { run: (cfg: { websiteToken: string; baseUrl: string }) => void };
    chatwootSettings?: Record<string, unknown>;
    $chatwoot?: {
      toggle: (state?: "open" | "close") => void;
      setUser?: (id: string, attrs: Record<string, unknown>) => void;
      setLocale?: (l: string) => void;
      setCustomAttributes?: (attrs: Record<string, unknown>) => void;
    };
  }
}
