"use client";

/**
 * @module ui/change-bar
 * @description The bar at the bottom of a page that holds unsaved edits: how
 * many, what they change, and Save or Discard. Renders nothing without edits.
 * Place it last in a column that fills its scroller.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { Button } from "./button";

export interface ChangeItem {
  id: string;
  label: string;
  before: string;
  after: string;
}

interface ChangeBarProps {
  /** What changes, for Review; without it there is no Review. */
  items?: readonly ChangeItem[];
  /** How many edits, for a page that cannot list them. */
  count?: number;
  saving: boolean;
  /** Why saving is not possible now. */
  blocked?: string;
  onSave: () => void;
  onDiscard: () => void;
}

export function ChangeBar({ items = [], count = items.length, saving, blocked, onSave, onDiscard }: ChangeBarProps) {
  const t = useTranslations("ui.changeBar");
  const [reviewing, setReviewing] = useState(false);
  if (count === 0) return null;
  return (
    <div className="sticky bottom-0 z-10 mt-auto border-t border-border-default bg-bg-secondary px-4">
      {reviewing && items.length > 0 && (
        <ul aria-label={t("review")} className="max-h-[40dvh] overflow-y-auto border-b border-border-default py-2">
          {items.map((item) => (
            <li key={item.id} className="flex min-h-7 flex-wrap items-center gap-x-2 text-xs">
              <span className="mr-auto text-text-secondary">{item.label}</span>
              <span className="font-mono break-all text-text-tertiary">{item.before || t("empty")}</span>
              <ArrowRight size={12} className="text-text-tertiary" aria-hidden />
              <span className="font-mono break-all text-text-primary">{item.after || t("empty")}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex min-h-12 flex-wrap items-center gap-2 py-2">
        <span role="status" className="mr-auto text-ui text-text-primary">
          {t("changes", { count })}
          {blocked && <span className="ml-2 text-xs text-status-error">{blocked}</span>}
        </span>
        {items.length > 0 && (
          <Button variant="ghost" aria-expanded={reviewing} onClick={() => setReviewing((v) => !v)}>
            {t("review")}
          </Button>
        )}
        <Button variant="secondary" disabled={saving} onClick={onDiscard}>{t("discard")}</Button>
        <Button loading={saving} disabled={blocked !== undefined} onClick={onSave}>{t("save")}</Button>
      </div>
    </div>
  );
}
