import type { ReactNode } from "react";
import { LocaleGroup } from "@/components/layout/LocaleGroup";

export default function FlightLogsLayout({ children }: { children: ReactNode }) {
  return <LocaleGroup groups={["logs"]}>{children}</LocaleGroup>;
}
