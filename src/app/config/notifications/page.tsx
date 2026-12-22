import { ConfigPage } from "@/components/config/ConfigPage";
import { NotificationsSection } from "@/components/config/NotificationsSection";

export default function NotificationsPage() {
  return (
    <ConfigPage titleKey="notifications">
      <NotificationsSection />
    </ConfigPage>
  );
}
