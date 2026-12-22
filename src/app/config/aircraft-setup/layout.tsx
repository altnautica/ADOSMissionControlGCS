import type { ReactNode } from "react";
import { LocaleGroup } from "@/components/layout/LocaleGroup";

export default function ConfigAircraftSetupLayout({ children }: { children: ReactNode }) {
  return <LocaleGroup groups={["fc"]}>{children}</LocaleGroup>;
}
