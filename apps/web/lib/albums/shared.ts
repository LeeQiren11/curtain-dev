/** 电子图册（0019）：前后台共用的常量与类型。不依赖服务端模块。 */
export const ALBUM_CATEGORIES = ["curtain", "sheer", "sofa", "other"] as const;
export type AlbumCategory = (typeof ALBUM_CATEGORIES)[number];

export const ALBUM_MAX_PAGES = 300;
/** 每页渲染成的图片最长边（像素）：清晰度与流量的折中 */
export const ALBUM_PAGE_MAX_EDGE = 1600;
export const ALBUM_PAGE_JPEG_QUALITY = 0.82;

export type AlbumSubmit = {
  albumId?: string | null;
  category: string;
  title: Record<string, string>;
  source: "pdf" | "images";
  pdfUrl: string | null;
  pages: string[];
  coverUrl?: string | null;
};

export type AlbumCheck = { ok: true } | { ok: false; error: string };

/** 提交前校验（与 fn_submit_album 同样的错误码，界面据此显示本地化文案） */
export function checkAlbumSubmit(input: AlbumSubmit): AlbumCheck {
  if (!(ALBUM_CATEGORIES as readonly string[]).includes(input.category)) return { ok: false, error: "category_required" };
  if (!input.title?.zh?.trim()) return { ok: false, error: "name_zh_required" };
  if (input.source !== "pdf" && input.source !== "images") return { ok: false, error: "invalid_input" };
  if (!Array.isArray(input.pages) || input.pages.length === 0) return { ok: false, error: "album_pages_required" };
  if (input.pages.length > ALBUM_MAX_PAGES) return { ok: false, error: "album_too_many_pages" };
  if (input.source === "pdf" && !input.pdfUrl) return { ok: false, error: "album_pdf_required" };
  const urls = [...input.pages, input.pdfUrl, input.coverUrl].filter((u): u is string => Boolean(u));
  if (urls.some((u) => !/^https:\/\/[^\s"'<>]+\/catalog-albums\/[^\s"'<>]+$/.test(u))) return { ok: false, error: "album_file_invalid" };
  return { ok: true };
}

/** 计算缩放后的尺寸：最长边不超过 maxEdge，不放大 */
export function fitSize(width: number, height: number, maxEdge = ALBUM_PAGE_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** 翻页：桌面双页展开时，第 0 页（封面）单独显示，之后每次两页 */
export function spreadStart(page: number, double: boolean): number {
  if (!double || page <= 0) return Math.max(0, page);
  return page % 2 === 1 ? page : page - 1;
}
