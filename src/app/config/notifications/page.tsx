"use client";

import { useState } from "react";
import { ConfigPage } from "@/components/config/ConfigPage";
import { NotificationsSection } from "@/components/config/NotificationsSection";
import { ResetPageButton } from "@/components/config/ResetPageButton";

export default function NotificationsPage() {
  // A half-typed battery level goes with the reset.
  const [resets, setResets] = useState(0);
  return (
    <ConfigPage
      titleKey="notifications"
      actions={<ResetPageButton page="notifications" onReset={() => setResets((n) => n + 1)} />}
    >
      <NotificationsSection key={resets} />
    </ConfigPage>
  );
}
