"use client";

import { useTranslations } from "next-intl";
import type { CommandAgentSummary } from "@/hooks/use-command-agent-fleet";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { profileTypeKey } from "@/components/command/nodes/NodeRow";
import { linkStateReach } from "@/components/hardware/radio/labels";
import type { EffProfile } from "@/lib/nodes/node-profile";

// What the node is and how it stands, over the tile's picture.
export function TileBadges({
  effProfile,
  agent,
}: {
  effProfile: EffProfile;
  agent: CommandAgentSummary;
}) {
  const t = useTranslations("commandFleet");
  const tNode = useTranslations("nodeConsole");
  const live = agent.liveness;
  const radio = agent.radio;
  const reach = radio ? linkStateReach(radio.state) : "down";
  const roleLabel =
    agent.role === "direct"
      ? t("roleDirect")
      : agent.role === "relay"
        ? t("roleRelay")
        : agent.role === "receiver"
          ? t("roleReceiver")
          : null;
  const typeBadge =
    effProfile === "ground-station"
      ? t("profileGround")
      : effProfile === "drone"
        ? t("profileDrone")
        : tNode(`type.${profileTypeKey(effProfile)}`);

  return (
    <div className="flex flex-wrap items-center gap-1">
      <LinkChip tone={live === "live" ? "success" : live === "stale" ? "warning" : "muted"}>{t(live)}</LinkChip>
      <LinkChip>{typeBadge}</LinkChip>
      {effProfile === "drone" && live === "live" && !agent.system.fcReachable && <LinkChip>{t("fcOff")}</LinkChip>}
      {/* Armed is stated only for a node heard from now, never from its last snapshot. */}
      {live === "live" && agent.telemetry.armed === true && <LinkChip tone="error">{t("armed")}</LinkChip>}
      {effProfile === "ground-station" && (
        <>
          {roleLabel && <LinkChip>{roleLabel}</LinkChip>}
          {live === "live" && (
            <LinkChip tone={reach === "unproven" ? "warning" : reach === "up" ? "success" : "muted"}>
              {reach === "unproven" ? t("linkUnverified") : reach === "up" ? t("linked") : t("noLink")}
            </LinkChip>
          )}
        </>
      )}
    </div>
  );
}
