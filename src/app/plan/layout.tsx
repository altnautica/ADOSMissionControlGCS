import type { ReactNode } from "react";
import { LocaleGroup } from "@/components/layout/LocaleGroup";

export default function PlanLayout({ children }: { children: ReactNode }) {
  return <LocaleGroup groups={["planner"]}>{children}</LocaleGroup>;
}
