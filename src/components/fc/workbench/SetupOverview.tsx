"use client";

/**
 * @module fc/workbench/SetupOverview
 * @description The first configuration page: the airframe with its live
 * outputs, and a card per part of the setup that says whether it is ready.
 * Each card opens the page that deals with it.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Battery, Box, Compass, Cpu, HardDrive, Radio, Shield, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { visiblePages } from "@/components/fc/pages";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { useBoardId } from "@/hooks/use-board-id";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { readableOption } from "@/lib/fc/option-words";
import { optionLabel } from "@/lib/protocol/param-display";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { cn } from "@/lib/utils";
import { guardLeave } from "@/stores/dirty-panels-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { FcPage, WhileLoading } from "./FcPage";
import { useFcNavStore } from "./nav-store";
import type { Readiness, ReadinessFact, ReadinessId, ReadinessState } from "./readiness";
import { bindParam } from "./resolve-page";
import { useSetupReadiness } from "./use-setup-readiness";
import { useGateVehicle, useVehicleParams } from "./use-vehicle-params";

const AirframeVisual = dynamic(() => import("@/components/fc/visuals/AirframeVisual").then((m) => m.AirframeVisual), { ssr: false });

const ICONS: Record<ReadinessId, LucideIcon> = {
  airframe: Box, sensors: Compass, radio: Radio, modes: SlidersHorizontal,
  power: Battery, safety: Shield, outputs: Cpu, firmware: HardDrive,
};

/** Values that are words of ours, not the vehicle's. */
const WORDS: Record<string, true> = {
  healthy: true, error: true, disabled: true, not_present: true, blocked: true, passed: true,
  copter: true, plane: true, vtol: true, rover: true, sub: true,
};

/** A satellite fix, in the words of its drawing. */
const FIXES: Record<string, true> = { none: true, "2d": true, "3d": true };

const NOTHING_STAGED: ReadonlySet<string> = new Set();

export function SetupOverview() {
  const t = useTranslations("fcSetup");
  const vehicle = useGateVehicle();
  const { values: params, status, retry } = useVehicleParams();
  // Asks the vehicle for its board; the answer reaches the cards with the vehicle's identity.
  useBoardId(useDroneManager(selectSelectedProtocol));
  const cards = useSetupReadiness(params);
  const metadata = useParamMetadataMap();
  const pages = useMemo(() => visiblePages(vehicle), [vehicle]);
  const values = useMemo(() => {
    const get = (param: string) => {
      if (!params) return undefined;
      const { name, perCurrent } = bindParam(param, params);
      const value = params.get(name);
      return value === undefined ? undefined : value / perCurrent;
    };
    return { get, has: (param: string) => get(param) !== undefined };
  }, [params]);

  return (
    <FcPage
      readsOnly
      id="setup-overview"
      title={t("title")}
      help={t("help")}
      loading={status === "loading"}
      error={status === "failed" ? t("listIncomplete") : null}
      onRefresh={status === "failed" ? retry : undefined}
    >
      <div className="grid content-start gap-3 @min-[440px]:grid-cols-2 @min-[840px]:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card
          className="min-h-[300px] @min-[440px]:col-span-2 @min-[840px]:col-span-1 @min-[840px]:col-start-2 @min-[840px]:row-span-4 @min-[840px]:row-start-1"
          bodyClassName="grid"
        >
          <WhileLoading><AirframeVisual values={values} dirty={NOTHING_STAGED} set={noEdit} /></WhileLoading>
        </Card>
        {cards.map((card, i) => {
          const target = card.pages.find((id) => pages.some((p) => p.id === id));
          return (
            <ReadinessCard
              key={card.id}
              card={card}
              metadata={metadata}
              className={i % 2 === 0 ? "@min-[840px]:col-start-1" : "@min-[840px]:col-start-3"}
              onOpen={target ? () => guardLeave(() => useFcNavStore.getState().open(target)) : undefined}
            />
          );
        })}
      </div>
    </FcPage>
  );
}

/** The overview shows the airframe; its page changes it. */
function noEdit() {}

function ReadinessCard({ card, metadata, className, onOpen }: {
  card: Readiness;
  metadata: ReadonlyMap<string, ParamMetadata>;
  className: string;
  onOpen: (() => void) | undefined;
}) {
  const t = useTranslations("fcSetup");
  const tFix = useTranslations("fcVisuals.gps.fix");
  const show = ({ value, option }: ReadinessFact) => {
    if (typeof value === "string" && WORDS[value]) return t(`values.${value}`);
    if (typeof value === "string" && FIXES[value]) return tFix(value);
    if (option && typeof value === "number") {
      const label = optionLabel(metadata.get(option)?.values, value);
      return label === undefined ? value : readableOption(label);
    }
    return value;
  };
  return (
    <Card title={t(`cards.${card.id}`)} icon={ICONS[card.id]} className={className} onClick={onOpen} trailing={<StateChip state={card.state} />}>
      {card.issue && (
        <p className="mb-1 line-clamp-2 text-xs text-status-warning" title={card.detail}>
          {card.detail ? `${t(`issues.${card.issue}`)}: ${card.detail}` : t(`issues.${card.issue}`)}
        </p>
      )}
      {card.facts.map((fact) => (
        <StatRow
          key={fact.label}
          label={t(`facts.${fact.label}`)}
          value={fact.value === null ? t("notReported") : show(fact)}
          unit={fact.value === null ? undefined : fact.unit}
          tone={fact.value === null ? "muted" : "default"}
          text={fact.value === null || typeof show(fact) === "string"}
        />
      ))}
    </Card>
  );
}

const CHIP: Record<ReadinessState, { dot: string; text: string }> = {
  ready: { dot: "bg-status-success", text: "text-text-secondary" },
  attention: { dot: "bg-status-warning", text: "text-status-warning" },
  unknown: { dot: "bg-text-tertiary", text: "text-text-tertiary" },
};

function StateChip({ state }: { state: ReadinessState }) {
  const t = useTranslations("fcSetup.states");
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-2xs", CHIP[state].text)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", CHIP[state].dot)} />
      {t(state)}
    </span>
  );
}
