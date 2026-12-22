"use client";

/**
 * @module config/ControlsSettingsCards
 * @description The smaller rows of Settings › Controls: the rumble / lightbar
 * test, the cockpit prefs and "Replay controller tour" (the tour itself is a
 * card on the flight screen).
 *
 * @license GPL-3.0-only
 */

import { useState } from "react";

import { useHasMounted } from "@/hooks/use-has-mounted";
import ds4Spec from "@/lib/cockpit-spec/ds4.json";
import { specString } from "@/lib/cockpit/spec-strings";
import { canRumble, lightbarColour, lightbarSupported, requestLightbarDevice, rumble, setLightbar } from "@/lib/input/ds4-feedback";
import { useControlsStore } from "@/stores/controls-store";
import { useCockpitPrefsStore } from "@/stores/cockpit-prefs-store";
import { useSettingsStore } from "@/stores/settings-store";
import { clashedUnboundSkills } from "@/stores/settings/keybindings-slice";
import { useSkillRegistry } from "@/lib/skills";
import { skillDisplayLabel } from "@/lib/skills/skill-label";
import { useTranslations } from "next-intl";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import { SettingRow, SettingSwitch } from "@/components/ui/setting-row";
import { useToast } from "@/components/ui/toast";

/** Full touch target where the pointer is a finger. */
export const TOUCH = "pointer-coarse:min-h-12";

const LIGHTBAR_STATES = Object.keys(ds4Spec.lightbar.states) as (keyof typeof ds4Spec.lightbar.states)[];

export function TestRow() {
  const tk = useTranslations("configUi.controlsSettingsCards");
  const [lightbar, setLightbarMsg] = useState<string | null>(null);
  // Platform support is read after mount: the server render has no
  // navigator, and reading it during render left the button disabled after
  // hydration on a platform that supports it.
  const mounted = useHasMounted();
  const supported = mounted && lightbarSupported();
  const rumbleOk = mounted && canRumble();
  const cycle = async () => {
    if (!(await requestLightbarDevice())) {
      setLightbarMsg(tk("noControllerGranted"));
      return;
    }
    for (const s of LIGHTBAR_STATES) {
      await setLightbar(lightbarColour(s, 0));
      await new Promise((r) => setTimeout(r, 600));
    }
    setLightbarMsg(null);
  };
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-2 py-1" data-testid="controls-test-row">
      <span className="mr-auto min-w-0 text-ui text-text-secondary">
        {specString("controls.test.sticks.hint", { sticks: specString("controls.test.sticks") })}
      </span>
      {lightbar && <span className="text-xs text-status-warning">{lightbar}</span>}
      <Button
        variant="secondary"
        size="sm"
        className={TOUCH}
        onClick={() => {
          rumble("mode_change");
          setTimeout(() => rumble("warning"), 500);
          setTimeout(() => rumble("critical"), 1200);
        }}
        disabled={!rumbleOk}
      >
        {specString("controls.test.rumble")}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        className={TOUCH}
        onClick={() => void cycle()}
        disabled={!supported}
        title={supported ? undefined : specString("controls.test.lightbar_unavailable")}
      >
        {specString("controls.test.lightbar")}
      </Button>
    </div>
  );
}

/** On-screen sticks (Controls) and voice prompts (Sound). */
export function PrefsRow() {
  const prefs = useCockpitPrefsStore(
    useShallow((s) => ({
      onScreenSticks: s.onScreenSticks,
      setOnScreenSticks: s.setOnScreenSticks,
      voicePrompts: s.voicePrompts,
      setVoicePrompts: s.setVoicePrompts,
    })),
  );
  return (
    <div data-testid="cockpit-prefs">
      <SettingSwitch label={specString("flow.on_screen_sticks")} checked={prefs.onScreenSticks} onChange={prefs.setOnScreenSticks} />
      <SettingSwitch label={specString("voice.setting")} checked={prefs.voicePrompts} onChange={prefs.setVoicePrompts} />
    </div>
  );
}

/** Settings › Controls › Replay controller tour: the flight screen shows the
 *  tour card again on the next ground visit. */
export function ReplayTourRow() {
  const replay = useControlsStore((s) => s.replayTour);
  const tq = useTranslations("configUi.controlsSettings");
  const { toast } = useToast();
  return (
    <div data-testid="controls-tour-replay-row">
      <SettingRow label={specString("controls.tour.title")}>
        <Button
          variant="secondary"
          size="sm"
          className={TOUCH}
          onClick={() => {
            replay();
            toast(tq("tourReplayDone"), "success");
          }}
          data-testid="controls-tour-replay"
        >
          {specString("controls.tour.replay")}
        </Button>
      </SettingRow>
    </div>
  );
}

/** Extension skills whose suggested key or button clashed with another
 * binding: they sit in the active loadout unbound until the operator binds
 * them. */
export function ClashedSkills() {
  const t = useTranslations();
  const loadout = useSettingsStore((s) => s.loadouts[s.activeLoadoutId]);
  const skills = useSkillRegistry((s) => s.skills);
  const ids = clashedUnboundSkills(loadout);
  if (ids.length === 0) return null;
  const labels = ids.map((id) => {
    const skill = skills.get(id);
    return skill ? skillDisplayLabel(skill, t) : id;
  });
  return (
    <section data-testid="controls-unbound-skills" className="rounded-md bg-status-warning/10 p-3 text-xs text-status-warning">
      {t("extensions.bindings.unbound", { skills: labels.join(", ") })}
    </section>
  );
}
