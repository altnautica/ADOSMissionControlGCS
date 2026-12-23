"use client";

/**
 * @module command/settings/RadioSection
 * @description The WFB radio's configuration: fleet addressing, the link
 * preset, band and hopping switches, and the modulation rung. Three values are
 * shown and never writable: the fleet slot (the ground station issues it; two
 * transmitters on one slot reset each other's decoder about once a second), the
 * channel (pairing and hopping own it) and the transmit power (the Link tab's
 * slider owns it live). A channel width is offered only on the userspace
 * driver, and only the widths the paired radio advertises. On a drone a preset
 * goes to the running radio; the band and the width wait for its next start.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import type { NodeProfile } from "@/lib/nodes/node-profile";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import { tuningWarning } from "@/components/hardware/radio/labels";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import {
  ConfigNumberField,
  ConfigReadonlyRow,
  ConfigSelectField,
  ConfigToggleField,
  ReadoutRow,
} from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { readConfigPath } from "./use-node-config";
import { useNodeDirectAgent } from "./use-node-direct-agent";

interface SectionProps {
  /** The live rung comes from this node's own capability slice. */
  nodeDeviceId: string | null;
  profile: NodeProfile;
}

/** The top rung the adaptive ladder is built to reach. A cap AT the ceiling
 * constrains nothing, so the readout drops the "capped N" clause there. */
const LADDER_CEILING_MCS = 5;

/** The MCS index each non-conservative link preset forces at radio start,
 * overwriting `mcs_index` (the agent's `link_preset_trio`). Conservative keeps
 * the stored value, and an unknown preset name is a no-op on the agent. */
const PRESET_FORCED_MCS: Record<string, number> = {
  balanced: 3,
  aggressive: 5,
};

const PRESET_KEY = "video.wfb.wfb_link_preset";

