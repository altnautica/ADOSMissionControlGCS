/**
 * @module AboutSection
 * @description The desktop app's About block on the Settings page: a "Check
 * for updates" row that asks the main process to query the release channel
 * now, instead of only at startup. What the check finds also reaches the
 * update banner, which owns download and install. Every build shows the app
 * version and a link to the third-party licences; the update row is
 * desktop-only.
 * @license GPL-3.0-only
 */

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import type { ElectronUpdateStatus } from "@/types/electron";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingRow } from "@/components/ui/setting-row";
import { usePlatform } from "@/hooks/use-platform";
import { APP_VERSION } from "@/lib/app-version";

const THIRD_PARTY_URL = "https://github.com/altnautica/ADOSMissionControlGCS/network/dependencies";

type CheckResult =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "done"; status: ElectronUpdateStatus }
  | { kind: "failed"; message: string };

export function AboutSection() {
  const t = useTranslations("desktopUpdate");
  const { isElectron } = usePlatform();
  const [result, setResult] = useState<CheckResult>({ kind: "idle" });

  const check = () => {
    const updates = window.electronAPI?.updates;
    if (!updates) return;
    setResult({ kind: "checking" });
    updates.check().then(
      (status) => setResult({ kind: "done", status }),
      (err: unknown) =>
        setResult({ kind: "failed", message: err instanceof Error ? err.message : String(err) }),
    );
  };

  let line: string | null = null;
  if (result.kind === "failed") {
    line = t("checkFailed", { message: result.message });
  } else if (result.kind === "done") {
    const s = result.status;
    if (s.state === "idle") line = t("upToDate");
    else if (s.state === "available") line = t("available", { version: s.version });
    else if (s.state === "downloading") line = t("downloading", { version: s.version });
    else if (s.state === "downloaded") line = t("ready", { version: s.version });
    else if (s.state === "check-failed") line = t("checkFailed", { message: s.message });
    else line = t("failed", { message: s.message });
  }

  return (
    <Card title={t("aboutTitle")}>
      <SettingRow label={t("versionLabel")}>
        <span className="font-mono text-xs text-text-primary">{APP_VERSION}</span>
      </SettingRow>
      <SettingRow label={t("thirdPartyNotices")}>
        <a href={THIRD_PARTY_URL} target="_blank" rel="noopener noreferrer" className="text-xs text-accent-primary hover:underline">
          {t("openNotices")}
        </a>
      </SettingRow>
      {isElectron && (
        <SettingRow
          label={t("updatesLabel")}
          help={t("checkDescription")}
          note={line && <span role="status">{line}</span>}
        >
          <Button variant="secondary" size="sm" icon={<RefreshCw size={12} />} loading={result.kind === "checking"} onClick={check}>
            {result.kind === "checking" ? t("checking") : t("checkForUpdates")}
          </Button>
        </SettingRow>
      )}
    </Card>
  );
}
