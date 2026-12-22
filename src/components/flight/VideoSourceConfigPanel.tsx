"use client";

/**
 * Manual video-source override panel (SITL, Gazebo, or a forced WHEP URL),
 * shown over a {@link VideoCanvas}. Saving an empty URL returns the drone to
 * its paired agent's camera.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const WHEP_PRESETS = [
  { key: "gazebo", url: "http://localhost:8889/gazebo-cam/whep" },
  // A genuinely local example: the agent's own front is :8080, not
  // mediamtx's :8889.
  { key: "agent", url: "http://localhost:8080/whep" },
] as const;

interface VideoSourceConfigPanelProps {
  url: string;
  onUrlChange: (url: string) => void;
  onSave: () => void;
  onClose: () => void;
}

export function VideoSourceConfigPanel({ url, onUrlChange, onSave, onClose }: VideoSourceConfigPanelProps) {
  const t = useTranslations("videoSource");
  return (
    <div className="absolute inset-0 z-20 bg-bg-primary/95 flex items-center justify-center">
      <div className="w-80 space-y-3 rounded-lg border border-border-default bg-bg-secondary p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-text-primary">{t("title")}</span>
          <button type="button" onClick={onClose} aria-label={t("close")} className="-my-2 -mr-2 grid h-10 w-10 place-items-center text-text-tertiary hover:text-text-primary">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <Input
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="http://localhost:8889/gazebo-cam/whep"
          label={t("url")}
        />
        <p className="text-2xs text-text-tertiary leading-relaxed">
          {t("hint")}
        </p>
        <div className="flex flex-wrap gap-1">
          {WHEP_PRESETS.map((p) => (
            <button
              key={p.url}
              onClick={() => onUrlChange(p.url)}
              className={cn(
                "px-2 py-0.5 rounded text-2xs border transition-colors cursor-pointer",
                url === p.url
                  ? "border-accent-primary text-accent-primary bg-accent-primary/10"
                  : "border-border-default text-text-tertiary hover:text-text-secondary"
              )}
            >
              {t(`preset.${p.key}`)}
            </button>
          ))}
        </div>
        <button
          onClick={onSave}
          type="button"
          className="w-full rounded-md py-1.5 text-xs font-semibold bg-accent-primary text-accent-foreground hover:bg-accent-primary/90 transition-colors cursor-pointer"
        >
          {url ? t("connect") : t("useAgent")}
        </button>
      </div>
    </div>
  );
}
