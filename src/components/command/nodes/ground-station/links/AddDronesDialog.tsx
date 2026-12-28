"use client";

/**
 * @module ground-station/links/AddDronesDialog
 * @description Makes a join file for new drones, for the station's hotspot or the
 * operator's router, follows the invite behind it
 * and lists the drones as they arrive. The station hands the file over once:
 * it goes straight into the download, and neither it nor its token is kept,
 * stored or logged here. A lost file is replaced by a new one.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusDot } from "@/components/ui/status-dot";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { usePoll } from "@/hooks/use-poll";
import { useClockTick } from "@/lib/agent/freshness";
import {
  getFleetInvite,
  mintFleetInvite,
  revokeFleetInvite,
  type FleetInvite,
  type FleetMembers,
  type InviteNetwork,
} from "@/lib/api/ground-station/fleet-members";
import { fleetNetworkApi } from "@/lib/api/ground-station/fleet-network-source";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { downloadBlob } from "@/lib/download";
import { useClockStore } from "@/stores/clock-store";

const JOIN_FILE_NAME = "ados-join.json";
const INVITE_POLL_MS = 2000;

const STEPS = ["copy", "start", "watch"] as const;

/** `minutes` is the time the file still works, `null` once it does not. */
function InviteState({ invite, minutes }: { invite: FleetInvite; minutes: number | null }) {
  const t = useTranslations("fleetLinks.add");
  return (
    <section className="flex flex-col gap-2 border-t border-border-default pt-3">
      <p className="text-xs text-text-secondary tabular-nums">
        {minutes !== null
          ? t("active", { hours: Math.floor(minutes / 60), minutes: minutes % 60, uses: invite.uses, max: invite.max_uses })
          : t("inactive")}
      </p>
      {minutes !== null && !invite.active && <p className="text-xs text-status-warning">{t("usedUp")}</p>}
      {invite.joined.length > 0 ? (
        <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto" aria-live="polite">
          {invite.joined.map((drone) => (
            <li key={drone.device_id} className="flex items-center gap-2 text-xs">
              <StatusDot status="good" size="xs" label={t("joined")} />
              <span className="text-text-primary">{drone.name}</span>
              <span className="text-text-tertiary">{t("slot", { slot: drone.slot })}</span>
            </li>
          ))}
        </ul>
      ) : (
        invite.active && <p className="text-xs text-text-tertiary">{t("waiting")}</p>
      )}
    </section>
  );
}

/** The Wi-Fi name of the station's hotspot, null until it is read or when it
 * cannot be. */
function useHotspotName(ctx: RequestContext): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    fleetNetworkApi(ctx.baseUrl, ctx.apiKey)
      ?.getNetwork()
      .then(({ ap }) => {
        if (!left) setName(ap.ssid);
      })
      .catch(() => undefined);
    return () => {
      left = true;
    };
  }, [ctx]);
  return name;
}

export function AddDronesDialog({ ctx, doc, onClose }: {
  ctx: RequestContext;
  /** The station's fleet, null while it has reported none. */
  doc: FleetMembers | null;
  onClose: () => void;
}) {
  const t = useTranslations("fleetLinks.add");
  const tLinks = useTranslations("fleetLinks");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const [invite, setInvite] = useState<FleetInvite | null>(null);
  const [picked, setPicked] = useState<InviteNetwork>("router");
  const hotspotName = useHotspotName(ctx);
  const router = doc?.router ?? null;
  const hotspotReady = doc?.hotspots.some((h) => h.up) ?? false;
  const routerReady = router !== null && router.problem === null;
  // With neither ready the station says what is missing, the router's reason
  // first: somebody switched it on.
  const network: InviteNetwork =
    hotspotReady && routerReady ? picked : routerReady || (router && !hotspotReady) ? "router" : "hotspot";
  const wifiName = network === "router" ? router?.ssid : hotspotName;
  const [busy, setBusy] = useState<"making" | "revoking" | null>(null);
  useClockTick();
  const now = useClockStore((s) => s.now);
  // The station calls an invite inactive once every use is taken, but the
  // drones that used it can still rejoin with it: it lives until it expires.
  const msLeft = invite?.expires_at ? invite.expires_at * 1000 - now : 0;
  const minutes = msLeft > 0 ? Math.ceil(msLeft / 60_000) : null;

  // A read that fails keeps the last state: the next one is two seconds away.
  const read = useCallback(
    async (signal?: AbortSignal) => {
      const next = await getFleetInvite(ctx).catch(() => null);
      if (next && !signal?.aborted) setInvite(next);
    },
    [ctx],
  );
  usePoll({ fn: read, intervalMs: INVITE_POLL_MS });

  const run = async (what: "making" | "revoking", call: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await call();
      await read();
    } catch (err) {
      toast(describeAgentError(err, tLinks("failed")), "error");
    } finally {
      setBusy(null);
    }
  };

  const make = () =>
    run("making", async () => {
      const file = await mintFleetInvite(ctx, network);
      downloadBlob(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }), JOIN_FILE_NAME);
    });

  return (
    <Modal
      open
      onClose={onClose}
      title={t("title")}
      footer={
        <>
          {minutes !== null && (
            <Button
              variant="danger"
              loading={busy === "revoking"}
              disabled={busy !== null}
              onClick={() => void run("revoking", () => revokeFleetInvite(ctx))}
            >
              {t("revoke")}
            </Button>
          )}
          <Button
            icon={<Download size={14} aria-hidden />}
            loading={busy === "making"}
            disabled={busy !== null}
            onClick={() => void make()}
          >
            {t(minutes !== null ? "makeAgain" : "make")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm text-text-secondary">
        {hotspotReady && routerReady && (
          <SegmentedControl
            ariaLabel={t("network")}
            value={network}
            onChange={setPicked}
            options={[
              { value: "hotspot", label: t("hotspot") },
              { value: "router", label: tLinks("router") },
            ]}
          />
        )}
        {network === "router" && router?.problem ? (
          <p role="status" className="text-status-warning">
            {router.problem}
          </p>
        ) : (
          <p>{wifiName ? t("wifiName", { ssid: wifiName }) : t("wifiNameUnknown")}</p>
        )}
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 marker:text-text-tertiary">
          {STEPS.map((step) => (
            <li key={step}>{t(`step.${step}`, { file: JOIN_FILE_NAME })}</li>
          ))}
        </ol>
        <p className="text-xs text-text-tertiary">{t(minutes !== null ? "replaces" : "secret")}</p>
        {invite && (minutes !== null || invite.joined.length > 0) && <InviteState invite={invite} minutes={minutes} />}
      </div>
    </Modal>
  );
}
