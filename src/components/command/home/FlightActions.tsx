"use client";

/**
 * @module home/FlightActions
 * @description The flight commands of the node, from the same skill registry
 * the cockpit uses: every press runs through the one pipeline that gates on
 * the link, the arm state and the operator's confirmation. A command that
 * cannot run now stays visible, disabled, with its reason.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useDroneStore } from "@/stores/drone-store";
import { useClockTick } from "@/lib/agent/freshness";
import { specOrAppText } from "@/lib/cockpit/spec-strings";
import { activate, activateBound, buildSkillContext, useSkillRegistry, type Skill } from "@/lib/skills";
import { resolveSkillIcon } from "@/lib/skills/skill-icon";
import { skillDisplayLabel, skillEffectText } from "@/lib/skills/skill-label";
import { cn } from "@/lib/utils";
import type { UnifiedFlightMode } from "@/lib/protocol/types";

/** A command that is running now, and that the next press ends. */
const ACTIVE = "border-accent-primary bg-accent-primary/15 text-accent-primary hover:border-accent-primary";

/** Mode presets have the picker below; everything else gets a button. */
const isAction = (s: Skill) =>
  (s.category === "flight" || s.category === "safety") && !s.id.startsWith("mode.");

export function FlightActions({ droneId }: { droneId: string }) {
  const t = useTranslations("nodeHome.actions");
  const tRoot = useTranslations();
  // Both change identity when a skill or its live state does.
  const skills = useSkillRegistry((s) => s.skills);
  const states = useSkillRegistry((s) => s.states);
  const resolve = useSkillRegistry((s) => s.resolveForDrone);
  const mode = useDroneStore((s) => s.flightMode);
  const [picked, setPicked] = useState<UnifiedFlightMode | null>(null);
  useClockTick();

  const actions = useMemo(
    () => resolve(droneId).filter(isAction),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the registry's own change signals
    [resolve, droneId, skills, states],
  );
  const { availableModes } = buildSkillContext(droneId);
  const target = picked ?? (availableModes.includes(mode) ? mode : null);

  return (
    <div className="flex flex-col gap-4">
      <div className="@container">
        <div className="grid grid-cols-2 gap-2 @min-[420px]:grid-cols-3">
          {actions.map((skill) => {
            const Icon = resolveSkillIcon(skill.icon);
            const state = states.get(droneId)?.get(skill.id);
            const running = skill.toggle && state?.kind === "active";
            const label = skillDisplayLabel(skill, tRoot);
            const reason = state?.kind === "disabled" ? state.reason : undefined;
            return (
              <Button
                key={skill.id}
                size="lg"
                variant={skill.id === "kill" ? "danger" : "secondary"}
                className={cn("h-auto min-h-10 justify-start py-1.5 text-left", running && ACTIVE)}
                aria-pressed={skill.toggle ? running === true : undefined}
                icon={<Icon size={16} aria-hidden />}
                aria-disabled={state?.kind === "disabled" || undefined}
                disabled={state?.kind === "disabled"}
                title={(reason ? specOrAppText(tRoot, reason) : skillEffectText(skill, tRoot)) || undefined}
                onClick={() => void activateBound(skill.id, buildSkillContext(droneId))}
              >
                <span className="min-w-0 leading-tight break-words">{running ? t("stop", { action: label }) : label}</span>
              </Button>
            );
          })}
        </div>
      </div>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Select
            label={t("mode")}
            searchable
            value={target ?? ""}
            placeholder={t("modeUnknown")}
            disabled={availableModes.length === 0}
            options={availableModes.map((m) => ({ value: m, label: m }))}
            onChange={(m) => setPicked(availableModes.find((a) => a === m) ?? null)}
          />
        </div>
        <Button
          disabled={!target || target === mode}
          onClick={() => {
            if (!target) return;
            void activate("set-mode", buildSkillContext(droneId), { targetMode: target });
            setPicked(null);
          }}
        >
          {t("setMode")}
        </Button>
      </div>
    </div>
  );
}
