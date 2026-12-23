"use client";

/**
 * @module plugins/parameters/use-plugin-config
 * @description One plugin's stored settings on one drone: what the drone
 * answered, whether it answered at all, and the write that changes one. The
 * values live in the plugin config cache, so a change made anywhere else (the
 * Skill Bar, the plugin's own page) shows here too.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import { pluginConfigKey, usePluginConfigCache } from "@/lib/plugins/config-cache";
import { readPluginConfig } from "@/lib/plugins/config-read";
import type { SettingValue } from "@/lib/plugins/parameters/settings";
import { writePluginConfigValue } from "@/lib/skills/plugin-config-writer";
import { formatErrorMessage } from "@/lib/utils";

import type { StagedValue } from "./use-setting-edits";

/** `unread`: the drone's values are not known, so defaults are shown. */
export type ConfigReadState = "loading" | "read" | "unread";

export interface PluginConfig {
  stored: Readonly<Record<string, SettingValue | undefined>>;
  readState: ConfigReadState;
  reload: () => void;
  write: (key: string, value: StagedValue) => Promise<string | null>;
}

const NOTHING: Readonly<Record<string, unknown>> = {};

export function usePluginConfig(droneId: string, pluginId: string): PluginConfig {
  const t = useTranslations("plugins.parameters");
  const cached = usePluginConfigCache((s) => s.values[pluginConfigKey(droneId, pluginId)]) ?? NOTHING;
  const [readState, setReadState] = useState<ConfigReadState>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    readPluginConfig(droneId, pluginId).then(
      () => alive && setReadState("read"),
      () => alive && setReadState("unread"),
    );
    return () => {
      alive = false;
    };
  }, [droneId, pluginId, attempt]);

  // A plugin may store anything under its own keys; a setting is a scalar.
  const stored = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(cached).filter((entry): entry is [string, SettingValue] =>
          ["string", "number", "boolean"].includes(typeof entry[1]),
        ),
      ),
    [cached],
  );

  const write = useCallback(
    async (key: string, value: StagedValue): Promise<string | null> => {
      try {
        return (await writePluginConfigValue({ droneId, pluginId, key, value })) ? null : t("agentUnreachable");
      } catch (err) {
        // fetch() rejects with a TypeError when nothing answered; every other
        // error is the agent's own answer.
        return err instanceof TypeError ? t("agentUnreachable") : t("writeRefused", { reason: formatErrorMessage(err) });
      }
    },
    [droneId, pluginId, t],
  );

  return {
    stored,
    readState,
    reload: () => {
      setReadState("loading");
      setAttempt((n) => n + 1);
    },
    write,
  };
}
