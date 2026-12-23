"use client";

/**
 * @module fc/frame/AirframePicker
 * @description PX4's ready-made airframes. Taking one resets every parameter
 * to that airframe's at the next start, so it asks first, and it is not
 * offered while the vehicle may be armed.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { cn } from "@/lib/utils";
import type { FcVisualProps } from "../visuals/types";
import { vehicleMayBeArmed } from "../shared/RebootFcButton";
import { PX4_AIRFRAMES } from "./px4-airframes";

const CATEGORIES = [...new Set(PX4_AIRFRAMES.map((a) => a.category))];

export function AirframePicker({ values, dirty, set }: FcVisualProps) {
  const t = useTranslations("fcPanels.airframePicker");
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  /** The airframe awaiting the confirmation; nothing is staged before it. */
  const [asked, setAsked] = useState<number | null>(null);

  const chosen = values.get("SYS_AUTOSTART");
  // What the vehicle holds: the last value seen with no staged edit over it.
  const [current, setCurrent] = useState<number | undefined>(undefined);
  const staged = dirty.has("SYS_AUTOSTART");
  if (!staged && chosen !== current) setCurrent(chosen);

  const listed = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PX4_AIRFRAMES.filter((a) => (!category || a.category === category) && (!q || `${a.name} ${a.category} ${a.id}`.toLowerCase().includes(q)));
  }, [query, category]);

  const nameOf = (id: number | undefined) => {
    if (id === undefined) return t("notReported");
    if (id === 0) return t("noneChosen");
    const entry = PX4_AIRFRAMES.find((a) => a.id === id);
    return entry ? `${entry.name} (${id})` : t("custom", { id });
  };
  const custom = typed ?? (chosen === undefined ? "" : String(chosen));

  const take = () => {
    const id = asked;
    setAsked(null);
    // It may have armed while the question was open.
    if (id === null || vehicleMayBeArmed()) return;
    set("SYS_AUTOSTART", id);
    set("SYS_AUTOCONFIG", 1);
    setTyped(null);
  };

  return (
    <div className="@container flex flex-col gap-3">
      <p className="text-ui text-text-secondary">
        {t("current")} <span className="font-medium text-text-primary">{nameOf(current)}</span>
      </p>
      {staged && (
        <p role="status" className="flex items-center gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
          <AlertTriangle size={14} className="shrink-0" aria-hidden />
          {t("needsReboot")}
        </p>
      )}
      {isHardBlocked && (
        <p className="flex items-center gap-2 text-xs text-status-warning">
          <AlertTriangle size={14} className="shrink-0" aria-hidden />
          {hardBlockMessage}
        </p>
      )}
      <div className="grid items-end gap-3 @min-[560px]:grid-cols-3">
        <Input label={t("search")} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select label={t("kind")} value={category} onChange={setCategory} options={[{ value: "", label: t("allKinds") }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]} />
        <div className="flex items-end gap-2">
          <Input label={t("byNumber")} type="number" min={0} value={custom} disabled={isHardBlocked} onChange={(e) => setTyped(e.target.value)} />
          <Button variant="secondary" disabled={isHardBlocked || !/^\d+$/.test(custom)} onClick={() => setAsked(Number(custom))}>{t("select")}</Button>
        </div>
      </div>
      {listed.length === 0 && <p className="py-4 text-center text-xs text-text-tertiary">{t("noMatch")}</p>}
      <div className="grid gap-2 @min-[480px]:grid-cols-2 @min-[820px]:grid-cols-3 @min-[1100px]:grid-cols-4">
        {listed.map((a) => (
          <button
            key={a.id}
            type="button"
            disabled={isHardBlocked}
            aria-pressed={a.id === chosen}
            onClick={() => setAsked(a.id)}
            className={cn(
              "focus-ring cursor-pointer rounded-md px-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-50",
              a.id === chosen ? "bg-accent-primary/15 ring-1 ring-accent-primary" : "bg-bg-tertiary/50 hover:bg-bg-tertiary",
            )}
          >
            <span className="block truncate text-ui text-text-primary">{a.name}</span>
            <span className="block truncate text-2xs text-text-tertiary">{a.category} · <span className="font-mono">{a.id}</span></span>
          </button>
        ))}
      </div>
      <ConfirmDialog
        open={asked !== null}
        variant="danger"
        title={t("askTitle")}
        message={isHardBlocked ? hardBlockMessage : t("askMessage", { from: nameOf(current), to: nameOf(asked ?? undefined) })}
        confirmLabel={t("askConfirm")}
        confirmDisabled={isHardBlocked}
        onCancel={() => setAsked(null)}
        onConfirm={take}
      />
    </div>
  );
}
