"use client";

/**
 * @module plugins/preview/SettingsPreview
 * @description Shows the settings panel of an extension that is still being
 * written. The author drops its manifest and locale file; the panel renders
 * with the component an installed extension uses, at the widths it will have,
 * beside a list of what to fix. The files stay in this page: nothing is
 * installed and no drone is written to.
 * @license GPL-3.0-only
 */

import { useMemo, useRef, useState, type DragEvent } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, CircleCheck, FileUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { previewFileKind, previewSettings, type PreviewFile, type SettingsPreviewResult } from "@/lib/plugins/parameters/preview";
import type { SettingValue } from "@/lib/plugins/parameters/settings";
import { cn } from "@/lib/utils";

import { SettingsPanelView } from "../parameters/SettingsPanelView";

type PreviewWidth = "tab" | "drawer" | "phone";

/** The surface at each width, as the app draws it. */
const FRAME: Readonly<Record<PreviewWidth, string>> = {
  tab: "w-full max-w-[1152px]",
  drawer: "w-[360px] max-w-full",
  phone: "w-[390px] max-w-full",
};

export function SettingsPreview() {
  const t = useTranslations("plugins.preview");
  const inputRef = useRef<HTMLInputElement>(null);
  const [manifest, setManifest] = useState<PreviewFile | null>(null);
  const [locale, setLocale] = useState<PreviewFile | null>(null);
  const [rejected, setRejected] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [width, setWidth] = useState<PreviewWidth>("tab");
  const result = useMemo(() => (manifest ? previewSettings(manifest, locale) : null), [manifest, locale]);

  const take = async (files: Iterable<File>) => {
    const unknown: string[] = [];
    for (const file of files) {
      const kind = previewFileKind(file.name);
      if (kind === null) unknown.push(file.name);
      else (kind === "manifest" ? setManifest : setLocale)({ name: file.name, text: await file.text() });
    }
    setRejected(unknown);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files);
  };

  return (
    <div className="@container flex min-h-0 flex-1 flex-col gap-3" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <div
        onDragEnter={() => setOver(true)}
        onDragLeave={() => setOver(false)}
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-lg border border-dashed px-3 transition-colors duration-press",
          manifest ? "py-2" : "justify-center py-10",
          over ? "border-accent-primary bg-accent-primary/10" : "border-border-strong",
        )}
      >
        <FileUp size={16} aria-hidden className="shrink-0 text-text-tertiary" />
        <p className="min-w-0 text-ui text-text-secondary">
          {manifest ? t("loaded", { manifest: manifest.name, locale: locale?.name ?? t("noLocale") }) : t("drop")}
        </p>
        <Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>{t("choose")}</Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".yaml,.yml,.json"
          aria-label={t("choose")}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            void take([...(e.target.files ?? [])]);
            // The same file again, edited, is a new choice.
            e.target.value = "";
          }}
        />
        {result && (
          <SegmentedControl<PreviewWidth>
            ariaLabel={t("width")}
            value={width}
            onChange={setWidth}
            className="ml-auto"
            options={[
              { value: "tab", label: t("tab") },
              { value: "drawer", label: t("drawer") },
              { value: "phone", label: t("phone") },
            ]}
          />
        )}
      </div>
      {rejected.map((file) => (
        <p key={file} role="alert" className="text-xs text-status-error">{t("unknownFile", { file })}</p>
      ))}
      {result && (
        <div className="flex flex-col gap-3 @min-[1100px]:flex-row @min-[1100px]:items-start">
          <div className="min-w-0 flex-1">
            <div className={cn("rounded-lg border border-border-default bg-bg-primary", FRAME[width])}>
              <PreviewPanel key={`${manifest?.text}${locale?.text}${width}`} result={result} width={width} />
            </div>
          </div>
          <div className="w-full shrink-0 @min-[1100px]:w-80">
            <ProblemList result={result} />
          </div>
        </div>
      )}
    </div>
  );
}

/** The panel over values that live in this page and go when it closes. */
function PreviewPanel({ result, width }: { result: SettingsPreviewResult; width: PreviewWidth }) {
  const t = useTranslations("plugins.preview");
  const [stored, setStored] = useState<Readonly<Record<string, SettingValue | undefined>>>({});
  if (result.settings.parameters.length === 0) {
    return <p className="p-6 text-center text-xs text-text-tertiary">{t("noSettings")}</p>;
  }
  return (
    <SettingsPanelView
      settings={result.settings}
      strings={result.strings}
      variant={width === "drawer" ? "drawer" : "page"}
      className="p-4"
      config={{
        stored,
        readState: "read",
        reload: () => setStored({}),
        write: async (key, value) => {
          setStored((s) => ({ ...s, [key]: value ?? undefined }));
          return null;
        },
      }}
    />
  );
}

function ProblemList({ result }: { result: SettingsPreviewResult }) {
  const t = useTranslations("plugins.preview");
  const lines = [
    ...result.unreadable.map((u) => t("unreadable", u)),
    ...result.problems.map((p) => t(`problem.${p.code}`, { at: p.at, detail: p.detail ?? "—" })),
  ];
  return (
    <Card title={t("problems")} trailing={<span className="text-2xs text-text-tertiary">{lines.length}</span>}>
      {lines.length === 0 ? (
        <p className="flex items-center gap-2 text-xs text-text-secondary">
          <CircleCheck size={14} aria-hidden className="shrink-0 text-status-success" />
          {t("noProblems")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {lines.map((line, i) => (
            <li key={i} className="flex gap-2 text-xs text-text-primary">
              <CircleAlert size={14} aria-hidden className="mt-px shrink-0 text-status-warning" />
              <span className="min-w-0 break-words">{line}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
