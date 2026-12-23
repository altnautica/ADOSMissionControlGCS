"use client";

/**
 * @module config/RcTransmitterCard
 * @description An EdgeTX/OpenTX radio's setup: channel order, reverses, the
 * switch channels, a live channel monitor and why arming is refused. The
 * `browser` target edits the radio plugged into this computer; `station`
 * edits the one plugged into the ground station, over its REST API.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingSelect, SettingSwitch } from "@/components/ui/setting-row";
import { useGroundStationPoll } from "@/components/command/nodes/ground-station/use-gs-poll";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import { specString } from "@/lib/cockpit/spec-strings";
import { usePadStatusStore } from "@/lib/input/pad-status";
import { RC_DEFAULTS, RC_SPEC } from "@/lib/input/rc-pad";
import { RC_CHANNEL_ORDERS, validateRcSettings, type RcFunction, type RcSettings } from "@/lib/input/rc-transmitter";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useInputStore } from "@/stores/input-store";

/** How often the ground station is asked why arming is refused. */
const STATION_POLL_MS = 2000;

const FUNCTIONS: readonly RcFunction[] = ["A", "E", "T", "R"];
const SWITCHES = ["arm_channel", "kill_channel", "rth_channel", "pause_channel"] as const;
type SwitchField = (typeof SWITCHES)[number];

const OFF = "off";
const SWITCH_OPTIONS = [
  { value: OFF, label: specString("controls.rc.channel_off") },
  ...Array.from({ length: RC_SPEC.switch_channel_max - RC_SPEC.switch_channel_min + 1 }, (_, i) => {
    const n = RC_SPEC.switch_channel_min + i;
    return { value: String(n), label: specString("controls.rc.channel", { n }) };
  }),
];
const ORDER_OPTIONS = RC_CHANNEL_ORDERS.map((o) => ({ value: o, label: o }));

/** The station's refusal message from a 422 body, else the error's text. */
function errorMessage(err: unknown): string {
  if (err instanceof AgentHttpError) {
    try {
      const body = JSON.parse(err.body) as { detail?: { error?: { message?: string; code?: string } } };
      const e = body.detail?.error;
      if (e?.message ?? e?.code) return (e.message ?? e.code) as string;
    } catch {
      // Not JSON: fall through to the raw text.
    }
  }
  return err instanceof Error ? err.message : String(err);
}

interface EditorProps {
  rc: RcSettings;
  onChange: (next: RcSettings) => void;
  channels: readonly number[] | null;
  armBlock: string | null;
  status: string | null;
}

