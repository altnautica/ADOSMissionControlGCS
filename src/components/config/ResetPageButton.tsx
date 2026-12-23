"use client";

/**
 * @module config/ResetPageButton
 * @description "Reset this page" in a settings page's title row: names what
 * goes back to its default and asks first.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { resetSettingsPage, type ResettablePage } from "@/lib/settings/reset-page";

export function ResetPageButton({ page, onReset }: {
  page: ResettablePage;
  /** Runs after the reset, for what the page itself holds. */
  onReset?: () => void;
}) {
  const t = useTranslations("settings.resetPage");
  const { toast } = useToast();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" className="pointer-coarse:min-h-12" icon={<RotateCcw size={12} />} onClick={() => setAsking(true)}>
        {t("button")}
      </Button>
      <ConfirmDialog
        open={asking}
        variant="danger"
        title={t("title")}
        message={t(`message.${page}`)}
        confirmLabel={t("confirm")}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          resetSettingsPage(page);
          onReset?.();
          toast(t("done"), "success");
        }}
      />
    </>
  );
}
