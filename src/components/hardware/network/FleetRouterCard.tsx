"use client";

/**
 * @module FleetRouterCard
 * @description The operator's own Wi-Fi router, which drones can join instead of
 * or beside the ground station's hotspot: on/off, its Wi-Fi name and passphrase,
 * and the wired port it is on. Edits wait in the page's change bar and are sent
 * as one write. The node never returns the passphrase, so that field starts
 * empty and is sent only when something is typed.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { DraftInput, DraftSelect, DraftToggle } from "@/components/command/settings/DraftFields";
import { useDraftGroup } from "@/components/command/settings/SettingsForm";
import { Card } from "@/components/ui/card";
import { SettingRow } from "@/components/ui/setting-row";
import { wpaPassphraseProblem } from "@/lib/agent/wifi-passphrase";
import type { FleetRouterUpdate, FleetRouterView } from "@/lib/api/ground-station/types";

const GROUP = "fleet-router";

interface Props {
  router: FleetRouterView | null;
  /** Send the edited settings; rejects with the reason when they did not land. */
  onSave: (update: FleetRouterUpdate) => Promise<void>;
}

export function FleetRouterCard({ router, onSave }: Props) {
  const t = useTranslations("hardware.fleetRouter");
  const tWifi = useTranslations("hardware.wifiSection");
  const tNet = useTranslations("nodeSettings");

  useDraftGroup(GROUP, (values) => {
    const update: FleetRouterUpdate = {};
    if (values["router.ssid"] !== undefined) update.ssid = values["router.ssid"];
    if (values["router.passphrase"]) update.passphrase = values["router.passphrase"];
    if (values["router.interface"] !== undefined) update.interface = values["router.interface"];
    if (values["router.enabled"] !== undefined) update.enabled = values["router.enabled"] === "true";
    return onSave(update);
  });

  const nameProblem = (ssid: string) => {
    const bytes = new TextEncoder().encode(ssid).length;
    return bytes < 1 || bytes > 32 || /[\x00-\x1f\x7f]/.test(ssid) ? t("nameInvalid") : null;
  };
  const passphraseProblem = (passphrase: string) => {
    const problem = wpaPassphraseProblem(passphrase);
    return problem && tNet(`network.${problem}`);
  };
  // Drones can only have joined a router that was set up before.
  const confirm = router?.ssid && router.passphrase_set
    ? { title: t("changeTitle"), message: t("changeMessage"), confirmLabel: t("changeConfirm") }
    : undefined;

  return (
    <Card title={t("title")} state={router ? "ready" : "loading"}>
      {router && (
        <>
          {[router.problem, ...router.warnings].filter(Boolean).map((notice) => (
            <p
              key={notice}
              role="status"
              className="mb-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning"
            >
              {notice}
            </p>
          ))}
          <p className="text-2xs text-text-tertiary">{t("both")}</p>
          <DraftToggle
            group={GROUP}
            id="router.enabled"
            label={tWifi("enabled")}
            help={t("enabledHelp")}
            current={String(router.enabled)}
          />
          <DraftInput
            group={GROUP}
            confirm={confirm}
            id="router.ssid"
            label={t("name")}
            current={router.ssid}
            validate={nameProblem}
          />
          <DraftInput
            group={GROUP}
            confirm={confirm}
            secret
            exact
            id="router.passphrase"
            label={tWifi("passphrase")}
            current=""
            placeholder={router.passphrase_set ? tWifi("passphraseUnchanged") : undefined}
            note={router.passphrase_set ? t("passphraseSet") : undefined}
            validate={passphraseProblem}
          />
          <PortSelect router={router} />
          {router.addr && (
            <SettingRow label={t("address")} note={t("reserve")}>
              <span className="font-mono text-xs text-text-primary tabular-nums">{router.addr}</span>
            </SettingRow>
          )}
        </>
      )}
    </Card>
  );
}

/** Which wired port the router is on. Nothing to choose with one port, unless
 * the saved choice is a port this computer no longer has. */
function PortSelect({ router }: { router: FleetRouterView }) {
  const t = useTranslations("hardware.fleetRouter");
  const { interface: chosen, ports } = router;
  const gone = chosen !== "" && !ports.some((port) => port.mac === chosen);
  if (ports.length <= 1 && !gone) return null;
  return (
    <DraftSelect
      group={GROUP}
      id="router.interface"
      label={t("port")}
      current={chosen}
      options={[
        { value: "", label: t("portAutomatic") },
        ...ports.map(({ mac, name, addr }) => ({ value: mac, label: `${name} (${addr ?? t("portNoAddress")})` })),
        ...(gone ? [{ value: chosen, label: t("portGone", { mac: chosen }) }] : []),
      ]}
    />
  );
}
