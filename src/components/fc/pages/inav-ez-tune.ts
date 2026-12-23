/**
 * @module fc/pages/inav-ez-tune
 * @description iNav's one-page tune: a few percentages that set the gains, rates and
 * filters behind them.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavControlProfile } from "@/components/fc/workbench/ProfilePicker";
const ResponseVisual = dynamic(() => import("@/components/fc/visuals/ResponseVisual").then((m) => m.ResponseVisual), { ssr: false });

const share = (name: string, label: string): FcFieldSpec => ({ param: `ez_${name}`, label, kind: "slider", step: 1, unit: "%" });

export const inavEzTunePage: FcPageSpec = {
  id: "inav-ez-tune",
  title: "ezTune",
  help: "ezTuneHelp",
  visual: ResponseVisual,
  actions: INavControlProfile,
  // iNav works the gains out as soon as it is on, and keeps them when it goes off again.
  confirm: (v, changed) => (changed.has("ez_enabled") && v.get("ez_enabled") === 1 ? { key: "ezTuneReplaces" } : null),
  search: ["simple tuning", "pid", "presets"],
  groups: [
    { id: "on", title: "ezTune", fields: [{ param: "ez_enabled", label: "ezEnabled" }, { param: "ez_filter_hz", label: "filterCutoff", kind: "slider", step: 1, unit: "Hz" }] },
    { id: "gains", title: "ezGains", fields: [share("response", "response"), share("damping", "damping"), share("stability", "stability"), share("aggressiveness", "aggressiveness"), share("axis_ratio", "axisRatio")] },
    { id: "sticks", title: "sticks", fields: [share("rate", "turnRate"), share("expo", "expoShare"), share("snappiness", "snappiness")] },
  ],
};
