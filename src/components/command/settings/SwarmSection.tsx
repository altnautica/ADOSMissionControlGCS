"use client";

/**
 * @module command/settings/SwarmSection
 * @description This drone's multi-drone coordination: its slot, whether it
 * takes part, the formation it starts with, the flocking weights and the
 * collision-avoidance envelope. The gains are stored as whole percentages of
 * the weight the runtime applies (40 means 0.40). Turning participation on and
 * changing the separation envelope are confirmed; participation cannot be
 * turned on while the aircraft may be armed. The mode ladder is a fact about
 * the runtime, so it is listed and never offered as a control.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import {
  SWARM_CONFIG_KEYS,
  SWARM_FORMATIONS,
  SWARM_GAIN_MAX_PERCENT,
  SWARM_GAIN_MIN_PERCENT,
  gainPercentToFloat,
} from "@/lib/swarm/config-keys";
import { useNodeRegistryStore } from "@/stores/node-registry";
import {
  ConfigIntField,
  ConfigReadonlyRow,
  ConfigSelectField,
  ConfigToggleField,
} from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { readConfigPath } from "./use-node-config";

/** The arbitration ladder, highest authority first. Label suffixes only — the
 * order is the content, so it lives in code rather than in a locale array a
 * translator could reorder. */
const PRECEDENCE_LEVELS = [
  "precedenceHardSeparation",
  "precedenceOperator",
  "precedenceFormation",
  "precedenceFlocking",
  "precedenceHold",
] as const;

type EnableBlock = "armed" | "unknown" | null;

/** Why swarm cannot be turned on for `droneId` now: it reports armed, or its
 * flight controller has not said it is disarmed. */
function enableBlock(droneId: string): EnableBlock {
  const fc = useNodeRegistryStore.getState().getEntry(droneId)?.fc;
  if (fc?.armState === "armed") return "armed";
  return fc?.managedId != null && fc.armState !== "disarmed" ? "unknown" : null;
}

export function SwarmSection({ droneId }: {
  /** The aircraft this page configures; its arm state gates the enable. */
  droneId: string;
}) {
  const t = useTranslations("nodeSettings.swarm");
  const tLock = useTranslations("armedLock");
  const { config, setValue } = useSettingsForm();

  // Turning swarm on hands an aircraft in GUIDED to the swarm runtime, so it
  // waits for a disarmed vehicle. Turning it off is always allowed.
  const block = useNodeRegistryStore(() => enableBlock(droneId));
  const isOff = readConfigPath(config, SWARM_CONFIG_KEYS.enabled) !== true;
  const enableBlocked = isOff && block !== null;

  const separationConfirm = {
    title: t("separationConfirmTitle"),
    message: t("separationConfirmMessage"),
    confirmLabel: t("separationConfirmAction"),
  };
  const gain = (configKey: string, name: "cohesion" | "alignment" | "separationGain") => {
    const applied = gainPercentToFloat(readConfigPath(config, configKey));
    return (
      <ConfigIntField
        configKey={configKey}
        label={t(`${name}Label`)}
        help={`${t(`${name}Hint`)}${applied === null ? "" : ` ${t("gainApplied", { gain: applied.toFixed(2) })}`}`}
        min={SWARM_GAIN_MIN_PERCENT}
        max={SWARM_GAIN_MAX_PERCENT}
      />
    );
  };

  return (
    <CardPairs>
      {/* The slot is issued by the ground station and never edited by hand:
          two drones on one slot reset each other's decoder, which reads as
          unexplained link loss. */}
      <Card title={t("participationTitle")} help={t("runtimeNotice")}>
        <ConfigReadonlyRow
          text
          configKey="video.wfb.fleet_slot"
          label={t("slotLabel")}
          help={t("slotHint")}
          format={(raw) =>
            typeof raw !== "number" || !Number.isFinite(raw) || raw === 0
              ? null
              : t("slotValue", { slot: raw })
          }
        />
        <ConfigToggleField
          configKey={SWARM_CONFIG_KEYS.enabled}
          label={t("enabledLabel")}
          help={t("enabledHint")}
          locked={enableBlocked}
          write={async (value) => {
            // The confirmation can sit open while the vehicle arms.
            if (value === "true" && enableBlock(droneId) !== null) {
              throw new Error("Swarm not enabled: the vehicle may be armed");
            }
            return setValue(SWARM_CONFIG_KEYS.enabled, value);
          }}
          confirm={(on) => on ? {
            title: t("enableConfirmTitle"),
            message: t("enableConfirmMessage"),
            confirmLabel: t("enableConfirmAction"),
          } : null}
        />
        {enableBlocked && (
          <p role="status" className="text-xs text-status-warning">
            {tLock(block === "armed" ? "hard" : "hardUnknown")}
          </p>
        )}
        {/* A closed set: a name outside it produces no formation at all. */}
        <ConfigSelectField
          configKey={SWARM_CONFIG_KEYS.formation}
          label={t("formationLabel")}
          help={t("formationHint")}
          options={SWARM_FORMATIONS.map((value) => ({ value, label: t(`formation_${value}`) }))}
        />
        <ConfigIntField configKey={SWARM_CONFIG_KEYS.spacing} label={t("spacingLabel")} help={t("spacingHint")} min={1} max={1000} />
      </Card>

      <Card title={t("separationTitle")}>
        <ConfigIntField
          configKey={SWARM_CONFIG_KEYS.separationRadiusM}
          label={t("sepRadiusLabel")}
          help={t("sepRadiusHint")}
          min={1}
          max={200}
          confirm={separationConfirm}
          rule={(radius, read) =>
            radius <= Number(read(SWARM_CONFIG_KEYS.separationHardM) || 0) ? t("separationCrossed") : null}
        />
        <ConfigIntField
          configKey={SWARM_CONFIG_KEYS.separationHardM}
          label={t("sepHardLabel")}
          help={t("sepHardHint")}
          min={1}
          max={200}
          confirm={separationConfirm}
          rule={(hard, read) =>
            hard >= Number(read(SWARM_CONFIG_KEYS.separationRadiusM) || Infinity) ? t("separationCrossed") : null}
        />
      </Card>

      <Card title={t("flockTitle")}>
        {gain(SWARM_CONFIG_KEYS.flockCohesion, "cohesion")}
        {gain(SWARM_CONFIG_KEYS.flockAlignment, "alignment")}
        {gain(SWARM_CONFIG_KEYS.flockSeparationGain, "separationGain")}
        <ConfigIntField configKey={SWARM_CONFIG_KEYS.flockRadiusM} label={t("flockRadiusLabel")} help={t("flockRadiusHint")} min={1} max={500} />
        <ConfigIntField configKey={SWARM_CONFIG_KEYS.flockNeighbors} label={t("flockNeighborsLabel")} help={t("flockNeighborsHint")} min={1} max={24} />
      </Card>

      <Card title={t("precedenceTitle")} help={t("precedenceHint")}>
        <ol className="flex flex-1 flex-col justify-between gap-1">
          {PRECEDENCE_LEVELS.map((level, idx) => (
            <li key={level} className="flex flex-1 items-center gap-2 rounded-md bg-bg-tertiary/50 px-3 py-1.5 text-xs text-text-secondary">
              <span className="font-mono text-2xs text-text-tertiary">{idx + 1}</span>
              {t(level)}
            </li>
          ))}
        </ol>
      </Card>
    </CardPairs>
  );
}
