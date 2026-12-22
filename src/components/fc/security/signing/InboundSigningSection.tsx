"use client";

/**
 * @module fc/security/signing/InboundSigningSection
 * @description Signatures on what the vehicle sends, per MAVLink link: frames
 * verified against this browser's key, frames that failed and frames that
 * arrived unsigned, and the switch that drops every frame of the last two.
 *
 * Verified and failed counts move only while a key is loaded: with no key
 * there is nothing to verify against.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Row, ToggleCell } from "@/components/fc/workbench/controls";
import { cn } from "@/lib/utils";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { useSettingsStore } from "@/stores/settings-store";
import { useSigningStore } from "@/stores/signing-store";

export function InboundSigningSection() {
  const t = useTranslations("fcPanels.inboundSigningSection");
  const protocol = useDroneManager(selectSelectedProtocol);
  const counters = useSigningStore((s) => s.linkCounters);
  const enforce = useSettingsStore((s) => s.enforceInboundSigning);
  const setEnforce = useSettingsStore((s) => s.setEnforceInboundSigning);
  const links = protocol?.linkInfo ?? [];
  const number = "py-1 text-right font-mono tabular-nums";
  return (
    <Card title={t("inboundVerification")} help={t("inboundHelp")} className="h-auto">
      {links.length === 0 ? (
        <p className="py-1 text-xs text-text-tertiary">{t("noMAVLinkLinkIsOpen")}</p>
      ) : (
        <table className="w-full text-xs text-text-secondary">
          <thead>
            <tr className="text-text-tertiary">
              <th scope="col" className="py-1 text-left font-medium">{t("link")}</th>
              {(["verified", "failed", "unsigned"] as const).map((key) => <th key={key} scope="col" className="py-1 text-right font-medium">{t(key)}</th>)}
            </tr>
          </thead>
          <tbody>
            {links.map((link) => {
              const c = counters[link.id];
              return (
                <tr key={link.id}>
                  <th scope="row" className="py-1 text-left font-normal">
                    {link.label}
                    {link.isPrimary && <span className="ml-2 text-text-tertiary">{t("primary")}</span>}
                  </th>
                  <td className={number}>{c ? c.signedOk : "—"}</td>
                  <td className={cn(number, c && c.signedBad > 0 && "text-status-error")}>{c ? c.signedBad : "—"}</td>
                  <td className={number}>{c ? c.unsigned : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <Row label={t("requireSigned")} help={t("requireSignedBody")}>
        <ToggleCell label={t("requireSigned")} checked={enforce} onChange={setEnforce} />
      </Row>
    </Card>
  );
}
