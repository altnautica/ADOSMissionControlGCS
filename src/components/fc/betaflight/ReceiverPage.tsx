"use client";

/**
 * @module fc/betaflight/ReceiverPage
 * @description Betaflight's receiver: its protocol, pulse limits, smoothing and channel
 * map. The vehicle's own reply is written back with only the edited fields
 * changed, so fields this build does not know survive.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { NumberCell, Row, SelectCell, ToggleCell, optionsFrom } from "@/components/fc/workbench/controls";
import { bfReceiverPage } from "@/components/fc/pages/bf-receiver";
import { NO_SETTINGS, heldChanges, readHeld, useHeldFields, type HeldSettings } from "@/components/fc/msp/held-fields";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import type { FcValues } from "@/components/fc/workbench/page-spec";
import { accepted, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { SticksVisual } from "@/components/fc/visuals/SticksVisual";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import type { BfRxConfig, DroneProtocol } from "@/lib/protocol/types";
import { BF_SERIALRX_PROVIDERS, RX_MAP_CHANNELS, isRxMapPermutation } from "./receiver-config";


interface Receiver {
  config: BfRxConfig | null;
  map: number[];
  held: HeldSettings;
}

const EMPTY: Receiver = { config: null, map: [], held: NO_SETTINGS };
const NO_VALUES: FcValues = { get: () => undefined, has: () => false };
const NOTHING = new Set<string>();
const PROVIDERS = optionsFrom(BF_SERIALRX_PROVIDERS);
/** PWM_PULSE_MIN and PWM_PULSE_MAX: what the firmware takes as a pulse limit. */
const PULSE = { min: 750, max: 2250 };
/** The firmware's default window; a narrower one can drop a normal transmitter. */
const DEFAULT_WINDOW = { min: 885, max: 2115 };

type Field = Exclude<keyof BfRxConfig, "raw">;

const read = async (protocol: DroneProtocol): Promise<Receiver> => {
  const msp = mspOf(protocol);
  const [config, map] = await Promise.all([msp.getRxConfig(), msp.getRxMap()]);
  return { config, map, held: await readHeld(protocol, bfReceiverPage) };
};
const sameMap = (a: Receiver, b: Receiver) => a.map.join() === b.map.join();
const changedFields = (a: Receiver, b: Receiver) =>
  a.config && b.config ? (Object.keys(a.config) as (keyof BfRxConfig)[]).filter((k) => k !== "raw" && a.config![k] !== b.config![k]) : [];
const count = (draft: Receiver, saved: Receiver) => changedFields(draft, saved).length + (sameMap(draft, saved) ? 0 : 1) + heldChanges(draft.held, saved.held);

