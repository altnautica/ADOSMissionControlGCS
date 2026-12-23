"use client";

/**
 * @module PhysicalUiTab
 * @description Command-tab home for the physical-UI surface (OLED
 * live card, Buttons, Screens — the button mapping is editable, the screen
 * list read-only in this build). Shared by every node with a front panel
 * (ground station, Visor).
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BluetoothPairModal } from "@/components/hardware/BluetoothPairModal";
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { Page } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Slider } from "@/components/ui/slider";
import { StatRow } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { AgentArmedRefusal, AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import {
  PANEL_BUTTON_DEFAULTS,
  PANEL_SCREEN_DEFAULTS,
  type PanelProfile,
  type UiConfig,
} from "@/lib/api/ground-station/types/ui";
import { isDemoMode } from "@/lib/utils";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { CardPairs } from "../CardPairs";
import { GsPage } from "../ground-station/GsPage";
import { ButtonMappingCard } from "./ButtonMappingCard";

const SLIDER_DEBOUNCE_MS = 300;

export interface PhysicalUiTabProps {
  /** The node this tab is rendered for. Forwarded to the cards that WRITE the
   * node's config so the write cannot land on the previously focused node. */
  nodeDeviceId: string | null;
  /** The node's panel profile: whose button and screen defaults apply. */
  profile: PanelProfile;
}

/** The demo node's panel config. The demo seed is a ground station's; a demo
 * Visor shows the Visor's own defaults under the seeded brightness. */
export function demoUi(seed: UiConfig | null, profile: PanelProfile): UiConfig | null {
  if (profile === "ground_station") return seed;
  const screens = [...PANEL_SCREEN_DEFAULTS[profile]];
  return {
    oled: seed?.oled ?? { brightness: 204 },
    buttons: { mapping: { ...PANEL_BUTTON_DEFAULTS[profile] } },
    screens: { order: screens, enabled: screens },
  };
}

