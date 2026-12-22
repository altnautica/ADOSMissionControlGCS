"use client";

/**
 * @module fc/inav/INavSettingsPage
 * @description Every named setting the connected iNav has, searchable, with its
 * description, limits and options.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { FieldInfo } from "@/components/fc/workbench/FieldInfo";
import { FieldRow } from "@/components/fc/workbench/FieldRow";
import { SettingsBrowser } from "@/components/fc/workbench/SettingsBrowser";
import { usePageFields } from "@/components/fc/workbench/use-page-fields";
import { useSettingsPage } from "@/components/fc/workbench/use-settings-page";
import { useVehicleParams } from "@/components/fc/workbench/use-vehicle-params";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { getListedParams, invalidateParamList } from "@/stores/param-list-cache";
import { inavSettings } from "./inav-setting-fields";


const NONE: readonly string[] = [];

export function INavSettingsPage() {
  const t = useTranslations("fcWorkbench");
  const tPage = useTranslations("fcPages");
  const tTable = useTranslations("fcTables");
  const bundled = useParamMetadataMap();
  const { values: known, status, retry } = useVehicleParams();
  // The list already holds every value, so the page reads nothing of its own.
  const model = useSettingsPage({ pageId: "inav-settings", params: NONE, known, metadata: bundled });
  const protocol = useDroneManager(selectSelectedProtocol);
  const [renamed, setRenamed] = useState<Readonly<Record<string, string>>>({});
  const texts = new Map(getListedParams(protocol)?.flatMap((p) => (p.text === undefined ? [] : [[p.name, renamed[p.name] ?? p.text] as const])));
  const droneId = useDroneManager((s) => s.selectedDroneId);
  const describe = usePageFields(model.metadata);
  const names = useMemo(() => [...(known?.keys() ?? [])], [known]);
  const field = (name: string) => ({ ...describe({ param: name }, model.values.get(name)), label: name });
  const settings = [...names, ...texts.keys()].sort().map((name) => {
    const text = texts.get(name);
    if (text !== undefined) return { name, value: text || "—", about: model.metadata.get(name)?.description, changed: false };
    const value = model.values.get(name);
    return { name, value: value === undefined ? "—" : field(name).format(value), about: model.metadata.get(name)?.description, changed: model.dirty.has(name) };
  });
  const items = [...model.dirty].map((name) => {
    const f = field(name);
    const before = model.previous(name);
    return { id: name, label: name, before: before === undefined ? "—" : f.format(before), after: f.format(model.values.get(name)!) };
  });
  return (
    <FcPage
      id="inav-settings"
      title={tPage("allSettings")}
      help={tPage("allSettingsHelp")}
      loading={status === "loading" || model.loading}
      error={status === "failed" ? t("listIncomplete") : model.error}
      onRefresh={() => {
        if (droneId) invalidateParamList(droneId);
        retry();
      }}
      changes={{ count: model.dirty.size, items, save: model.save, discard: model.discard, saving: model.saving }}
    >
      <SettingsBrowser
        settings={settings}
        loading={status === "loading"}
        detail={(name) => (
          <>
            {texts.has(name)
              ? <TextSetting key={name} name={name} value={texts.get(name)!} onSaved={(text) => setRenamed((r) => ({ ...r, [name]: text }))} />
              : <FieldRow field={{ ...field(name), label: tTable("value") }} model={model} />}
            <div className="mt-3 border-t border-border-default pt-3"><FieldInfo name={name} metadata={model.metadata} /></div>
          </>
        )}
      />
    </FcPage>
  );
}

/** A name rather than a number: written by itself, on its own button. */
function TextSetting({ name, value, onSaved }: { name: string; value: string; onSaved: (text: string) => void }) {
  const t = useTranslations("fcTables");
  const { toast } = useToast();
  const { isArmed, lockMessage } = useArmedLock();
  const protocol = useDroneManager(selectSelectedProtocol);
  const [text, setText] = useState(value);
  const save = async () => {
    if (!protocol) return;
    try {
      const result = await inavSettings(protocol).setSetting(name, text);
      if (!result.success) return toast(result.message, "error");
      const kept = await protocol.commitParamsToFlash();
      toast(kept.success ? t("settingSaved") : kept.message, kept.success ? "success" : "error");
      onSaved(text);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
  };
  return (
    <div className="flex items-center gap-2">
      <Input aria-label={name} value={text} onChange={(e) => setText(e.target.value)} disabled={isArmed} />
      <Button variant="primary" disabled={isArmed || text === value} title={isArmed ? lockMessage : undefined} onClick={() => void save()}>{t("saveNow")}</Button>
    </div>
  );
}
