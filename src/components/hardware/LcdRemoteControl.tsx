"use client";

/**
 * @module LcdRemoteControl
 * @description Remote-control card for the agent's local LCD. Four
 * large icon buttons mirror the on-LCD bottom tab bar: Dashboard,
 * Video, Settings, More. Tapping a button optimistically highlights
 * the new active page and fires `POST /api/v1/display/page`. The
 * optimistic state rolls back if the agent rejects the request.
 *
 * Buttons disable when the agent is offline (no live heartbeat for
 * more than the freshness threshold).
 *
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  LayoutDashboard,
  Video,
  Settings,
  MoreHorizontal,
  type LucideIcon,
} from "lucide-react";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { livenessFromTimestamp } from "@/lib/nodes/presence";

type PageId = "dashboard" | "video" | "settings" | "more";

interface PageButtonDef {
  id: PageId;
  labelKey: "pageDashboard" | "pageVideo" | "pageSettings" | "pageMore";
  icon: LucideIcon;
}

const PAGES: PageButtonDef[] = [
  { id: "dashboard", labelKey: "pageDashboard", icon: LayoutDashboard },
  { id: "video", labelKey: "pageVideo", icon: Video },
  { id: "settings", labelKey: "pageSettings", icon: Settings },
  { id: "more", labelKey: "pageMore", icon: MoreHorizontal },
];

/** How long a page switch may wait for the heartbeat to confirm it: a few
 * heartbeat intervals. */
const OPTIMISTIC_CONFIRM_MS = 15_000;

export function LcdRemoteControl({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const display = caps?.display;
  const loaded = caps?.loaded ?? false;
  // This node's own connection only: a page switch must not land on another box.
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const lastUpdatedAt = useAgentSystemStore((s) => s.lastUpdatedAt);
  const t = useTranslations("hardware.lcdRemoteControl");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();

  // Optimistic active-page override. Cleared when the heartbeat
  // confirms the new page, when the request fails (roll back), or when the
  // heartbeat has not confirmed it within OPTIMISTIC_CONFIRM_MS.
  const [optimisticPage, setOptimisticPage] = useState<PageId | null>(null);
  const [unconfirmedPage, setUnconfirmedPage] = useState<PageId | null>(null);
  const [pending, setPending] = useState(false);

  // When the heartbeat catches up, drop the optimistic shadow.
  useEffect(() => {
    if (!optimisticPage) return;
    if (display?.activePage === optimisticPage) {
      setOptimisticPage(null);
    }
  }, [display?.activePage, optimisticPage]);

  // A shadow the device never confirms is not its state: expire it and say so.
  useEffect(() => {
    if (!optimisticPage || pending) return;
    const timer = setTimeout(() => {
      setOptimisticPage(null);
      setUnconfirmedPage(optimisticPage);
    }, OPTIMISTIC_CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [optimisticPage, pending]);

  useEffect(() => {
    if (unconfirmedPage && display?.activePage === unconfirmedPage) setUnconfirmedPage(null);
  }, [display?.activePage, unconfirmedPage]);

  const unconfirmedDef = PAGES.find((p) => p.id === unconfirmedPage);

  if (!loaded || !display || display.type === "none") {
    return null;
  }

  const activePage = optimisticPage ?? display.activePage ?? null;
  // A heartbeat that was never stamped leaves the controls usable; one that
  // stamped and then went quiet past the stale threshold disables them.
  const offline = !!lastUpdatedAt && livenessFromTimestamp(lastUpdatedAt) !== "live";
  const disabled = !client || offline || pending;

  const onPick = async (id: PageId) => {
    if (!client || pending) return;
    const previous = display.activePage ?? null;
    setOptimisticPage(id);
    setUnconfirmedPage(null);
    setPending(true);
    try {
      await client.setDisplayPage(id);
      // Heartbeat will confirm; optimistic shadow drops in the effect.
    } catch (err) {
      // Roll back the optimistic change.
      setOptimisticPage(previous as PageId | null);
      toast(describeAgentError(err, t("switchFailed")), "error");
    } finally {
      setPending(false);
    }
  };

  return (
    <Card
      className="@container"
      title={t("title")}
      help={t("description")}
      trailing={offline && <LinkChip tone="warning">{t("agentOffline")}</LinkChip>}
      bodyClassName="gap-2"
    >
      {unconfirmedDef && (
        <p role="status" className="text-xs text-status-warning">
          {t("notConfirmed", { page: t(unconfirmedDef.labelKey) })}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 @min-[420px]:grid-cols-4">
        {PAGES.map((p) => {
          const Icon = p.icon;
          const active = activePage === p.id;
          const button = (
            <button
              key={p.id}
              type="button"
              data-active={active}
              data-page={p.id}
              onClick={() => onPick(p.id)}
              disabled={disabled}
              className={cn(
                "flex flex-col items-center justify-center gap-1.5 rounded-md px-3 py-3 text-xs font-medium transition-colors duration-press ease-out focus-ring",
                active
                  ? "bg-accent-primary/15 text-accent-primary"
                  : "bg-bg-tertiary text-text-secondary hover:text-text-primary",
                disabled && "cursor-not-allowed opacity-60",
              )}
              aria-pressed={active}
            >
              <Icon size={18} />
              <span>{t(p.labelKey)}</span>
            </button>
          );
          if (offline) {
            return (
              <Tooltip key={p.id} content={t("agentOffline")}>
                {button}
              </Tooltip>
            );
          }
          return button;
        })}
      </div>
    </Card>
  );
}