export function PhysicalUiTab({ nodeDeviceId, profile }: PhysicalUiTabProps) {
  const tk = useTranslations("command.physicalUiTab");
  // The transport is this node's own connection, never the ambient one: the
  // focused connection lags the render on a node switch, so reading it would
  // load (and later write) the previously shown node.
  const direct = useNodeDirectAgent(nodeDeviceId);
  const agentUrl = direct?.agentUrl ?? null;
  const apiKey = direct?.apiKey ?? null;
  const client = useMemo(
    () => groundStationApiFromAgent(agentUrl, apiKey),
    [agentUrl, apiKey],
  );

  const storeUi = useGroundStationStore((s) => s.ui);
  const uiFor = useGroundStationStore((s) => s.uiFor);
  // Demo mode has no REST endpoint behind its agent URL, so the seeded config
  // is the node's config there.
  const demo = isDemoMode();
  const demoConfig = useMemo(() => demoUi(storeUi, profile), [storeUi, profile]);
  const ui = demo ? demoConfig : client && uiFor === client.baseUrl ? storeUi : null;
  const lastError = useGroundStationStore((s) => s.lastError);
  const loadUi = useGroundStationStore((s) => s.loadUi);
  const applyOled = useGroundStationStore((s) => s.applyOled);
  const applyButtons = useGroundStationStore((s) => s.applyButtons);
  const storeBluetooth = useGroundStationStore((s) => s.bluetooth);
  const pairedDevices =
    client && storeBluetooth.pairedFor === client.baseUrl ? storeBluetooth.paired : [];
  const loadPairedBluetooth = useGroundStationStore((s) => s.loadPairedBluetooth);
  const forgetBluetooth = useGroundStationStore((s) => s.forgetBluetooth);

  const t = useTranslations("hardware");
  const tForget = useTranslations("appPages.configInput");

  const { toast } = useToast();
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  const [btPairOpen, setBtPairOpen] = useState(false);
  const [forgetTarget, setForgetTarget] = useState<{ mac: string; name: string } | null>(null);

  // Null until this node's own value has been read: the slider then waits.
  const [brightness, setBrightness] = useState<number | null>(null);

  const brightnessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Demo seeds from the demo config whether or not a client resolves.
  useEffect(() => {
    if (demo && demoConfig) setBrightness(demoConfig.oled.brightness);
  }, [demo, demoConfig]);

  // Load this node's UI config and seed the OLED controls from THIS load's
  // result (never from whatever the shared store held for another node). It
  // must not depend on the stored config: the load itself replaces that.
  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    if (!demo) {
      void loadUi(client).then((loaded) => {
        if (cancelled || !loaded) return;
        setBrightness(loaded.oled.brightness);
      });
    }
    void loadPairedBluetooth(client);
    return () => {
      cancelled = true;
    };
  }, [client, demo, loadUi, loadPairedBluetooth]);

  // The client for a write. Demo mode has a truthy agent URL but no REST
  // endpoint, so a write there says it is inert instead of doing nothing.
  const writeClient = () => {
    if (demo) {
      toast(t("demoReadOnly"), "info");
      return null;
    }
    return client;
  };

  const handleForgetBt = async (mac: string, name: string) => {
    const current = writeClient();
    if (!current) return;
    try {
      const ok = await withArmedOverride((force) => forgetBluetooth(current, mac, { force }));
      toast(tForget(ok ? "forgotDevice" : "forgetFailed", { name }), ok ? "info" : "error");
    } catch (err) {
      // Declined: nothing was sent.
      if (!(err instanceof AgentArmedRefusal)) throw err;
    }
  };

  const saveButtons = async (overrides: Record<string, string>) => {
    if (demo) throw new AgentWriteRefusal(t("demoReadOnly"));
    if (!client) return;
    if (await applyButtons(client, overrides)) return;
    throw new AgentWriteRefusal(useGroundStationStore.getState().lastError ?? t("buttons.saveFailed"));
  };

  const handleBrightness = (v: number) => {
    setBrightness(v);
    clearTimeout(brightnessTimerRef.current ?? undefined);
    // The node is fixed when the slider moves: the page may show another one
    // by the time the write goes out.
    const moved = client;
    brightnessTimerRef.current = setTimeout(() => {
      if (demo) {
        toast(t("demoReadOnly"), "info");
        return;
      }
      if (!moved) return;
      void applyOled(moved, { brightness: v }).then((saved) => {
        // A refused write leaves the node as it was, so the slider goes back.
        const held = useGroundStationStore.getState();
        if (!saved && held.ui && held.uiFor === moved.baseUrl) setBrightness(held.ui.oled.brightness);
      });
    }, SLIDER_DEBOUNCE_MS);
  };

  const hasAgent = direct !== null;
  const enabledScreens = new Set(ui?.screens.enabled);

  if (!hasAgent) {
    return (
      <Page
        variant="wide"
        title={t("physicalUi")}
        help={t("physicalUiPage.neutralDescription")}
      >
        <LinkUpPlaceholder variant="loading" />
      </Page>
    );
  }

  return (
    <GsPage id="panel" nodeDeviceId={nodeDeviceId} title={t("physicalUi")} help={t("physicalUiPage.neutralDescription")}>
      {lastError && (
        <p role="alert" className="rounded-lg bg-status-error/10 px-3 py-2 text-xs text-status-error">
          {lastError}
        </p>
      )}
      <CardPairs>
        <ButtonMappingCard profile={profile} mapping={ui?.buttons.mapping ?? null} onSave={saveButtons} />

        {/* Read-only: this build has no writer for the screen order. */}
        <Card
          title={t("screens.title")}
          help={t("screens.readOnlyNote")}
          state={ui ? "ready" : "empty"}
          emptyText={t("screens.notRead")}
        >
          <ol>
            {ui?.screens.order.map((name, idx) => (
              <li key={name}>
                <StatRow
                  text
                  label={<span className="font-mono text-text-primary">{`${idx + 1}. ${name}`}</span>}
                  value={enabledScreens.has(name) ? tk("screenEnabled") : tk("screenDisabled")}
                  tone={enabledScreens.has(name) ? "default" : "muted"}
                />
              </li>
            ))}
          </ol>
        </Card>

        <Card title={t("oled.title")} help={tk("refreshesOncePerSecond")}>
          <div className="flex items-center gap-3 text-xs text-text-secondary">
            <span className="shrink-0">{t("oled.contrast")}</span>
            <Slider
              label={t("oled.contrast")}
              value={brightness ?? 0}
              min={0}
              max={255}
              disabled={brightness === null}
              onChange={handleBrightness}
            />
            <span className="w-8 shrink-0 text-right font-mono text-text-primary tabular-nums">{brightness ?? "—"}</span>
          </div>
        </Card>

        <Card
          title={t("bluetooth.title")}
          state={pairedDevices.length === 0 ? "empty" : "ready"}
          emptyText={tk("noPairedBluetoothDevices")}
          trailing={
            <Button size="sm" variant="secondary" onClick={() => setBtPairOpen(true)}>
              {t("bluetooth.pairNewDevice")}
            </Button>
          }
        >
          <ul className="flex flex-col gap-1.5">
            {pairedDevices.map((dev) => (
              <li
                key={dev.mac}
                className="flex items-center justify-between gap-3 rounded-md bg-bg-tertiary/50 px-2.5 py-1.5"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-ui text-text-primary">{dev.name || tk("unnamedDevice")}</span>
                  <span className="font-mono text-2xs text-text-tertiary">{dev.mac}</span>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setForgetTarget({ mac: dev.mac, name: dev.name || dev.mac })}>
                  {t("bluetooth.forget")}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </CardPairs>

      <ConfirmDialog
        open={forgetTarget !== null}
        title={tForget("forgetTitle", { name: forgetTarget?.name ?? "" })}
        message={tForget("forgetMessage")}
        confirmLabel={tForget("forget")}
        variant="danger"
        onCancel={() => setForgetTarget(null)}
        onConfirm={() => {
          const target = forgetTarget;
          setForgetTarget(null);
          if (target) void handleForgetBt(target.mac, target.name);
        }}
      />
      <BluetoothPairModal open={btPairOpen} onClose={() => setBtPairOpen(false)} />
      {armedOverrideDialog}
    </GsPage>
  );
}
