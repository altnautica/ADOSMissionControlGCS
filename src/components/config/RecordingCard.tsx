"use client";

/**
 * @module config/RecordingCard
 * @description When telemetry is recorded without being asked: at arming, and
 * as soon as a drone connects.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { SettingSwitch } from "@/components/ui/setting-row";
import { useSettingsStore } from "@/stores/settings-store";

export function RecordingCard() {
  const t = useTranslations("data.recording");
  const onArm = useSettingsStore((s) => s.autoRecordOnArm);
  const setOnArm = useSettingsStore((s) => s.setAutoRecordOnArm);
  const onConnect = useSettingsStore((s) => s.autoRecordOnConnect);
  const setOnConnect = useSettingsStore((s) => s.setAutoRecordOnConnect);
  return (
    <Card title={t("title")}>
      <SettingSwitch label={t("onArm")} help={t("onArmHelp")} checked={onArm} onChange={setOnArm} />
      <SettingSwitch label={t("onConnect")} help={t("onConnectHelp")} checked={onConnect} onChange={setOnConnect} />
    </Card>
  );
}
