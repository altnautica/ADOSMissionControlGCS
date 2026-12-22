"use client";

/**
 * @module disconnected/TailscaleAddSection
 * @description The "Tailscale" tab of Add a node: paste the HTTPS address a
 * node publishes on the operator's tailnet, with the three steps that get it
 * there and a note on the browser's local-network permission prompt.
 * @license GPL-3.0-only
 */

import { Card } from "@/components/ui/card";
import { useTranslations } from "next-intl";
import { Network } from "lucide-react";
import { ProbeField } from "./LanAddSection";

export const TAILNET_URL_PLACEHOLDER = "https://drone-1.example-tailnet.ts.net";

interface TailscaleAddSectionProps {
  input: string;
  onInput: (value: string) => void;
  probing: boolean;
  onProbe: (target: string) => void;
}

export function TailscaleAddSection({
  input,
  onInput,
  probing,
  onProbe,
}: TailscaleAddSectionProps) {
  const t = useTranslations("command.addNode.tailscale");

  return (
    <Card title={t("title")} icon={Network} help={t("subtitle")} bodyClassName="gap-3">
      <ol className="list-decimal space-y-1 pl-4 text-2xs text-text-secondary leading-relaxed">
        <li>{t("step1")}</li>
        <li>{t("step2")}</li>
        <li>{t("step3")}</li>
      </ol>

      <ProbeField
        value={input}
        onChange={onInput}
        onProbe={onProbe}
        probing={probing}
        placeholder={TAILNET_URL_PLACEHOLDER}
        label={t("urlLabel")}
      />

      <p className="text-2xs text-text-tertiary leading-relaxed">{t("permissionNote")}</p>
    </Card>
  );
}
