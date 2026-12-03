"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { submitAlbumAction } from "@/lib/albums/actions";
import { ALBUM_CATEGORIES, ALBUM_MAX_PAGES, ALBUM_PAGE_JPEG_QUALITY, fitSize } from "@/lib/albums/shared";

type UploadJson = { url?: string | null; error?: string };
const LANGS = [
  { code: "zh", label: "中文" },
  { code: "en", label: "English" },
  { code: "vi", label: "Tiếng Việt" },
  { code: "id", label: "Bahasa Indonesia" },
] as const;

async function upload(file: Blob, name: string): Promise<string> {
  const body = new FormData();
  body.set("file", new File([file], name, { type: file.type }));
  body.set("purpose", "catalogAlbums");
  const res = await fetch("/api/upload", { method: "POST", body });
  const json = (await res.json().catch(() => ({}))) as UploadJson;
  if (!res.ok || !json.url) throw new Error(json.error ?? "upload_failed");
  return json.url;
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("render_failed"))), "image/jpeg", ALBUM_PAGE_JPEG_QUALITY),
  );
}

/** 图片 → 统一缩放成 JPEG（手机拍的大图也能快速翻页） */
async function imageToJpeg(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const size = fitSize(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("render_failed");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(bmp, 0, 0, size.width, size.height);
  bmp.close();
  return canvasToJpeg(canvas);
}

/** 按顺序执行，最多 n 个同时上传，保持页码顺序 */
async function mapLimit<T, R>(items: T[], n: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

/**
 * 电子图册上传（工厂端与管理员共用）：
 *  - 上传 PDF：原件存档供下载，同时在浏览器里用 pdf.js 把每一页渲染成图片，生成翻页电子相册；
 *  - 上传多张图片：按选择顺序自动排成电子图册（第一张为封面）。
 * 工厂提交后待管理员审核，管理员提交直接发布（以数据库函数为准）。
 */
export function AlbumUploader({ isAdmin = false }: { isAdmin?: boolean }) {
  const t = useTranslations("albums");
  const tc = useTranslations("category");
  const te = useTranslations("errors");
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [mode, setMode] = useState<"pdf" | "images">("pdf");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const errorText = (code: string) => (te.has(code) ? te(code) : te("unknown_error"));

  async function fromPdf(file: File): Promise<{ pdfUrl: string; pages: string[] }> {
    setProgress(t("progress.pdf"));
    const pdfUrl = await upload(file, file.name || "catalog.pdf");
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const total = Math.min(doc.numPages, ALBUM_MAX_PAGES);
    const pages: string[] = [];
    for (let i = 1; i <= total; i++) {
      setProgress(t("progress.page", { n: i, total }));
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const size = fitSize(base.width * 2, base.height * 2); // 2 倍渲染再限制最长边，文字更清楚
      const viewport = page.getViewport({ scale: size.width / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("render_failed");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      pages.push(await upload(await canvasToJpeg(canvas), `page-${i}.jpg`));
      page.cleanup();
    }
    await doc.destroy();
    return { pdfUrl, pages };
  }

  async function fromImages(files: File[]): Promise<string[]> {
    const list = files.slice(0, ALBUM_MAX_PAGES);
    let n = 0;
    return mapLimit(list, 3, async (f, i) => {
      const url = await upload(await imageToJpeg(f), `page-${i + 1}.jpg`);
      n += 1;
      setProgress(t("progress.page", { n, total: list.length }));
      return url;
    });
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setDone(false);
    const fd = new FormData(e.currentTarget);
    const title: Record<string, string> = {};
    for (const l of LANGS) {
      const v = String(fd.get(`title.${l.code}`) ?? "").trim();
      if (v) title[l.code] = v;
    }
    if (!title.zh) return setError(errorText("name_zh_required"));
    const category = String(fd.get("category") ?? "");
    const files = (fd.getAll("files") as File[]).filter((f) => f instanceof File && f.size > 0);
    if (files.length === 0) return setError(t("pickFiles"));

    setBusy(true);
    try {
      let pdfUrl: string | null = null;
      let pages: string[];
      if (mode === "pdf") {
        const pdf = files[0]!;
        if (pdf.type !== "application/pdf") throw new Error("upload_type_not_allowed");
        ({ pdfUrl, pages } = await fromPdf(pdf));
      } else {
        if (files.some((f) => !["image/jpeg", "image/png", "image/webp"].includes(f.type))) throw new Error("upload_type_not_allowed");
        pages = await fromImages(files);
      }
      setProgress(t("progress.saving"));
      const res = await submitAlbumAction({ category, title, source: mode, pdfUrl, pages, coverUrl: pages[0] ?? null });
      if (!res.ok) throw new Error(res.error);
      formRef.current?.reset();
      setDone(true);
      router.refresh();
    } catch (err) {
      const code = err instanceof Error && /^[a-z_]+$/.test(err.message) ? err.message : "unknown_error";
      setError(errorText(code));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-4 border border-gray-100 bg-paper p-4">
      <h2 className="text-lg font-medium">{t("uploadTitle")}</h2>
      <p className="text-sm text-gray-500">{isAdmin ? t("uploadIntroAdmin") : t("uploadIntro")}</p>

      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("mode")}>
        {(["pdf", "images"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className={`min-h-touch px-4 text-sm ${mode === m ? "bg-ink text-paper" : "border border-gray-300"}`}>
            {t(`modes.${m}`)}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1 text-sm">
        <span className="text-gray-700">{mode === "pdf" ? t("pdfFile") : t("imageFiles")}</span>
        <input key={mode} type="file" name="files" required
          accept={mode === "pdf" ? "application/pdf" : "image/jpeg,image/png,image/webp"}
          multiple={mode === "images"} className="text-sm" />
        <span className="text-xs text-gray-500">{mode === "pdf" ? t("pdfHint") : t("imagesHint")}</span>
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="text-gray-700">{t("category")}</span>
        <select name="category" defaultValue="curtain" className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm">
          {ALBUM_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c === "other" ? t("categoryOther") : tc(c)}</option>
          ))}
        </select>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{t("titleLabel")}</legend>
        <div className="grid gap-2 tablet:grid-cols-2">
          {LANGS.map((l) => (
            <label key={l.code} className="flex flex-col gap-1 text-xs text-gray-500">
              {l.label}{l.code === "zh" ? " *" : ""}
              <input name={`title.${l.code}`} required={l.code === "zh"} maxLength={200}
                className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm text-ink" />
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="min-h-touch bg-ink px-5 text-sm text-paper disabled:opacity-40">
          {busy ? t("uploading") : isAdmin ? t("submitAdmin") : t("submit")}
        </button>
        {progress && <span role="status" className="text-sm text-gray-700">{progress}</span>}
        {done && !busy && <span role="status" className="text-sm text-accent-deep">● {isAdmin ? t("doneAdmin") : t("done")}</span>}
        {error && <span role="alert" className="text-sm">■ {error}</span>}
      </div>
    </form>
  );
}
