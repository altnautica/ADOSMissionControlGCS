import { AboutSection } from "@/components/config/AboutSection";
import { ConfigPage } from "@/components/config/ConfigPage";
import { GuidesCard, LocationCard, RegionalCard, StartupCard } from "@/components/config/GeneralSection";
import { PluginSettingsSection } from "@/components/config/PluginSettingsSection";
import { CardPairs } from "@/components/command/nodes/CardPairs";

export default function ConfigurationPage() {
  return (
    <ConfigPage titleKey="general">
      <CardPairs>
        <RegionalCard />
        <StartupCard />
        <LocationCard />
        <GuidesCard />
        <AboutSection />
      </CardPairs>
      {/* Fleet settings.section slot: a GCS-level plugin's settings iframe
          renders here. Empty until a plugin contributes. */}
      <PluginSettingsSection />
    </ConfigPage>
  );
}
