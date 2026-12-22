/**
 * @module fc/pages/inav-rate-dynamics
 * @description How iNav bends the stick feel between centre and full deflection.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";
import { INavControlProfile } from "@/components/fc/workbench/ProfilePicker";
const StickFeelVisual = dynamic(() => import("@/components/fc/visuals/CurveVisual").then((m) => m.StickFeelVisual), { ssr: false });

const share = (param: string, label: string): FcFieldSpec => ({ param, label, kind: "slider", step: 1, unit: "%" });

export const inavRateDynamicsPage: FcPageSpec = {
  id: "inav-rate-dynamics",
  title: "rateDynamics",
  help: "rateDynamicsHelp",
  visual: StickFeelVisual,
  actions: INavControlProfile,
  search: ["stick feel", "sensitivity", "rates"],
  groups: [
    { id: "center", title: "stickCentre", fields: [share("rate_dynamics_center_sensitivity", "sensitivity"), share("rate_dynamics_center_correction", "correction"), share("rate_dynamics_center_weight", "smoothing")] },
    { id: "end", title: "stickEnd", fields: [share("rate_dynamics_end_sensitivity", "sensitivity"), share("rate_dynamics_end_correction", "correction"), share("rate_dynamics_end_weight", "smoothing")] },
  ],
};
