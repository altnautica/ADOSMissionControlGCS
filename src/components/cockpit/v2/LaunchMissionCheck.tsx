"use client";

/**
 * @module cockpit/v2/LaunchMissionCheck
 * @description What the Launch sheet says about the mission it would start:
 * none is loaded, it is a resume upload, the drone holds another plan than
 * the one uploaded from here (with a way to send this one), or nothing could
 * be compared.
 * @license GPL-3.0-only
 */

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { specString } from "@/lib/cockpit/spec-strings";
import type { PlanIdentity } from "@/lib/mission/plan-identity";
import { usePlannerStore } from "@/stores/planner-store";

interface LaunchMissionCheckProps {
  loaded: boolean;
  identity: PlanIdentity;
  /** The waypoint the drone's resume mission continues from, or null when it holds none sent from here. */
  resumedFrom: number | null;
}

export function LaunchMissionCheck({ loaded, identity, resumedFrom }: LaunchMissionCheckProps) {
  const t = useTranslations("flightScreen.launchMission");
  if (!loaded) {
    return (
      <p data-testid="launch-mission-none" className="mt-2 text-[11px] text-status-error">
        {specString("flow.launch.mission_needs_loaded")}
      </p>
    );
  }
  if (identity === "match") return null;
  if (resumedFrom !== null) {
    return (
      <p data-testid="launch-mission-resumed" className="mt-2 text-[11px] text-status-warning">
        {t("resumed", { n: resumedFrom })}
      </p>
    );
  }
  if (identity === "differs") return <PlanDiffers />;
  return (
    <p data-testid="launch-mission-unchecked" className="mt-2 text-[11px] text-status-warning">
      {t("unchecked")}
    </p>
  );
}

function PlanDiffers() {
  const t = useTranslations("flightScreen.launchMission");
  const router = useRouter();
  return (
    <div data-testid="launch-mission-differs" className="mt-2 flex items-center gap-2 text-[11px] text-status-error">
      <span className="flex-1">{t("differs")}</span>
      <button
        type="button"
        onClick={() => {
          usePlannerStore.getState().openSendDialog();
          router.push("/plan");
        }}
        className="min-h-[40px] shrink-0 rounded bg-white/5 px-3 text-xs font-semibold text-text-primary hover:bg-white/10"
      >
        {t("sendPlan")}
      </button>
    </div>
  );
}
