import type { ReactNode } from "react";
import { LocaleGroup } from "@/components/layout/LocaleGroup";

export default function PairLayout({ children }: { children: ReactNode }) {
  return <LocaleGroup groups={["agent"]}>{children}</LocaleGroup>;
}
