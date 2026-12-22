import type { ReactNode } from "react";
import { LocaleGroup } from "@/components/layout/LocaleGroup";

export default function ConfigInputLayout({ children }: { children: ReactNode }) {
  return <LocaleGroup groups={["agent"]}>{children}</LocaleGroup>;
}
