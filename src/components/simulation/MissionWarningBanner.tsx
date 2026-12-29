"use client";

/**
 * @module MissionWarningBanner
 * @description Mission-validation notice of the 3D simulation viewer. Names the
 * count and the first issue ("+n more" for the rest), with an "Edit Plan" jump
 * and a dismiss control. Self-contained: it computes validation from the shared
 * mission waypoints (identical options to the Plan panel). The bottom dock
 * places it, so it never covers the map options or the readout.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { AlertTriangle, X } from "lucide-react";
import type { Waypoint } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { FloatingPanel } from "@/components/ui/floating-panel";
import { useValidationOptions } from "@/hooks/use-validation-options";
import { validateMission } from "@/lib/validation/mission-validator";

export function MissionWarningBanner({ waypoints }: { waypoints: Waypoint[] }) {
  const tSim = useTranslations("simulate");
  const tIssue = useTranslations("planner.issue");
  const router = useRouter();
  const validationOptions = useValidationOptions();
  // Track which waypoints array the banner was dismissed for. When the mission
  // changes (new array reference), `dismissed` derives back to false — the
  // banner reappears with no reset effect.
  const [dismissedFor, setDismissedFor] = useState<Waypoint[] | null>(null);

  // Shared options builder — matches the Plan panel exactly.
  const validation = useMemo(
    () => (waypoints.length === 0 ? null : validateMission(waypoints, validationOptions)),
    [waypoints, validationOptions],
  );

  if (!validation || dismissedFor === waypoints) return null;
  const hasErrors = validation.errors.length > 0;
  const issues = hasErrors ? validation.errors : validation.warnings;
  if (issues.length === 0) return null;
  const summary = tSim(hasErrors ? "missionHasErrors" : "missionHasWarnings", { count: issues.length });
  const first = tIssue(issues[0].text.key, issues[0].text.params);
  const detail = issues.length > 1 ? `${first} ${tSim("moreIssues", { count: issues.length - 1 })}` : first;

  return (
    <FloatingPanel docked padded={false} className="flex max-w-xl min-w-0 items-center gap-2 py-1 pr-1 pl-3">
      <AlertTriangle
        size={14}
        aria-hidden
        className={hasErrors ? "shrink-0 text-status-error" : "shrink-0 text-status-warning"}
      />
      <div role="status" className="min-w-0 flex-1 text-xs" title={detail}>
        <p className="font-medium text-text-primary">{summary}</p>
        <p className="line-clamp-2 text-text-secondary">{detail}</p>
      </div>
      <Button variant="ghost" size="sm" className="shrink-0" onClick={() => router.push("/plan")}>
        {tSim("editPlan")}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        icon={<X size={14} />}
        aria-label={tSim("dismissWarning")}
        title={tSim("dismissWarning")}
        onClick={() => setDismissedFor(waypoints)}
      />
    </FloatingPanel>
  );
}