export function ReceiverPage() {
  const t = useTranslations("fcTables");
  const tField = useTranslations("fcFields");
  const tPage = useTranslations("fcPages");
  const fields = useHeldFields(bfReceiverPage);
  // The serial receiver opens at start: a new protocol waits for one.
  const write = useCallback(async (protocol: DroneProtocol, draft: Receiver, saved: Receiver) => {
    const msp = mspOf(protocol);
    await fields.write(protocol, draft.held, saved.held);
    if (draft.config && changedFields(draft, saved).length > 0) {
      accepted(await msp.setRxConfig(draft.config));
      if (draft.config.serialrxProvider !== saved.config?.serialrxProvider) noteRestartNeeded(protocol, tField("receiverProtocol"));
    }
    if (!sameMap(draft, saved)) accepted(await msp.setRxMap(draft.map));
  }, [tField, fields]);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Receiver>({
    id: "receiver", initial: EMPTY, read, write, count,
    problem: ({ map, held }, before) => (map.length === 0 || isRxMapPermutation(map) ? fields.problem(held, before.held) : t("mapRepeats")),
  });
  const { config, map } = draft;
  const locked = page.loading;
  const change = (patch: Partial<BfRxConfig>) => setDraft((d) => (d.config ? { ...d, config: { ...d.config, ...patch } } : d));
  const isChanged = (field: Field) => saved.config !== null && config?.[field] !== saved.config[field];
  const number = (field: Field, label: string, limits: { min?: number; max?: number; unit?: string; step?: number }) => (
    <Row label={label} changed={isChanged(field)}>
      <NumberCell label={label} value={Number(config![field])} unit="" {...limits} disabled={locked} onChange={(v) => change({ [field]: v })} />
    </Row>
  );
  const pulses = { ...PULSE, unit: "µs", step: 5 };
  const narrow = config !== null && (config.rxMinUsec > DEFAULT_WINDOW.min || config.rxMaxUsec < DEFAULT_WINDOW.max);
  const inputs = map.map((_, i) => ({ value: String(i), label: t("inputN", { n: i + 1 }) }));
  return (
    <FcPage id="receiver" title={tPage("receiver")} help={tPage("receiverHelp")} visual={<SticksVisual values={NO_VALUES} dirty={NOTHING} set={() => undefined} />} {...page}>
      {!hasLoaded || !config ? <Card state="loading" /> : (
        <div className="flex flex-col gap-3">
          <FcGroups count={3}>
            <Card title={t("receiverInput")} className="h-auto">
              <Row label={tField("receiverProtocol")} changed={isChanged("serialrxProvider")}>
                <SelectCell label={tField("receiverProtocol")} value={config.serialrxProvider} options={PROVIDERS} disabled={locked} onChange={(serialrxProvider) => change({ serialrxProvider })} />
              </Row>
              {number("spektrumSatBind", tField("spektrumBind"), { min: 0, max: 10 })}
              {number("rxMinUsec", tField("shortestPulse"), pulses)}
              {number("rxMaxUsec", tField("longestPulse"), pulses)}
              {narrow && <p className="text-xs text-status-warning">{t("narrowWindow", DEFAULT_WINDOW)}</p>}
            </Card>
            <Card title={t("sticks")} className="h-auto">
              {number("midrc", t("centre"), { min: 1200, max: 1700, unit: "µs" })}
              {number("mincheck", tField("stickLow"), pulses)}
              {number("maxcheck", tField("stickHigh"), pulses)}
              {number("airModeThresholdPct", t("airmodeThrottle"), { min: 0, max: 100, unit: "%" })}
              {number("fpvCamAngle", t("cameraAngle"), { min: 0, max: 90, unit: "°" })}
            </Card>
            <Card title={t("smoothing")} help={t("smoothingHelp")} className="h-auto">
              <Row label={t("smoothing")} changed={isChanged("rcSmoothing")}>
                <ToggleCell label={t("smoothing")} checked={config.rcSmoothing !== 0} disabled={locked} onChange={(on) => change({ rcSmoothing: on ? 1 : 0 })} />
              </Row>
              {number("rcSmoothingSetpointCutoff", t("setpointCutoff"), { min: 0, max: 255, unit: "Hz" })}
              {number("rcSmoothingThrottleCutoff", t("throttleCutoff"), { min: 0, max: 255, unit: "Hz" })}
              {number("rcSmoothingAutoFactorRpy", t("autoFactor"), { min: 0, max: 250 })}
              {number("rcSmoothingAutoFactorThrottle", t("autoFactorThrottle"), { min: 0, max: 250 })}
            </Card>
            {fields.cards(draft.held, saved.held, locked, (next) => setDraft((d) => ({ ...d, held: next(d.held) })))}
            {map.length > 0 && (
              <Card title={t("channelMap")} help={t("channelMapHelp")} className="h-auto">
                {map.map((input, i) => {
                  const label = RX_MAP_CHANNELS[i] ?? t("channelN", { n: i + 1 });
                  return (
                    <Row key={i} label={label} changed={input !== saved.map[i]}>
                      <SelectCell label={label} value={input} options={inputs} disabled={locked}
                        // Taking an input gives its owner the one let go, so each stays used once.
                        onChange={(next) => setDraft((d) => ({ ...d, map: d.map.map((v, k) => (k === i ? next : v === next ? d.map[i] : v)) }))} />
                    </Row>
                  );
                })}
              </Card>
            )}
          </FcGroups>
        </div>
      )}
    </FcPage>
  );
}
