"use client";

/**
 * @module FeatureGrid
 * @description Consumer-facing grid of agent capabilities shown on the
 * disconnected page.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { useTranslations } from "next-intl";
import {
  Code2,
  Cpu,
  Layers,
  Radio,
  Signal,
  Sparkles,
  Terminal,
  Video,
  Wifi,
} from "lucide-react";

const featureIcons = [
  Radio,
  Video,
  Signal,
  Wifi,
  Cpu,
  Sparkles,
  Layers,
  Terminal,
  Code2,
];

const featureKeys = [
  "mavlinkProxy",
  "hdVideo",
  "cellularTelemetry",
  "extendedRange",
  "plugAndPlay",
  "aiReady",
  "softwareDefined",
  "sshTerminal",
  "devTools",
] as const;

export function FeatureGrid() {
  const t = useTranslations("disconnectedPage");

  const features = useMemo(
    () =>
      featureKeys.map((key, i) => ({
        icon: featureIcons[i],
        title: t(key),
        description: t(`${key}Desc`),
      })),
    [t],
  );

  return (
    <div>
      <h2 className="mb-3 text-ui font-medium text-text-primary">
        {t("turnAnyDrone")}
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {features.map(({ icon: Icon, title, description }) => (
          <Card key={title} title={title} icon={Icon}>
            <p className="text-xs text-text-tertiary">{description}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
