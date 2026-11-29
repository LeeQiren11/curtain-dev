"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Drawer, Modal, Tabs, useToast } from "@/components/ui";

export function UiPreviewInteractive() {
  const t = useTranslations();
  const toast = useToast();
  const [modal, setModal] = useState(false);
  const [drawer, setDrawer] = useState(false);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => setModal(true)}>Modal</Button>
        <Button variant="outline" onClick={() => setDrawer(true)}>Drawer</Button>
        <Button variant="outline" onClick={() => toast(t("payment.state.submitted"))}>Toast</Button>
        <Button variant="outline" onClick={() => toast(t("errors.proof_duplicate"), "alert")}>Toast ■</Button>
      </div>
      <Tabs
        tabs={[
          { key: "a", label: t("payment.kind.deposit"), content: <p>{t("payment.referenceCode")}</p> },
          { key: "b", label: t("payment.kind.balance"), content: <p>{t("order.state.balance_review")}</p> },
        ]}
      />
      <Modal open={modal} onClose={() => setModal(false)} title={t("forbidden.title")} closeLabel={t("common.close")}>
        <p>{t("errors.refund_flow_required")}</p>
      </Modal>
      <Drawer open={drawer} onClose={() => setDrawer(false)} closeLabel={t("common.close")}>
        <p>{t("nav.menu")}</p>
      </Drawer>
    </section>
  );
}
