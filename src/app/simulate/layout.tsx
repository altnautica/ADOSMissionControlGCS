import type { ReactNode } from "react";
import { LocaleGroup } from "@/components/layout/LocaleGroup";

export default function SimulateLayout({ children }: { children: ReactNode }) {
  return <LocaleGroup groups={["planner"]}>{children}</LocaleGroup>;
}
