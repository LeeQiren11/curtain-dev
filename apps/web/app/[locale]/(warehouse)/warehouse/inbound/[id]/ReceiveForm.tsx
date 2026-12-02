"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { RECEIVE_LIMITS, validateReceiveInput, type QcResult, type ReceiveErrorCode } from "@/lib/warehouse/receive";
import { receiveSubOrder } from "./actions";

type Photo = { path: string; preview: string };

/**
 * 收货表单（只对 warehouse 显示）。
 * 两个结论都不可撤销："合格"立即生成工厂应付款，"不合格"把备货单置为 qc_failed。
 * 所以提交前一律弹出确认框，重复显示备货单号、箱数、重量、体积和结论；确认后按钮立即锁定，防止重复提交。
 * 照片预览只用本次在本机选择的文件，不读取历史照片。
 */
export function ReceiveForm({ subOrderId, refNo, userId }: { subOrderId: string; refNo: string; userId: string }) {
  const t = useTranslations("warehouse");
  const te = useTranslations("warehouse.receiveErrors");
  const tc = useTranslations("common");
  const router = useRouter();

  const [cartons, setCartons] = useState("");
  const [weight, setWeight] = useState("");
  const [volume, setVolume] = useState("");
  const [qc, setQc] = useState<QcResult | null>(null);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<ReceiveErrorCode | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<QcResult | null>(null);
  const [pending, startTransition] = useTransition();
  const submitted = useRef(false);
  const [sent, setSent] = useState(false);

  // 释放本地预览占用的内存
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setError(null);
    if (photos.length + files.length > RECEIVE_LIMITS.photosMax) {
      setError("photos_too_many");
      return;
    }
    setUploading(true);
    try {
      const added: Photo[] = [];
      for (const f of files) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("purpose", "receiptPhotos");
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        if (!res.ok) {
          setError("upload_failed");
          break;
        }
        const json = (await res.json()) as { path: string };
        const preview = URL.createObjectURL(f);
        previews.current.push(preview);
        added.push({ path: json.path, preview });
      }
      // 同一张图重复选择时路径相同，去重
      setPhotos((xs) => {
        const seen = new Set(xs.map((x) => x.path));
        return [...xs, ...added.filter((a) => !seen.has(a.path) && seen.add(a.path))];
      });
    } catch {
      setError("upload_failed");
    } finally {
      setUploading(false);
    }
  }

  function input() {
    return { subOrderId, cartons, weightKg: weight, volumeCbm: volume, photos: photos.map((p) => p.path), qcResult: qc, note };
  }

  // 打开确认框前先在本地校验一遍（服务端会再校验）
  function openConfirm() {
    const checked = validateReceiveInput(input(), userId);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setError(null);
    setConfirming(true);
  }

  function submit() {
    if (submitted.current) return;
    submitted.current = true;
    setSent(true);
    startTransition(async () => {
      const res = await receiveSubOrder(input());
      setConfirming(false);
      if (res.ok) {
        setDone(res.qcResult);
        router.refresh();
      } else {
        setError(res.error);
        // 只有备货单已被处理时不再允许提交；其他错误改正后可以重试
        if (res.error !== "sub_order_state_invalid") {
          submitted.current = false;
          setSent(false);
        }
      }
    });
  }

  if (done) {
    return (
      <section className="flex flex-col gap-2 border border-ink p-4">
        <p className="text-base font-medium">{done === "pass" ? t("receivedPass") : t("receivedFail")}</p>
        <p className="text-sm text-gray-500">{t("receivedHint")}</p>
      </section>
    );
  }

  const locked = pending || sent;

  return (
    <section className="flex flex-col gap-4 border-t border-gray-200 pt-4">
      <h2 className="text-lg font-medium">{t("receiveTitle")}</h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Input name="cartons" label={t("cartons")} type="number" inputMode="numeric" min={1} step={1}
          value={cartons} onChange={(e) => setCartons(e.target.value)} disabled={locked} />
        <Input name="weightKg" label={t("weightKg")} type="number" inputMode="decimal" min={0} step="0.01"
          value={weight} onChange={(e) => setWeight(e.target.value)} disabled={locked} />
        <Input name="volumeCbm" label={t("volumeCbm")} type="number" inputMode="decimal" min={0} step="0.001"
          value={volume} onChange={(e) => setVolume(e.target.value)} disabled={locked} />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="receipt-photos" className="text-sm text-gray-700">
          {t("photos", { max: RECEIVE_LIMITS.photosMax })}
        </label>
        <input id="receipt-photos" type="file" multiple accept="image/jpeg,image/png,image/webp"
          onChange={handleFiles} disabled={locked || uploading} className="text-sm" />
        {uploading && <span className="text-xs text-gray-500">{tc("loading")}</span>}
        {photos.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <li key={p.path} className="flex flex-col items-center gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element -- 本地预览（blob:），不经过图片优化 */}
                <img src={p.preview} alt="" className="h-20 w-20 border border-gray-200 object-cover" />
                <button type="button" className="text-xs underline" disabled={locked}
                  onClick={() => setPhotos((xs) => xs.filter((x) => x.path !== p.path))}>
                  {t("removePhoto")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <fieldset className="flex flex-col gap-2" disabled={locked}>
        <legend className="text-sm text-gray-700">{t("qcResult")}</legend>
        <label className="flex min-h-touch items-center gap-2 text-sm">
          <input type="radio" name="qc" value="pass" checked={qc === "pass"} onChange={() => setQc("pass")} />
          {t("qcPass")}
        </label>
        <label className="flex min-h-touch items-center gap-2 text-sm">
          <input type="radio" name="qc" value="fail" checked={qc === "fail"} onChange={() => setQc("fail")} />
          {t("qcFail")}
        </label>
      </fieldset>

      <label htmlFor="receipt-note" className="flex flex-col gap-1 text-sm">
        <span className="text-gray-700">{qc === "fail" ? t("noteRequired") : t("noteOptional")}</span>
        <textarea id="receipt-note" rows={3} maxLength={RECEIVE_LIMITS.noteMax} value={note} disabled={locked}
          onChange={(e) => setNote(e.target.value)}
          className="rounded-field border border-gray-300 bg-paper px-3 py-2 text-base text-ink outline-none focus:border-ink" />
      </label>

      {qc === "pass" && <p className="text-sm font-medium">■ {t("passWarning")}</p>}
      {qc === "fail" && <p className="text-sm font-medium">■ {t("failWarning")}</p>}

      {error && <p role="alert" className="text-sm text-ink">■ {te(error)}</p>}

      <Button onClick={openConfirm} disabled={locked || uploading || !qc}>
        {t("receiveSubmit")}
      </Button>

      <Modal open={confirming} onClose={() => !pending && setConfirming(false)} title={t("confirmTitle")} closeLabel={tc("close")}>
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-gray-500">{t("refNo")}</dt>
            <dd className="tabular-nums">{refNo}</dd>
            <dt className="text-gray-500">{t("cartons")}</dt>
            <dd className="tabular-nums">{cartons}</dd>
            <dt className="text-gray-500">{t("weightKg")}</dt>
            <dd className="tabular-nums">{weight}</dd>
            <dt className="text-gray-500">{t("volumeCbm")}</dt>
            <dd className="tabular-nums">{volume}</dd>
            <dt className="text-gray-500">{t("photosCount")}</dt>
            <dd className="tabular-nums">{photos.length}</dd>
            <dt className="text-gray-500">{t("qcResult")}</dt>
            <dd className="font-medium">{qc === "pass" ? t("qcPass") : t("qcFail")}</dd>
          </dl>
          <p className="text-sm font-medium">■ {qc === "pass" ? t("passWarning") : t("failWarning")}</p>
          <p className="text-sm text-gray-500">{t("irreversible")}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
              {t("confirmCancel")}
            </Button>
            <Button onClick={submit} disabled={locked}>
              {pending ? tc("loading") : qc === "pass" ? t("confirmPass") : t("confirmFail")}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