export function RadioSection({ nodeDeviceId, profile }: SectionProps) {
  const t = useTranslations("nodeSettings.radio");
  const tRadio = useTranslations("hardware.radio");
  const { config, write, refresh, withArmedOverride } = useSettingsForm();
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  // The running rung, not the configured one, so the operator sees what the
  // transmitter is actually doing.
  const radio = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, nodeDeviceId)?.radio ?? null,
  );

  const presetOptions = [
    { value: "conservative", label: t("presetConservative") },
    { value: "balanced", label: t("presetBalanced") },
    { value: "aggressive", label: t("presetAggressive") },
  ];
  const bandOptions = [
    { value: "u-nii-1", label: t("bandUnii1") },
    { value: "u-nii-3", label: t("bandUnii3") },
    { value: "all", label: t("bandAll") },
  ];

  const adaptive = readConfigPath(config, "video.wfb.adaptive_bitrate_enabled");
  // The rung controls depend on who owns the rung. Until the document says
  // whether the ladder runs, neither branch is drawn: the manual field on a
  // node running the ladder would be a writer the controller overrides.
  const adaptiveKnown = typeof adaptive === "boolean";
  const adaptiveOn = adaptive === true;
  // A balanced / aggressive preset overwrites `mcs_index` at every radio
  // start, so a stored manual rung would be silently replaced.
  const preset = readConfigPath(config, "video.wfb.wfb_link_preset");
  const presetMcs =
    typeof preset === "string" && Object.hasOwn(PRESET_FORCED_MCS, preset)
      ? PRESET_FORCED_MCS[preset]
      : null;
  const presetName =
    preset === "balanced" ? t("presetBalanced") : t("presetAggressive");
  const isDrone = profile === "drone";
  // Measured off-air, not a config echo: this is the peer's real transmit
  // rung. Null before a frame decodes — and 0 is a real rung, so an absent
  // reading must never render as MCS 0.
  const liveMcs = radio?.mcsIndex ?? null;
  const liveSnr = radio?.snrDb ?? null;
  const liveCap = radio?.mcsLadderCap ?? null;
  const baseRung =
    liveMcs == null
      ? null
      : liveSnr == null
        ? t("rungNoSnr", { mcs: liveMcs })
        : t("rung", { mcs: liveMcs, snr: Math.round(liveSnr) });
  // A cap below the ladder ceiling is why a strong link can sit low; at the
  // ceiling it explains nothing, so the clause is dropped.
  const liveRung =
    baseRung !== null && liveCap !== null && liveCap < LADDER_CEILING_MCS
      ? t("rungCapped", { rung: baseRung, cap: liveCap })
      : baseRung;
  // Channel width is a userspace-driver feature, and a width is only worth
  // offering when the paired radio advertises it (bit 0..4 = 5/10/20/40/80).
  const peerWidths = radio?.backend === "userspace" ? radio.peerWidths : null;
  const widthOptions =
    peerWidths === null
      ? []
      : (
          [
            [5, 0, t("width5")],
            [10, 1, t("width10")],
            [20, 2, t("width20")],
            [40, 3, t("width40")],
          ] as const
        )
          .filter(([, bit]) => (peerWidths & (1 << bit)) !== 0)
          .map(([mhz, , label]) => ({ value: String(mhz), label }));

  // The drone's radio takes a preset while it runs. When it does not answer,
  // the value is stored for its next start instead.
  const setPresetNow = async (next: string) => {
    if (!client) return write(PRESET_KEY, next);
    const { warnings } = await withArmedOverride((force) => client.setVideoConfig({ preset: next }, { force }));
    if (warnings?.includes("radio_unavailable")) return write(PRESET_KEY, next);
    const readBack = await refresh();
    if (warnings?.length) throw new AgentWriteRefusal(tuningWarning(tRadio, warnings));
    return readBack;
  };
  const reading = (value: string | null) => value ?? t("noReading");

  return (
    <CardPairs>
      <Card title={t("fleetTitle")}>
        <ConfigNumberField configKey="video.wfb.fleet_id" label={t("fleetIdLabel")} help={t("fleetIdHint")} />
        {/* Slot 0 is the ground station's own slot. On a drone it means the
            ground station never issued one, and the radio refuses to start
            a drone without a slot. */}
        <ConfigReadonlyRow
          text
          configKey="video.wfb.fleet_slot"
          label={t("fleetSlotLabel")}
          help={t("fleetSlotHint")}
          format={(raw) =>
            typeof raw !== "number" || !Number.isFinite(raw)
              ? null
              : raw !== 0
                ? t("fleetSlotDrone", { slot: raw })
                : isDrone
                  ? t("fleetSlotUnassigned")
                  : t("fleetSlotGround")
          }
          warn={(raw) => isDrone && raw === 0}
        />
        <ConfigReadonlyRow configKey="video.wfb.channel" label={t("channelLabel")} help={t("channelHint")} />
        <ConfigReadonlyRow configKey="video.wfb.tx_power_dbm" label={t("txPowerLabel")} help={t("txPowerHint")} />
      </Card>

      <Card title={t("linkTitle")}>
        <ConfigSelectField
          configKey={PRESET_KEY}
          label={t("presetLabel")}
          help={t("presetHint")}
          options={presetOptions}
          write={isDrone ? setPresetNow : undefined}
          live={isDrone && client !== null}
        />
        <ConfigSelectField configKey="video.wfb.band" label={t("bandLabel")} help={t("bandHint")} options={bandOptions} />
        <ConfigToggleField configKey="video.wfb.auto_hop_enabled" label={t("autoHopLabel")} help={t("autoHopHint")} />
        <ConfigToggleField configKey="video.wfb.adaptive_bitrate_enabled" label={t("adaptiveLabel")} help={t("adaptiveHint")} />
        {widthOptions.length > 0 && (
          <ConfigSelectField configKey="video.wfb.width_mhz" label={t("widthLabel")} help={t("widthHint")} options={widthOptions} />
        )}
      </Card>

      {/* The manual rung goes away while the ladder owns it, so there is never
          a field the controller silently overrides. */}
      <Card title={t("modulationTitle")}>
        <div className="grid gap-x-10 @min-[900px]:grid-cols-2">
        {!adaptiveKnown ? (
          <ReadoutRow label={t("mcsLabel")} value={null} />
        ) : adaptiveOn ? (
          <>
            <ReadoutRow
              label={t("mcsAutoLabel")}
              help={t("mcsAutoHint")}
              value={reading(liveRung === null ? null : t("mcsAutoValue", { rung: liveRung }))}
            />
            {/* The cap is why a strong link can sit at a low rung: policy, not
                a degraded link. It is the one rung decision left to the
                operator once the ladder owns the rest. */}
            <ConfigNumberField configKey="video.wfb.adaptive_mcs_max" label={t("mcsCapLabel")} help={t("mcsCapHint")} />
          </>
        ) : (
          <>
            {presetMcs !== null ? (
              <ReadoutRow
                label={t("mcsLabel")}
                help={t("mcsPresetHint")}
                value={t("mcsPresetValue", { mcs: presetMcs, preset: presetName })}
              />
            ) : (
              <ConfigNumberField configKey="video.wfb.mcs_index" label={t("mcsLabel")} help={t("mcsHint")} />
            )}
            <ReadoutRow label={t("mcsLiveLabel")} help={t("mcsLiveHint")} value={reading(liveRung)} />
          </>
        )}
        </div>
      </Card>
    </CardPairs>
  );
}
