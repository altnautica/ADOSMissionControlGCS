import { ConfigPage } from "@/components/config/ConfigPage";
import { ResetPageButton } from "@/components/config/ResetPageButton";
import { ThemeSection } from "@/components/config/ThemeSection";

export default function ThemePage() {
  return (
    <ConfigPage titleKey="theme" actions={<ResetPageButton page="theme" />}>
      <ThemeSection />
    </ConfigPage>
  );
}
