"use client";

/**
 * @module fc/betaflight/SettingsPage
 * @description Every Betaflight setting, read and written through the command line: the
 * firmware has no other way to list them. Once its command line was open the
 * board does not arm until it restarts, so nothing is read before the operator
 * asks for it.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { StatRow } from "@/components/ui/stat";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { SettingsBrowser } from "@/components/fc/workbench/SettingsBrowser";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useLinkRead } from "@/hooks/use-link-read";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import { betaflightCli } from "@/lib/protocol/msp/cli-session";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { loadBfSettingsMetadata } from "@/lib/protocol/param-metadata/bf-settings";
import type { DroneProtocol } from "@/lib/protocol/types";
import { guardLeave } from "@/stores/dirty-panels-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";


type Values = ReadonlyMap<string, string>;
const NONE: Values = new Map();

/** Why the firmware would refuse the text, or null. */
export function refusedText(text: string, meta: ParamMetadata | undefined): boolean {
  if (!meta?.range || meta.values?.size) return false;
  const value = Number(text);
  // A list ("0,0,0") or a name has no single range to check against.
  if (text.trim() === "" || Number.isNaN(value)) return meta.valueType !== undefined && !text.includes(",");
  return value < meta.range.min || value > meta.range.max;
}

/** What one vehicle answered is never shown for another. */
export function SettingsPage() {
  const droneId = useDroneManager((s) => s.selectedDroneId);
  return <VehicleSettings key={droneId} />;
}

function VehicleSettings() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const tBench = useTranslations("fcWorkbench");
  const { toast } = useToast();
  const protocol = useDroneManager(selectSelectedProtocol);
  const { isArmed, isHardBlocked, lockMessage, hardBlockMessage } = useArmedLock();
  const [saved, setSaved] = useState<Values>(NONE);
  const [edits, setEdits] = useState<Values>(NONE);
  const [metadata, setMetadata] = useState<ReadonlyMap<string, ParamMetadata>>(new Map());
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const restartsItself = betaflightCli(protocol?.getVehicleInfo()?.mspApiVersion).exitReboots;
  const noteSession = (used: DroneProtocol) => {
    if (!restartsItself) noteRestartNeeded(used, tPage("allSettings"));
  };

  const read = useLinkRead(async ({ isCurrent }) => {
    const cli = protocol?.facets.msp?.cliSettings;
    if (!protocol || !cli) return setError(t("noCommandLine"));
    setBusy("reading");
    setError(null);
    try {
      const [list, meta] = await Promise.all([cli.enumerate(), loadBfSettingsMetadata(protocol.getVehicleInfo()?.firmwareVersionString)]);
      if (!isCurrent()) return;
      setSaved(new Map(list.map((s) => [s.name, s.value])));
      setMetadata(meta);
      setEdits(NONE);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      noteSession(protocol);
    }
  }, false);

  const refused = [...edits].flatMap(([name, text]) => (refusedText(text, metadata.get(name)) ? [name] : []));
  const save = async (): Promise<{ ok: boolean; message?: string }> => {
    const cli = protocol?.facets.msp?.cliSettings;
    if (!protocol || !cli) return { ok: false, message: t("noCommandLine") };
    if (isArmed) return { ok: false, message: lockMessage };
    if (refused.length > 0) return { ok: false, message: t("outOfRange", { names: refused.join(", ") }) };
    setBusy("saving");
    try {
      const result = await cli.applySettings([...edits].map(([name, value]) => ({ name, value })), { persist: true });
      if (!result.success) return { ok: false, message: result.message };
      setSaved((now) => new Map([...now, ...edits]));
      setEdits(NONE);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    } finally {
      setBusy(null);
      noteSession(protocol);
    }
  };
  useUnsavedGuard({ panelId: "bf-settings", count: edits.size, save, discard: () => setEdits(NONE) });

  const change = (name: string, text: string) => setEdits((now) => {
    const next = new Map(now);
    if (saved.get(name) === text) next.delete(name);
    else next.set(name, text);
    return next;
  });
  return (
    <FcPage
      id="bf-settings"
      title={tPage("allSettings")}
      help={tPage("bfSettingsHelp")}
      loading={busy === "reading"}
      error={error}
      changes={{
        count: edits.size,
        items: [...edits].map(([name, after]) => ({ id: name, label: name, before: saved.get(name) ?? "—", after })),
        save: () => void save().then(({ ok, message }) => toast(ok ? t("settingSaved") : (message ?? t("notSaved")), ok ? "success" : "error")),
        discard: () => setEdits(NONE),
        saving: busy === "saving",
        blocked: isArmed ? lockMessage : refused.length > 0 ? t("outOfRange", { names: refused.join(", ") }) : undefined,
      }}
    >
      <Card className="mb-3 h-auto!">
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-xs text-text-secondary">{t(restartsItself ? "readSettingsRestarts" : "readSettingsBlocksArming")}</p>
          <Button variant={saved.size > 0 ? "secondary" : "primary"} size="sm" disabled={busy !== null || isHardBlocked} title={hardBlockMessage || undefined}
            onClick={() => guardLeave(() => void read())}>
            {t("readSettings")}
          </Button>
        </div>
      </Card>
      {(saved.size > 0 || busy === "reading") && <SettingsBrowser
        loading={busy === "reading"}
        settings={[...saved].map(([name, value]) => ({ name, value: edits.get(name) ?? value, about: metadata.get(name)?.description, changed: edits.has(name) }))}
        detail={(name) => {
          const meta = metadata.get(name);
          const value = edits.get(name) ?? saved.get(name) ?? "";
          const names = meta?.values && [...meta.values].sort((a, b) => a[0] - b[0]).map(([, label]) => label);
          const options = names?.length ? (names.includes(value) ? names : [...names, value]).map((label) => ({ value: label, label })) : null;
          const wrong = refusedText(value, meta);
          return (
            <div className="flex flex-col gap-3">
              {options
                ? <Select ariaLabel={name} options={options} value={value} disabled={isArmed} searchable={options.length > 12} onChange={(v) => change(name, v)} />
                : <Input aria-label={name} value={value} disabled={isArmed} error={wrong ? t("outOfRange", { names: name }) : undefined} onChange={(e) => change(name, e.target.value)} />}
              {meta?.description && <p className="text-xs text-text-secondary">{meta.description}</p>}
              {meta?.range && !options && <StatRow label={tBench("range")} value={`${meta.range.min} – ${meta.range.max}`} />}
              {edits.has(name) && <StatRow label={t("before")} value={saved.get(name) ?? "—"} />}
            </div>
          );
        }}
      />}
    </FcPage>
  );
}
