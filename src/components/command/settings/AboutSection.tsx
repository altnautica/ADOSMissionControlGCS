"use client";

/**
 * @module command/settings/AboutSection
 * @description About this node: its name, what it is and which board profile it
 * runs, set at install and shown read-only, and how much its services log. A
 * profile switch is a setup change, so it is not offered here. On somebody's own
 * computer it also says what the install leaves alone.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { ConfigReadonlyRow, ConfigSelectField, ConfigTextField } from "./ConfigFields";
import type { HostKind } from "./use-node-host";

/** The agent's stored `agent.profile` values, with their label keys. */
const PROFILE_LABELS: Record<string, string> = {
  auto: "profile.optionAuto",
  drone: "profile.optionDrone",
  ground_station: "profile.optionGroundStation",
  workstation: "profile.optionWorkstation",
  compute: "profile.optionCompute",
  visor: "profile.optionVisor",
};

export function AboutSection({ hostKind }: { hostKind: HostKind | null }) {
  const t = useTranslations("nodeSettings");
  return (
    <CardPairs>
      <Card title={t("about.identityTitle")}>
        <ConfigTextField
          configKey="agent.name"
          label={t("about.nameLabel")}
          help={t("about.nameHint")}
          validate={(name) => (name === "" ? t("about.nameEmpty") : null)}
        />
        <ConfigReadonlyRow configKey="agent.device_id" label={t("about.deviceIdLabel")} />
        <ConfigReadonlyRow
          text
          configKey="agent.profile"
          label={t("profile.label")}
          help={t("profile.hint")}
          format={(raw) =>
            typeof raw !== "string" || raw === ""
              ? null
              : PROFILE_LABELS[raw] ? t(PROFILE_LABELS[raw]) : raw
          }
        />
      </Card>
      <Card title={t("about.softwareTitle")}>
        <ConfigSelectField
          configKey="logging.level"
          label={t("advanced.logLevelLabel")}
          options={[
            { value: "debug", label: t("about.logDebug") },
            { value: "info", label: t("about.logInfo") },
            { value: "warning", label: t("about.logWarning") },
            { value: "error", label: t("about.logError") },
            { value: "critical", label: t("about.logCritical") },
          ]}
        />
        {/* Read from the board override file, not a config key anyone can write. */}
        <ConfigReadonlyRow
          text
          configKey="agent.board_override"
          label={t("advanced.boardOverrideLabel")}
          help={t("advanced.boardOverrideHint")}
          format={(raw) =>
            typeof raw === "string" && raw.length > 0 ? raw : t("advanced.boardOverrideAuto")
          }
        />
      </Card>
      {hostKind === "personal" && (
        <Card title={t("thisComputer.title")}>
          <p className="text-xs text-text-secondary">{t("thisComputer.leftAlone")}</p>
        </Card>
      )}
    </CardPairs>
  );
}