function RcEditor({ rc, onChange, channels, armBlock, status }: EditorProps) {
  const toggleReverse = (f: RcFunction, on: boolean) =>
    onChange({ ...rc, reverse: on ? [...rc.reverse.filter((r) => r !== f), f] : rc.reverse.filter((r) => r !== f) });
  const setSwitch = (field: SwitchField, v: string) => onChange({ ...rc, [field]: v === OFF ? null : Number(v) });
  const on = (n: number | null) => n !== null && (channels?.[n - 1] ?? -1) > RC_SPEC.conditioning.switch_on_above;

  return (
    <Card title={specString("controls.rc.title")} help={specString("controls.rc.hint")} bodyClassName="gap-3">
      <div data-testid="rc-transmitter-card" className="flex flex-col gap-3">
        {armBlock && (
          <p role="status" className="text-xs text-status-warning" data-testid="rc-arm-block">
            {specString(`controls.rc.blocked.${armBlock}`)}
          </p>
        )}
        <div className="grid gap-x-10 @min-[900px]:grid-cols-2">
          <SettingSelect
            label={specString("controls.rc.channel_order")}
            options={ORDER_OPTIONS}
            value={rc.channel_order}
            onChange={(v) => onChange({ ...rc, channel_order: v })}
          />
          {SWITCHES.map((field) => (
            <SettingSelect
              key={field}
              label={specString(`controls.rc.${field}`)}
              options={SWITCH_OPTIONS}
              value={rc[field] === null ? OFF : String(rc[field])}
              onChange={(v) => setSwitch(field, v)}
            />
          ))}
        </div>
        <fieldset>
          <legend className="text-xs text-text-tertiary">{specString("controls.rc.reverse")}</legend>
          <div className="grid gap-x-10 @min-[900px]:grid-cols-2">
            {FUNCTIONS.map((f) => (
              <SettingSwitch
                key={f}
                label={specString(`controls.rc.fn.${f}`)}
                checked={rc.reverse.includes(f)}
                onChange={(on) => toggleReverse(f, on)}
              />
            ))}
          </div>
        </fieldset>
        {channels && (
          <div className="flex flex-col gap-1 text-xs" data-testid="rc-monitor">
            <span className="text-text-tertiary">{specString("controls.rc.monitor")}</span>
            {channels.slice(0, 8).map((v, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-10 font-mono text-text-secondary">{specString("controls.rc.channel", { n: i + 1 })}</span>
                <div className="relative h-2 flex-1 rounded-sm bg-bg-tertiary">
                  <div
                    className="absolute top-0 h-2 rounded-sm bg-accent-primary"
                    style={{ left: `${Math.min(50, 50 + v * 50)}%`, width: `${Math.abs(v) * 50}%` }}
                  />
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-3">
              {SWITCHES.filter((f) => rc[f] !== null).map((f) => (
                <span key={f} data-on={on(rc[f])} className={on(rc[f]) ? "text-accent-primary" : "text-text-tertiary"}>
                  {specString(`controls.rc.${f}`)}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="pointer-coarse:min-h-12"
            onClick={() => onChange({ ...RC_DEFAULTS, reverse: [...RC_DEFAULTS.reverse] })}
            data-testid="rc-reset"
          >
            {specString("controls.rc.reset")}
          </Button>
          {status && <span role="status" className="text-xs text-text-secondary" data-testid="rc-status">{status}</span>}
        </div>
      </div>
    </Card>
  );
}

function BrowserRcCard() {
  const rc = useInputStore((s) => s.rc);
  const setRc = useInputStore((s) => s.setRc);
  const channels = useInputStore((s) => s.rcChannels);
  const armBlock = usePadStatusStore((s) => s.rcArmBlock);
  const [status, setStatus] = useState<string | null>(null);
  const onChange = (next: RcSettings) => {
    const err = setRc(next);
    setStatus(err ? specString("controls.rc.invalid", { error: err }) : specString("controls.rc.saved"));
  };
  return <RcEditor rc={rc} onChange={onChange} channels={channels} armBlock={armBlock} status={status} />;
}

/** Keyed by the station: another station's settings must never be edited, or
 * saved, as this one's. */
function StationRcCard() {
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  return <StationRc key={agentUrl ?? ""} />;
}

function StationRc() {
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const apiKey = useAgentConnectionStore((s) => s.apiKey);
  const [rc, setRcState] = useState<RcSettings | null>(null);
  const [armBlock, setArmBlock] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();

  // The reason arming is refused changes as the radio's switches move, so it
  // is read again while the card is open; the setup is only taken once.
  const loaded = useRef(false);
  useGroundStationPoll(agentUrl, apiKey, STATION_POLL_MS, async (api, live) => {
    try {
      const s = await api.getGroundInput();
      if (!live()) return;
      setArmBlock(s.rc_arm_block ?? null);
      if (loaded.current) return;
      loaded.current = true;
      setStatus(null);
      const v = validateRcSettings(s.rc, RC_SPEC);
      setRcState(v.ok ? v.settings : { ...RC_DEFAULTS, reverse: [...RC_DEFAULTS.reverse] });
    } catch (err) {
      if (live() && !loaded.current) setStatus(errorMessage(err));
    }
  });

  const onChange = useCallback(
    (next: RcSettings) => {
      const v = validateRcSettings(next, RC_SPEC);
      if (!v.ok) {
        setStatus(specString("controls.rc.invalid", { error: v.error }));
        return;
      }
      const api = groundStationApiFromAgent(agentUrl, apiKey);
      if (!api) return;
      const prev = rc;
      setRcState(v.settings);
      withArmedOverride((force) => (force ? api.setGroundRc(v.settings, { force }) : api.setGroundRc(v.settings)))
        .then((r) => {
          setRcState(r.rc);
          setStatus(specString("controls.rc.saved"));
        })
        .catch((err: unknown) => {
          setRcState(prev);
          setStatus(specString("controls.rc.invalid", { error: errorMessage(err) }));
        });
    },
    [agentUrl, apiKey, rc, withArmedOverride],
  );

  if (!rc) return status ? <p className="text-xs text-status-error">{status}</p> : null;
  return (
    <>
      <RcEditor rc={rc} onChange={onChange} channels={null} armBlock={armBlock} status={status} />
      {armedOverrideDialog}
    </>
  );
}

/** The RC transmitter setup for the radio on this computer or on the ground station. */
export function RcTransmitterCard({ target }: { target: "browser" | "station" }) {
  return target === "browser" ? <BrowserRcCard /> : <StationRcCard />;
}
