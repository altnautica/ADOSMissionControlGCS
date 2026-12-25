"use client";

/**
 * @module command/settings/SwarmSection
 * @description This drone's multi-drone coordination: its slot, whether it
 * takes part, the formation it starts with, the flocking weights and the
 * collision-avoidance envelope. The gains are stored as whole percentages of
 * the weight the runtime applies (40 means 0.40). Turning participation on and
 * changing the separation envelope are confirmed; the modes that move the
 * aircraft are listed but locked while the node's experimental motion is off; participation cannot be
 * turned on while the aircraft may be armed. The mode ladder is a fact about
 * the runtime, so it is listed and never offered as a control.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import {
  SWARM_COMMAND_MODES,
  SWARM_CONFIG_KEYS,
  SWARM_FORMATIONS,
  gainPercentToFloat,
  swarmModeLocked,
  type SwarmCommandMode,
} from "@/lib/swarm/config-keys";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { useNodeRegistryStore } from "@/stores/node-registry";
import {
  ConfigNumberField,
  ConfigReadonlyRow,
  ConfigSelectField,
  ConfigToggleField,
} from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { armedBlock } from "./use-node-armed";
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

/** Each mode reads by the name it has on the precedence ladder. */
const MODE_LABEL: Record<SwarmCommandMode, string> = {
  hold: "precedenceHold",
  flocking: "precedenceFlocking",
  formation: "precedenceFormation",
};

export function SwarmSection({ droneId }: {
  /** The aircraft this page configures; its arm state gates the enable. */
  droneId: string;
}) {
  const t = useTranslations("nodeSettings.swarm");
  const tLock = useTranslations("armedLock");
  const { config, setValue } = useSettingsForm();

  // Turning swarm on hands an aircraft in GUIDED to the swarm runtime, so it
  // waits for a disarmed vehicle. Turning it off is always allowed.
  const block = useNodeRegistryStore(() => armedBlock(droneId));
  const isOff = readConfigPath(config, SWARM_CONFIG_KEYS.enabled) !== true;
  const enableBlocked = isOff && block !== null;

  const experimentalMotion = readConfigPath(config, SWARM_CONFIG_KEYS.experimentalMotion);
  const modeOptions = SWARM_COMMAND_MODES.map((value) => {
    const disabled = swarmModeLocked(value, experimentalMotion);
    return { value, label: t(MODE_LABEL[value]), disabled, description: disabled ? t("modeLocked") : undefined };
  });
  const modesLocked = config !== null && modeOptions.some((o) => o.disabled);

  const gain = (configKey: string, name: "cohesion" | "alignment" | "separationGain") => {
    const applied = gainPercentToFloat(readConfigPath(config, configKey));
    return (
      <ConfigNumberField
        configKey={configKey}
        label={t(`${name}Label`)}
        unit="%"
        help={`${t(`${name}Hint`)}${applied === null ? "" : ` ${t("gainApplied", { gain: applied.toFixed(2) })}`}`}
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
            typeof raw !== "number" || !Number.isFinite(raw)
              ? null
              : raw === 0
                ? t("slotUnassigned")
                : t("slotValue", { slot: raw })
          }
          warn={(raw) => raw === 0}
        />
        <ConfigToggleField
          configKey={SWARM_CONFIG_KEYS.enabled}
          label={t("enabledLabel")}
          help={t("enabledHint")}
          locked={enableBlocked}
          write={async (value) => {
            // The confirmation can sit open while the vehicle arms.
            const now = value === "true" ? armedBlock(droneId) : null;
            if (now !== null) throw new AgentWriteRefusal(tLock(now === "armed" ? "hard" : "hardUnknown"));
            return setValue(SWARM_CONFIG_KEYS.enabled, value);
          }}
        />
        {enableBlocked && (
          <p role="status" className="text-xs text-status-warning">
            {tLock(block === "armed" ? "hard" : "hardUnknown")}
          </p>
        )}
        <ConfigSelectField configKey={SWARM_CONFIG_KEYS.mode} label={t("modeLabel")} help={t("modeHint")} options={modeOptions} />
        {modesLocked && (
          <p data-testid="swarm-modes-locked" className="text-xs text-text-secondary">
            {t("modeLocked")}
          </p>
        )}
        {/* A closed set: a name outside it produces no formation at all. */}
        <ConfigSelectField
          configKey={SWARM_CONFIG_KEYS.formation}
          label={t("formationLabel")}
          help={t("formationHint")}
          options={SWARM_FORMATIONS.map((value) => ({ value, label: t(`formation_${value}`) }))}
        />
        <ConfigNumberField configKey={SWARM_CONFIG_KEYS.spacing} label={t("spacingLabel")} help={t("spacingHint")} unit="m" />
      </Card>

      <Card title={t("separationTitle")}>
        <ConfigNumberField
          configKey={SWARM_CONFIG_KEYS.separationRadiusM}
          label={t("sepRadiusLabel")}
          help={t("sepRadiusHint")}
          unit="m"
          rule={(radius, read) =>
            radius <= Number(read(SWARM_CONFIG_KEYS.separationHardM) || 0) ? t("separationCrossed") : null}
        />
        <ConfigNumberField
          configKey={SWARM_CONFIG_KEYS.separationHardM}
          label={t("sepHardLabel")}
          help={t("sepHardHint")}
          unit="m"
          rule={(hard, read) =>
            hard >= Number(read(SWARM_CONFIG_KEYS.separationRadiusM) || Infinity) ? t("separationCrossed") : null}
        />
      </Card>

      <Card title={t("returnTitle")} help={t("returnHelp")}>
        <ConfigNumberField
          configKey={SWARM_CONFIG_KEYS.returnBaseM}
          label={t("returnBaseLabel")}
          unit="m"
          rule={(base, read) =>
            base > Number(read(SWARM_CONFIG_KEYS.returnMaxM) || Infinity) ? t("returnCrossed") : null}
        />
        <ConfigNumberField configKey={SWARM_CONFIG_KEYS.returnStepM} label={t("returnStepLabel")} unit="m" />
        <ConfigNumberField
          configKey={SWARM_CONFIG_KEYS.returnMaxM}
          label={t("returnMaxLabel")}
          unit="m"
          rule={(max, read) =>
            max < Number(read(SWARM_CONFIG_KEYS.returnBaseM) || 0) ? t("returnCrossed") : null}
        />
      </Card>

      <Card title={t("flockTitle")}>
        {gain(SWARM_CONFIG_KEYS.flockCohesion, "cohesion")}
        {gain(SWARM_CONFIG_KEYS.flockAlignment, "alignment")}
        {gain(SWARM_CONFIG_KEYS.flockSeparationGain, "separationGain")}
        <ConfigNumberField configKey={SWARM_CONFIG_KEYS.flockRadiusM} label={t("flockRadiusLabel")} help={t("flockRadiusHint")} unit="m" />
        <ConfigNumberField configKey={SWARM_CONFIG_KEYS.flockNeighbors} label={t("flockNeighborsLabel")} help={t("flockNeighborsHint")} />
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
