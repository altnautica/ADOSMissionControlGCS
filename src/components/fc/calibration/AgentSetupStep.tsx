"use client";

/**
 * @module fc/calibration/AgentSetupStep
 * @description A calibration or tuning panel for a drone whose agent runs the
 * setup engine. Its run button starts that one engine step
 * (`POST /api/v1/fc-setup/{wizard}/steps/{step}/run`) instead of sending
 * MAVLink, and the step then renders from the setup stream like it does in the
 * aircraft setup wizard. With no agent setup engine (a direct-serial FC, an
 * agent without the engine, a step this FC's wizard does not have, or a
 * vehicle the engine refuses to set up) it renders `children`, the panel's
 * own MAVLink path, unchanged.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Cpu, Play } from "lucide-react";

import { StepCard } from "@/components/aircraft-setup/StepCard";
import { Button } from "@/components/ui/button";
import { specString } from "@/lib/cockpit/spec-strings";
import { findStep, type FcSetupController } from "@/lib/fc-setup/use-fc-setup";
import type { StepState } from "@/lib/fc-setup/types";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { CalibrationStep, type StepTone } from "./CalibrationStep";

const STATE_TONE: Partial<Record<StepState, StepTone>> = { running: "info", waiting_user: "warning", done: "success", failed: "error" };

export function AgentSetupStep({
  setup,
  wizard,
  step,
  title,
  children,
}: {
  /** The drone's agent setup controller; null keeps the MAVLink panel. */
  setup: FcSetupController | null;
  wizard: "ground" | "air";
  step: string;
  /** In a list of calibrations: its row, which opens and closes the card. */
  title?: string;
  children: ReactNode;
}) {
  // Ground steps (calibrations) are refused by the engine while armed; the
  // button says so up front, like the MAVLink panels it replaces.
  const t = useTranslations("calibration");
  const { isHardBlocked } = useArmedLock();
  const current = setup ? findStep(setup.status, wizard, step) : null;
  const refused = setup?.status?.wizards.find((w) => w.id === wizard)?.blockers.includes("setup.blocker.unsupported_firmware");
  if (!setup || !current || refused) return <>{children}</>;

  // Running or waiting on the operator: the engine drives the step and its own actions show.
  const active = current.state === "running" || current.state === "waiting_user";
  const runKey = `${wizard}/${step}/run`;
  const armedLocked = wizard === "ground" && isHardBlocked;
  const runLabel = specString(current.state === "pending" ? "setup.action.start" : "setup.action.run_again");

  const card = (
    <div data-testid={`agent-setup-${wizard}-${step}`} data-agent-routed="true">
      <StepCard
        step={current}
        busy={setup.busy !== null}
        error={setup.requestError}
        onAction={(s, id, args) => void setup.action(s, id, args)}
        compact
        bare={title !== undefined}
        footer={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {!active && (
              <Button
                variant="primary"
                icon={<Play size={12} />}
                loading={setup.busy === runKey}
                disabled={setup.busy !== null || armedLocked}
                title={armedLocked ? specString("setup.err.armed") : undefined}
                onClick={() => void setup.runStep(wizard, step)}
                data-testid={`agent-setup-run-${step}`}
              >
                {runLabel}
              </Button>
            )}
            {!active && armedLocked && (
              <p className="text-xs text-status-warning" data-testid={`agent-setup-armed-${step}`}>
                {specString("setup.err.armed")}
              </p>
            )}
            <span className="ml-auto flex items-center gap-1.5 text-2xs text-text-tertiary">
              <Cpu size={12} aria-hidden />
              {specString("setup.wizard.entry.settings")}
            </span>
          </div>
        }
      />
    </div>
  );
  if (!title) return card;
  return (
    <CalibrationStep title={title} status={t(`agentState.${current.state}`)} tone={STATE_TONE[current.state] ?? "neutral"} busy={active}>
      {card}
    </CalibrationStep>
  );
}
