import type { ReactNode } from "react";
import { LocaleGroup } from "@/components/layout/LocaleGroup";

export default function ConfigPluginsLayout({ children }: { children: ReactNode }) {
  return <LocaleGroup groups={["agent"]}>{children}</LocaleGroup>;
}
