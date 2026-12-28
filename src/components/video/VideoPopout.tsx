"use client";

/**
 * @module video/VideoPopout
 * @description The content of a drone's video window: its full-quality picture
 * with boxes, its name, the quality it streams and the link that carries it.
 * It takes a focus lease of its own and finds the ground station among the
 * nodes paired in this browser. When there is no picture to show it says which
 * step is missing.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { Bearer } from "@/lib/api/ground-station/fleet-members";
import { TIER_LABEL } from "@/lib/video/tier-label";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { useFleetFocusLease } from "@/stores/fleet-focus-store";
import {
  useFleetMember,
  useFleetMembersStore,
  useFleetMembersWatch,
} from "@/stores/ground-station/fleet-members-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { FleetMemberVideo } from "./FleetMemberVideo";

/** How long the ground station may take to answer before the window says so. */
export const STATION_ANSWER_MS = 10_000;

const LINK_KEY = { wifi: "linkWifi", rtl: "linkRadio", none: "linkNone" } as const satisfies Record<Bearer, string>;

export function VideoPopout({ deviceId }: { deviceId: string }) {
  const t = useTranslations("fleetVideo");
  const tShell = useTranslations("shell");
  const demo = useDemoMode();
  useFleetMembersWatch();
  const row = useFleetMember(deviceId);
  const stale = useFleetMembersStore((s) => row !== null && s.byGround[row.groundDeviceId]?.stale === true);
  const linked = row !== null && row.member.bearer !== "none";
  const lease = useFleetFocusLease(deviceId, row?.ctx, linked);
  const name = row?.member.name || deviceId;

  // The app's own title is written after this window first renders, so the
  // drone's name is put back whenever the head changes.
  useEffect(() => {
    const nameWindow = () => {
      if (document.title !== name) document.title = name;
    };
    nameWindow();
    const observer = new MutationObserver(nameWindow);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [name]);

  return (
    <main className="flex h-dvh flex-col bg-media">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-border-default bg-bg-secondary px-3">
        <h1 className="min-w-0 truncate text-ui font-medium text-text-primary">{name}</h1>
        {row && (
          <>
            <Badge variant={linked ? "neutral" : "error"}>{t(LINK_KEY[row.member.bearer])}</Badge>
            <Badge>{t(TIER_LABEL[row.member.tier])}</Badge>
          </>
        )}
        {demo && <Badge variant="warning">{tShell("demo")}</Badge>}
        <p role="status" className="ml-auto truncate text-2xs text-status-warning">
          {stale ? t("stationSilent") : lease?.granted === false ? t("mainRefused", { reason: lease.reason ?? "" }) : ""}
        </p>
      </header>
      <div className="relative flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        {row && linked ? (
          // The picture's own shape, as large as the window allows, so a window
          // of another shape never crops it.
          <div className="aspect-video w-[min(100cqw,177.78cqh)]">
            <FleetMemberVideo ctx={row.ctx} member={row.member} focused={lease?.granted !== false} paused={false} />
          </div>
        ) : (
          <Unreachable deviceId={deviceId} listed={row !== null} />
        )}
      </div>
    </main>
  );
}

/** Why there is no picture: the first missing step on the way to the drone. */
function Unreachable({ deviceId, listed }: { deviceId: string; listed: boolean }) {
  const t = useTranslations("fleetVideo");
  const demo = useDemoMode();
  const hasStation = useLocalNodesStore((s) => s.nodes.some((n) => n.profile === "ground-station"));
  // A station that does not list the drone says so only with a current table.
  const answered = useFleetMembersStore((s) => {
    const tables = Object.values(s.byGround);
    return tables.length > 0 && tables.every((table) => !table.stale);
  });
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), STATION_ANSWER_MS);
    return () => clearTimeout(timer);
  }, []);

  let key: "droneNoLink" | "droneUnknown" | "noStation" | "stationSilent" | "looking" = "looking";
  if (listed) key = "droneNoLink";
  else if (waited && answered) key = "droneUnknown";
  else if (waited && !hasStation && !demo) key = "noStation";
  else if (waited) key = "stationSilent";

  return (
    <p
      role="status"
      data-popout-state={key}
      className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-text-secondary"
    >
      {t(key, { id: deviceId })}
    </p>
  );
}
