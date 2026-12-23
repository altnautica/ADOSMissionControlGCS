"use client";

/**
 * @module fc/osd/OsdFontUpload
 * @description Sends a character font file to the display chip, glyph by glyph.
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { parseMcmFont } from "./mcm-font";


export function OsdFontUpload() {
  const t = useTranslations("fcTables");
  const tFile = useTranslations("fcTables.fontFile");
  const { toast } = useToast();
  const { isArmed, lockMessage } = useArmedLock();
  const protocol = useDroneManager(selectSelectedProtocol);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const upload = async (file: File) => {
    const msp = protocol?.facets.msp;
    if (!msp) return;
    try {
      const { glyphs } = parseMcmFont(await file.text(), tFile);
      setProgress({ done: 0, total: glyphs.length });
      const result = await msp.uploadOsdFont(glyphs, (done, total) => setProgress({ done, total }));
      toast(result.success ? t("fontSent", { count: glyphs.length }) : result.message, result.success ? "success" : "error");
    } catch (err) {
      toast(err instanceof Error ? err.message : t("fontFailed"), "error");
    } finally {
      setProgress(null);
    }
  };
  return (
    <>
      <input ref={input} type="file" accept=".mcm" className="hidden" aria-label={t("uploadFont")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = "";
        }} />
      <Button variant="secondary" size="sm" icon={<Type size={13} />} disabled={!protocol?.facets.msp || isArmed || progress !== null} title={isArmed ? lockMessage : undefined} onClick={() => input.current?.click()}>
        {progress ? `${progress.done}/${progress.total}` : t("uploadFont")}
      </Button>
    </>
  );
}
