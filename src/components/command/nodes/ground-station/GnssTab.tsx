"use client";

/**
 * @module ground-station/GnssTab
 * @description Ground-station GNSS lane: receivers (fix, satellites, HDOP,
 * position, PPS lock), the RTK base (mode control, survey-in progress, fixed
 * position), the RTCM corrections it sends and the moving-baseline heading.
 * A node without the GNSS service reads "not fitted", never fabricated
 * numbers. Base writes are refused while the vehicle may be armed; in demo
 * they are inert and say so.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Compass, Satellite, Send } from "lucide-react";
import { Page } from "@/components/ui/page";
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { isDemoMode } from "@/lib/utils";
import {
  groundStationApiFromAgent,
  type GnssBaseBody,
  type GnssStatus,
} from "@/lib/api/ground-station-api";
import type { GnssFix } from "@/lib/api/agent/sensors-types";
import { AgentArmedRefusal } from "@/lib/agent/agent-client/transport";
import { useGnssStore } from "@/stores/ground-station/gnss-store";
import { useGroundStationPoll } from "./use-gs-poll";
import { CardPairs } from "../CardPairs";
import { GnssBaseCard } from "./GnssBaseCard";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { NodeEmptyState } from "@/components/command/nodes/NodeEmptyState";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import type { RadioDiagTone } from "@/components/hardware/radio/labels";
import { reading } from "@/lib/reading";

const POLL_INTERVAL_MS = 2000;

const FIX_META: Record<GnssFix, { key: string; tone: RadioDiagTone }> = {
  none: { key: "none", tone: "error" },
  "2d": { key: "fix2d", tone: "warning" },
  "3d": { key: "fix3d", tone: "success" },
  dgps: { key: "dgps", tone: "success" },
  rtk_float: { key: "rtkFloat", tone: "muted" },
  rtk_fixed: { key: "rtkFixed", tone: "success" },
};

function positionText(lat: number | null, lon: number | null): string | null {
  return lat === null || lon === null ? null : `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}

function formatBytes(n: number): string {
  if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${n} B`;
}

export interface GnssLaneViewProps {
  gnss: GnssStatus;
  writeLock: string | null;
  applying: boolean;
  onApplyBase: (body: GnssBaseBody) => void;
}

/** The fitted-lane body, separated from the transport for tests. */
export function GnssLaneView({ gnss, writeLock, applying, onApplyBase }: GnssLaneViewProps) {
  const t = useTranslations("groundStationLanes.gnss");
  const base = gnss.base;
  const heading = gnss.heading;
  const rtcm = base?.rtcm_out ?? null;
  return (
    <div className="flex flex-col gap-3">
      <Card title={t("receivers.title")} icon={Satellite}>
        {gnss.receivers.length === 0 ? (
          <p className="text-xs text-text-tertiary">{t("receivers.none")}</p>
        ) : (
          <div className="grid gap-3 @min-[700px]:grid-cols-2">
            {gnss.receivers.map((r) => {
              const fix = FIX_META[r.fix] ?? { key: "none", tone: "muted" as RadioDiagTone };
              return (
                <div key={r.id} className="rounded-md bg-bg-tertiary/50 px-2.5 py-2">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-text-primary">{r.id}</span>
                    {r.model ? <span className="text-2xs text-text-tertiary">{r.model}</span> : null}
                    <LinkChip tone={fix.tone}>{t(`fix.${fix.key}`)}</LinkChip>
                    <LinkChip tone={r.pps_locked ? "success" : "muted"}>
                      {r.pps_locked ? t("receivers.ppsLocked") : t("receivers.ppsUnlocked")}
                    </LinkChip>
                  </div>
                  <div>
                    <StatRow label={t("receivers.sats")} value={reading(r.sats)} />
                    <StatRow label={t("receivers.hdop")} value={reading(r.hdop, "", 1)} />
                    <StatRow
                      label={t("receivers.position")}
                      value={positionText(r.lat_deg, r.lon_deg)}
                    />
                    <StatRow label={t("receivers.hEll")} value={reading(r.h_ellipsoid_m, "m", 1)} />
                    <StatRow label={t("receivers.hMsl")} value={reading(r.h_msl_m, "m", 1)} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <CardPairs>
        <GnssBaseCard
          base={base}
          receiver={gnss.receivers[0] ?? null}
          writeLock={writeLock}
          applying={applying}
          onApply={onApplyBase}
        />
        <Card title={t("corrections.title")} icon={Send}>
          {rtcm && (rtcm.targets > 0 || rtcm.msgs_per_s > 0) ? (
            <div>
              <StatRow
                label={t("corrections.msgsPerS")}
                value={t("corrections.msgsPerSValue", { rate: rtcm.msgs_per_s.toFixed(1) })}
              />
              <StatRow label={t("corrections.bytes")} value={formatBytes(rtcm.bytes_total)} />
              <StatRow label={t("corrections.targets")} value={reading(rtcm.targets)} />
            </div>
          ) : (
            <p className="text-xs text-text-tertiary">{t("corrections.none")}</p>
          )}
        </Card>
      </CardPairs>

      <Card className="@container" title={t("heading.title")} icon={Compass}>
        {heading?.available ? (
          <div className="grid gap-x-6 @min-[520px]:grid-cols-3">
            <StatRow label={t("heading.deg")} value={reading(heading.deg, "°", 1)} />
            <StatRow label={t("heading.accuracy")} value={reading(heading.accuracy_deg, "°", 1)} />
            <StatRow label={t("heading.baseline")} value={reading(heading.baseline_m, "m", 2)} />
          </div>
        ) : (
          <p className="text-xs text-text-tertiary">{t("heading.notAvailable")}</p>
        )}
      </Card>
    </div>
  );
}

export interface GnssTabProps {
  /** The node this tab is rendered for. */
  nodeDeviceId: string | null;
}

export function GnssTab({ nodeDeviceId }: GnssTabProps) {
  const t = useTranslations("groundStationLanes");
  const direct = useNodeDirectAgent(nodeDeviceId);
  const agentUrl = direct?.agentUrl ?? null;
  const apiKey = direct?.apiKey ?? null;
  // In demo the client is null and the seeded slice carries a null origin.
  const target = groundStationApiFromAgent(agentUrl, apiKey)?.baseUrl ?? null;
  const owned = useGnssStore((s) => s.gnssFor === target);
  const gnss = useGnssStore((s) => s.gnss);
  const error = useGnssStore((s) => s.error);
  const applying = useGnssStore((s) => s.applying);
  const load = useGnssStore((s) => s.load);
  const applyBase = useGnssStore((s) => s.applyBase);
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const { toast } = useToast();

  useGroundStationPoll(agentUrl, apiKey, POLL_INTERVAL_MS, load);

  const onApplyBase = async (body: GnssBaseBody) => {
    const api = groundStationApiFromAgent(agentUrl, apiKey);
    if (!api) {
      if (isDemoMode()) toast(t("demoReadOnly"), "info");
      return;
    }
    try {
      const res = await applyBase(api, body);
      if (res) toast(t("gnss.base.applied"), "success");
      else toast(useGnssStore.getState().error ?? t("gnss.base.invalid"), "error");
    } catch (err) {
      if (err instanceof AgentArmedRefusal) toast(t("gnss.base.armedRefused"), "warning");
      else throw err;
    }
  };

  const shown = owned ? gnss : null;
  let body: ReactNode;
  if (direct === null) body = <LinkUpPlaceholder variant="loading" />;
  else if (!shown) {
    body = (
      <p className="text-xs text-text-tertiary">
        {owned && error ? t("gnss.error", { message: error }) : t("gnss.loading")}
      </p>
    );
  } else if (!shown.present) {
    body = <NodeEmptyState icon={Satellite} title={t("gnss.notFitted.title")} body={t("gnss.notFitted.body")} />;
  } else {
    body = (
      <GnssLaneView
        gnss={shown}
        writeLock={isHardBlocked ? hardBlockMessage : null}
        applying={applying}
        onApplyBase={(b) => void onApplyBase(b)}
      />
    );
  }

  return (
    <Page
      variant="wide"
      title={t("gnss.title")}
      help={
        <>
          <p>{t("gnss.description")}</p>
          <p className="mt-1.5">{t("gnss.hint")}</p>
        </>
      }
    >
      {body}
    </Page>
  );
}
