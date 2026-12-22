import { ConfigPage } from "@/components/config/ConfigPage";
import { ThemeSection } from "@/components/config/ThemeSection";

export default function ThemePage() {
  return (
    <ConfigPage titleKey="theme">
      <ThemeSection />
    </ConfigPage>
  );
}
