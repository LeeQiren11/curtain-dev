"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ProductForm } from "@/components/factory/ProductForm";

/** 新增产品的弹层。表单是客户端组件，弹层状态放这里，页面本身保持服务端渲染。 */
export function NewProductDialog() {
  const t = useTranslations("factory");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("newProduct")}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("newProduct")} closeLabel={tc("close")}>
        <div className="max-h-[80vh] overflow-y-auto p-4">
          <ProductForm onDone={() => setOpen(false)} />
        </div>
      </Modal>
    </>
  );
}
