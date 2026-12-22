"use client";

/**
 * @module config/NotificationsSection
 * @description Settings › Notifications: the alert sound, the battery levels
 * that raise an alert, which events sound, and the pop-up notices.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingRow, SettingSelect, SettingSwitch } from "@/components/ui/setting-row";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/components/ui/toast";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { audioEngine } from "@/lib/audio-engine";
import { useSettingsStore } from "@/stores/settings-store";
import { BatteryThresholdFields } from "./BatteryThresholdFields";

type AlertKey =
  | "alertLowBattery"
  | "alertGpsLost"
  | "alertRcLost"
  | "alertArmDisarm"
  | "alertWaypoint"
  | "alertFailsafe";

const ALERT_ROWS: {
  key: AlertKey;
  labelKey: string;
  descriptionKey: string;
  testSound: string;
}[] = [
  {
    key: "alertLowBattery",
    labelKey: "lowBattery",
    descriptionKey: "lowBatteryDesc",
    testSound: "low_battery",
  },
  {
    key: "alertGpsLost",
    labelKey: "gpsLost",
    descriptionKey: "gpsLostDesc",
    testSound: "gps_lost",
  },
  {
    key: "alertRcLost",
    labelKey: "rcLost",
    descriptionKey: "rcLostDesc",
    testSound: "rc_lost",
  },
  {
    key: "alertArmDisarm",
    labelKey: "armDisarm",
    descriptionKey: "armDisarmDesc",
    testSound: "arm",
  },
  {
    key: "alertWaypoint",
    labelKey: "waypointMission",
    descriptionKey: "waypointMissionDesc",
    testSound: "waypoint_reached",
  },
  {
    key: "alertFailsafe",
    labelKey: "failsafeErrors",
    descriptionKey: "failsafeErrorsDesc",
    testSound: "failsafe",
  },
];

/** Two columns of rows inside a card that spans the page. */
const ROW_GRID = "grid gap-x-10 @min-[900px]:grid-cols-2";

function AlertSoundRow({ row, disabled }: { row: (typeof ALERT_ROWS)[number]; disabled: boolean }) {
  const t = useTranslations("notifications");
  const on = useSettingsStore((s) => s[row.key]);
  const setAlert = useSettingsStore((s) => s.setAlert);
  const preview = t("preview", { name: t(row.labelKey) });
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <SettingSwitch
          label={t(row.labelKey)}
          help={t(row.descriptionKey)}
          checked={on}
          disabled={disabled}
          onChange={(v) => setAlert(row.key, v)}
        />
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="pointer-coarse:size-12"
        icon={<Volume2 size={14} />}
        disabled={disabled}
        onClick={() => audioEngine.playForce(row.testSound)}
        title={preview}
        aria-label={preview}
      />
    </div>
  );
}

export function NotificationsSection() {
  const t = useTranslations("notifications");
  const { toast } = useToast();
  const audioEnabled = useSettingsStore((s) => s.audioEnabled);
  const audioVolume = useSettingsStore((s) => s.audioVolume);
  const setAudioEnabled = useSettingsStore((s) => s.setAudioEnabled);
  const setAudioVolume = useSettingsStore((s) => s.setAudioVolume);
  const alertPopupDuration = useSettingsStore((s) => s.alertPopupDuration);
  const setAlertPopupDuration = useSettingsStore((s) => s.setAlertPopupDuration);
  const changelogNotificationsEnabled = useSettingsStore((s) => s.changelogNotificationsEnabled);
  const setChangelogNotificationsEnabled = useSettingsStore((s) => s.setChangelogNotificationsEnabled);
  const clearSeenChangelog = useSettingsStore((s) => s.clearSeenChangelog);
  const percent = Math.round(audioVolume * 100);

  return (
    <CardPairs>
      <Card title={t("soundTitle")}>
        <SettingSwitch
          label={t("enableAudio")}
          help={t("soundDescription")}
          checked={audioEnabled}
          onChange={(on) => {
            setAudioEnabled(on);
            audioEngine.setEnabled(on);
          }}
        />
        <SettingRow label={t("volumeLabel")}>
          <Slider
            label={t("volume", { percent })}
            value={percent}
            min={0}
            max={100}
            disabled={!audioEnabled}
            valueText={`${percent}%`}
            onChange={(next) => {
              setAudioVolume(next / 100);
              audioEngine.setVolume(next / 100);
            }}
          />
          <span className="flex w-12 shrink-0 items-center justify-end font-mono text-xs tabular-nums text-text-secondary">{percent}%</span>
        </SettingRow>
      </Card>

      <Card title={t("thresholdsTitle")}>
        <BatteryThresholdFields />
      </Card>

      <Card title={t("alertSoundsTitle")} className="@min-[900px]:col-span-2">
        <div className={ROW_GRID}>
          {ALERT_ROWS.map((row) => <AlertSoundRow key={row.key} row={row} disabled={!audioEnabled} />)}
        </div>
      </Card>

      <Card title={t("popupsTitle")} className="@min-[900px]:col-span-2">
        <div className={ROW_GRID}>
          <SettingSelect
            label={t("alertDuration")}
            value={alertPopupDuration}
            onChange={setAlertPopupDuration}
            options={[
              { value: "3", label: t("seconds", { count: 3 }) },
              { value: "5", label: t("seconds", { count: 5 }) },
              { value: "10", label: t("seconds", { count: 10 }) },
              { value: "never", label: t("neverDismiss") },
            ]}
          />
          <SettingSwitch
            label={t("showChangelog")}
            help={t("changelogDescription")}
            checked={changelogNotificationsEnabled}
            onChange={setChangelogNotificationsEnabled}
          />
          <SettingRow label={t("seenLabel")}>
            <Button
              variant="secondary"
              size="sm"
              className="pointer-coarse:min-h-12"
              onClick={() => {
                clearSeenChangelog();
                toast(t("resetSeenDone"), "success");
              }}
            >
              {t("resetSeen")}
            </Button>
          </SettingRow>
        </div>
      </Card>
    </CardPairs>
  );
}
