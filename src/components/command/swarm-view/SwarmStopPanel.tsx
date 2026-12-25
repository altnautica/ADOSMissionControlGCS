"use client";

/**
 * @module command/swarm-view/SwarmStopPanel
 * @description What the swarm stop came to, slot by slot, and the way back.
 *
 * There is no overall success line until every slot is confirmed: the headline
 * counts what is confirmed out of all slots. Resume swarm is the only thing
 * that clears the stop, and it asks first because the swarm may move every
 * drone again.
 *
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck, CircleHelp, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { skillMessageText } from "@/hooks/use-skill-toast-bridge";
import type { SlotStopReason, SlotStopVerdict } from "@/lib/hud/swarm-stop";
import type { SwarmMember } from "@/lib/swarm/swarm-members";
import { cn } from "@/lib/utils";
import type { SwarmStopView } from "./use-swarm-stop";

const REASON_KEY = {
  silent: "reason.silent",
  not_latched: "reason.notLatched",
  resumed: "reason.resumed",
  pause_failed: "reason.pauseFailed",
  pause_no_answer: "reason.pauseNoAnswer",
  pause_not_sent: "reason.pauseNotSent",
} as const satisfies Record<SlotStopReason, string>;

const STATE = {
  confirmed: { key: "state.confirmed", tone: "text-status-success", Icon: CircleCheck },
  waiting: { key: "state.waiting", tone: "text-text-secondary", Icon: Loader2 },
  not_confirmed: { key: "state.notConfirmed", tone: "text-status-error", Icon: CircleHelp },
} as const satisfies Record<SlotStopVerdict["state"], unknown>;

export function SwarmStopPanel({ view, onClose }: { view: SwarmStopView; onClose: () => void }) {
  const tAll = useTranslations();
  const t = useTranslations("swarmView.stop");
  const tTable = useTranslations("swarmView.table");
  const { toast } = useToast();
  const [asking, setAsking] = useState(false);
  const [resuming, setResuming] = useState(false);
  const { rows, run, latched } = view;

  const nameOf = ({ slot, node, deviceId }: SwarmMember): string =>
    node?.name ?? deviceId ?? (slot === null ? "" : tTable("slotLabel", { slot }));
  const confirmed = rows.filter((row) => row.verdict.state === "confirmed").length;
  // The radio carries the stop to a drone no request reaches; say when it did not.
  const notOnAir = run !== null && run.airEpoch === null && run.open === 0;

  async function resume() {
    setResuming(true);
    try {
      const result = await view.resume();
      if (!result.cleared) {
        toast(result.reason ? t("resumeFailed", { reason: result.reason }) : t("resumeNoPath"), "error");
        return;
      }
      const total = result.handedBack.length + result.refused.length;
      if (result.refused.length === 0) {
        toast(t("resumed", { count: total }), "success");
        return;
      }
      toast(
        t("resumedSome", {
          done: result.handedBack.length,
          total,
          failures: result.refused
            .map(({ member, message }) => `${nameOf(member)}: ${message ? skillMessageText(tAll, message) : t("noPath")}`)
            .join(" · "),
        }),
        "warning",
      );
    } finally {
      setResuming(false);
    }
  }

  return (
    <section aria-label={t("title")} data-testid="swarm-stop-panel" className="flex flex-col gap-2 p-3">
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-xs font-semibold text-text-primary">{t("title")}</h2>
          <p
            role="status"
            className={cn(
              "text-xs",
              rows.length > 0 && confirmed === rows.length ? "text-status-success" : "text-text-secondary",
            )}
          >
            {t("summary", { confirmed, total: rows.length })}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="rounded p-1 text-text-tertiary hover:text-text-primary focus-ring"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </header>

      {notOnAir && <p className="text-2xs text-status-warning">{t("notOnAir")}</p>}

      <ul className="flex flex-col gap-1">
        {rows.map(({ member, verdict }) => {
          const { key, tone, Icon } = STATE[verdict.state];
          return (
            <li
              key={member.key}
              data-testid={`swarm-stop-${member.key}`}
              data-state={verdict.state}
              className="flex items-start gap-2 rounded-sm bg-bg-tertiary px-2 py-1.5"
            >
              <span className="w-5 shrink-0 font-mono text-2xs leading-4 text-text-tertiary">{member.slot ?? ""}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-text-primary">{nameOf(member)}</span>
                  <span className={cn("flex shrink-0 items-center gap-1 text-2xs font-medium", tone)}>
                    <Icon size={12} aria-hidden="true" className={verdict.state === "waiting" ? "animate-spin" : undefined} />
                    {t(key)}
                  </span>
                </div>
                {verdict.reason && (
                  <p className="text-2xs text-text-secondary">
                    {t(REASON_KEY[verdict.reason], { detail: verdict.detail ? skillMessageText(tAll, verdict.detail) : "" })}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {(latched || run !== null) && (
        <Button variant="secondary" size="sm" loading={resuming} onClick={() => setAsking(true)}>
          {t("resume")}
        </Button>
      )}

      <ConfirmDialog
        open={asking}
        title={t("resumeTitle")}
        message={t("resumeMessage", { count: rows.length })}
        confirmLabel={t("resume")}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void resume();
        }}
      />
    </section>
  );
}
