"use client";

/**
 * @module config/GeneralSection
 * @description Settings › General: region, units and language, what happens at
 * start-up, the operator's own position on the map, and the guides that can be
 * shown again.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingRow, SettingSelect, SettingSwitch } from "@/components/ui/setting-row";
import { StatRow } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { locales, localeNames } from "@/i18n";
import { JURISDICTIONS, type Jurisdiction } from "@/lib/jurisdiction";
import { specString } from "@/lib/cockpit/spec-strings";
import { useCockpitTipsStore } from "@/stores/cockpit-tips-store";
import { useGcsLocationStore } from "@/stores/gcs-location-store";
import { useSettingsStore } from "@/stores/settings-store";

const REPOSITORY_URL = "https://github.com/altnautica/ADOSMissionControlGCS";

const JURISDICTION_OPTIONS = (Object.keys(JURISDICTIONS) as Jurisdiction[]).map((key) => ({
  value: key,
  label: `${JURISDICTIONS[key].flag}  ${JURISDICTIONS[key].name}`,
}));
const LANGUAGE_OPTIONS = locales.map((code) => ({
  value: code,
  label: `${localeNames[code].flag}  ${localeNames[code].native}`,
  description: localeNames[code].english,
}));

export function RegionalCard() {
  const t = useTranslations("general");
  const ts = useTranslations("settings");
  const jurisdiction = useSettingsStore((s) => s.jurisdiction);
  const units = useSettingsStore((s) => s.units);
  const locale = useSettingsStore((s) => s.locale);
  const setJurisdiction = useSettingsStore((s) => s.setJurisdiction);
  const setUnits = useSettingsStore((s) => s.setUnits);
  const setLocale = useSettingsStore((s) => s.setLocale);

  return (
    <Card title={t("regionalTitle")}>
      <SettingSelect
        label={t("jurisdiction")}
        help={t.rich("jurisdictionHelp", {
          link: (text) => <Link href="/config/operator" className="text-accent-primary hover:underline">{text}</Link>,
        })}
        value={jurisdiction ?? ""}
        onChange={(value) => {
          const next = value as Jurisdiction;
          // Units the operator picked against the region's default stay.
          const followed = units === (jurisdiction ? JURISDICTIONS[jurisdiction].defaultUnits : "metric");
          setJurisdiction(next);
          if (followed) setUnits(JURISDICTIONS[next].defaultUnits);
        }}
        placeholder={t("notSet")}
        options={JURISDICTION_OPTIONS}
      />
      <SettingSelect
        label={t("units")}
        help={t("unitsScope")}
        value={units}
        onChange={(v) => setUnits(v as "metric" | "imperial")}
        options={[
          { value: "metric", label: t("metric") },
          { value: "imperial", label: t("imperial") },
        ]}
      />
      <SettingSelect
        label={ts("language")}
        help={
          <a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer" className="text-accent-primary hover:underline">
            {ts("languageNote")}
          </a>
        }
        value={locale}
        onChange={setLocale}
        options={LANGUAGE_OPTIONS}
        searchable
      />
    </Card>
  );
}

export function StartupCard() {
  const t = useTranslations("general");
  const demoMode = useSettingsStore((s) => s.demoMode);
  const autoReconnect = useSettingsStore((s) => s.autoReconnect);
  const autoConnectOnLoad = useSettingsStore((s) => s.autoConnectOnLoad);
  const setDemoMode = useSettingsStore((s) => s.setDemoMode);
  const setAutoReconnect = useSettingsStore((s) => s.setAutoReconnect);
  const setAutoConnectOnLoad = useSettingsStore((s) => s.setAutoConnectOnLoad);
  return (
    <Card title={t("connectionTitle")}>
      <SettingSwitch label={t("autoConnect")} checked={autoConnectOnLoad} onChange={setAutoConnectOnLoad} />
      <SettingSwitch label={t("autoReconnect")} checked={autoReconnect} onChange={setAutoReconnect} />
      <SettingSwitch label={t("demoMode")} help={t("demoDescription")} checked={demoMode} onChange={setDemoMode} />
    </Card>
  );
}

const PERMISSION_KEY = {
  granted: "permGranted",
  denied: "permDenied",
  unavailable: "permUnavailable",
  prompt: "permNotRequested",
} as const;

export function LocationCard() {
  const t = useTranslations("general");
  const locationEnabled = useSettingsStore((s) => s.locationEnabled);
  const setLocationEnabled = useSettingsStore((s) => s.setLocationEnabled);
  const permission = useGcsLocationStore((s) => s.permission);
  const position = useGcsLocationStore((s) => s.position);
  const isSupported = useGcsLocationStore((s) => s.isSupported);
  const requestPermission = useGcsLocationStore((s) => s.requestPermission);
  const startWatching = useGcsLocationStore((s) => s.startWatching);
  const stopWatching = useGcsLocationStore((s) => s.stopWatching);
  const [requesting, setRequesting] = useState(false);
  // Asked, and the browser gave neither a position nor a refusal.
  const [noFix, setNoFix] = useState(false);

  const ask = async () => {
    setRequesting(true);
    setNoFix(false);
    const answer = await requestPermission();
    setRequesting(false);
    setNoFix(answer === "prompt");
    return answer;
  };
  const show = async (enabled: boolean) => {
    if (!enabled) stopWatching();
    else if (permission === "granted" || (await ask()) === "granted") startWatching();
    else return;
    setLocationEnabled(enabled);
  };

  return (
    <Card title={t("locationTitle")} help={t("locationDescription")}>
      <SettingSwitch
        label={t("showPosition")}
        checked={locationEnabled}
        disabled={!isSupported || requesting}
        error={!isSupported ? t("geoUnavailable") : noFix ? t("noPositionYet") : null}
        onChange={(on) => void show(on)}
      />
      <SettingRow label={t("permissionLabel")}>
        {isSupported && permission !== "granted" && permission !== "unavailable" ? (
          <Button variant="secondary" size="sm" loading={requesting} onClick={() => void ask()}>
            {requesting ? t("requesting") : t("requestPermission")}
          </Button>
        ) : (
          <span className="text-xs text-text-primary">{t(PERMISSION_KEY[permission])}</span>
        )}
      </SettingRow>
      {permission === "denied" && <p className="text-2xs text-status-warning">{t("permDenied")}</p>}
      {permission === "granted" && position && (
        <StatRow
          label={t("positionLabel")}
          value={`${position.lat.toFixed(6)}, ${position.lon.toFixed(6)}`}
          hint={t("positionAccuracy", { metres: Math.round(position.accuracy) })}
        />
      )}
    </Card>
  );
}

export function GuidesCard() {
  const t = useTranslations("general");
  const { toast } = useToast();
  const setOnboarded = useSettingsStore((s) => s.setOnboarded);
  const resetTips = useCockpitTipsStore((s) => s.reset);
  return (
    <Card title={t("guidesTitle")}>
      <SettingRow label={t("setupWizard")} help={t("setupWizardDesc")}>
        <Button variant="secondary" size="sm" icon={<RotateCcw size={12} />} onClick={() => setOnboarded(false)}>
          {t("rerun")}
        </Button>
      </SettingRow>
      {/* Flight-screen tips show again from the first one. */}
      <SettingRow label={t("tips")}>
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCcw size={12} />}
          onClick={() => {
            resetTips();
            toast(t("tipsResetDone"), "success");
          }}
          data-testid="reset-tips"
        >
          {specString("tips.reset")}
        </Button>
      </SettingRow>
    </Card>
  );
}
