"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { reviewProduct } from "@/app/[locale]/(admin)/admin/(staff)/(manage)/products/actions";

/** 运营审核产品：发布（pending_review → published）或下架（→ hidden）。 */
export function ProductReviewActions({ productId, status }: { productId: string; status: string }) {
  const t = useTranslations("review");
  const te = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (action: "publish" | "hide") => {
    setError(null);
    startTransition(async () => {
      const result = await reviewProduct({ productId, action });
      if (!result.ok) {
        setError(te.has(result.error) ? te(result.error) : result.error);
        return;
      }
      toast(action === "publish" ? t("productPublished") : t("productHidden"));
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        {status === "pending_review" && (
          <Button disabled={pending} onClick={() => run("publish")}>
            {t("publish")}
          </Button>
        )}
        {(status === "pending_review" || status === "published") && (
          <Button variant="outline" disabled={pending} onClick={() => run("hide")}>
            {t("hide")}
          </Button>
        )}
      </div>
      {error && <span className="text-xs">■ {error}</span>}
    </div>
  );
}
