"use client";

/**
 * @module ground-station/links/use-fleet-operations
 * @description What the Links page does to a fleet. An operation that cuts a
 * link or a picture asks first; moving or removing a drone that may be armed is
 * refused with the reason, judged again when the question is answered because
 * the drone can arm while it is open. The station judges both once more itself.
 * A drone the station cannot ask to leave is removed only after a second
 * question, and its slot then stays reserved until it is released.
 * @license GPL-3.0-only
 */

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { memberArmedBlock } from "@/components/command/settings/use-node-armed";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { AgentHttpError, agentRefusal } from "@/lib/agent/agent-client/transport";
import {
  moveFleetMember,
  releaseReservedSlot,
  rebalanceFleet,
  removeFleetMember,
  renameFleetMember,
  restartFleetVideo,
  setFleetTier,
  type FleetMember,
  type ReservedSlot,
  type VideoTier,
} from "@/lib/api/ground-station/fleet-members";
import type { RequestContext } from "@/lib/api/ground-station/request";
import { memberOf, useFleetMembersStore } from "@/stores/ground-station/fleet-members-store";

export interface MoveTarget {
  /** How the operator knows the place. */
  name: string;
  to: { ap_id: string } | { group: string };
}

type Question =
  | { kind: "move"; member: FleetMember; target: MoveTarget }
  | { kind: "restart"; member: FleetMember }
  /** `removeUnheard`: the station could not ask the drone to leave. */
  | { kind: "remove" | "removeUnheard"; member: FleetMember }
  | { kind: "release"; reserved: ReservedSlot }
  | { kind: "rebalance" };

const DANGEROUS: ReadonlySet<Question["kind"]> = new Set(["remove", "removeUnheard", "release"]);

/** What {@link FleetOperations.busy} lists while the hotspots are rebalanced. */
export const REBALANCING = "rebalance";

/** What it lists while a reserved slot is released. */
export const releasing = (slot: number) => `slot:${slot}`;

const subjectOf = (asked: Question) =>
  asked.kind === "rebalance"
    ? REBALANCING
    : asked.kind === "release"
      ? releasing(asked.reserved.slot)
      : asked.member.device_id;

export interface FleetOperations {
  /** Put a question before the operator; the operation runs on yes. */
  ask: (question: Question) => void;
  rename: (member: FleetMember) => void;
  setTier: (member: FleetMember, tier: Exclude<VideoTier, "main"> | null) => void;
  /** Why this drone can be neither moved nor removed now, or null. */
  blockedBy: (member: FleetMember) => string | null;
  /** What an operation is running on: a drone's device id, {@link REBALANCING}
   * or {@link releasing}. A drone can take most of a minute to answer, and a
   * second press would ask it again. */
  busy: ReadonlySet<string>;
  dialogs: ReactNode;
}

export function useFleetOperations(groundDeviceId: string, ctx: RequestContext): FleetOperations {
  const t = useTranslations("fleetLinks");
  const tLock = useTranslations("armedLock");
  const tCommon = useTranslations("common");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const [question, setQuestion] = useState<Question | null>(null);
  const [renaming, setRenaming] = useState<{ member: FleetMember; name: string } | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const putMember = useFleetMembersStore((s) => s.putMember);

  const blockedBy = (member: FleetMember) => {
    const block = memberArmedBlock(member);
    return block && tLock(block === "armed" ? "hard" : "hardUnknown");
  };

  /** Run one call and report how it ended, on either side. */
  const run = async (operation: () => Promise<string | null>) => {
    try {
      const done = await operation();
      if (done !== null) toast(done, "success");
    } catch (err) {
      toast(describeAgentError(err, t("failed")), "error");
    }
  };

  const remove = async (member: FleetMember, force: boolean): Promise<string | null> => {
    const { name } = member;
    try {
      const { removed, confirmed, reason } = await removeFleetMember(ctx, member.device_id, force);
      if (!removed || confirmed) return t("removed", { name });
      toast(t("removedUnconfirmed", { name, reason: reason ?? "" }), "warning");
    } catch (err) {
      if (force || !(err instanceof AgentHttpError) || agentRefusal(err.body)?.code !== "E_DRONE_NOT_HEARD") throw err;
      setQuestion({ kind: "removeUnheard", member });
    }
    return null;
  };

  const perform = async (asked: Question): Promise<string | null> => {
    if (asked.kind === "rebalance") {
      const { moved, skipped_armed: skipped } = await rebalanceFleet(ctx);
      return t("rebalanced", { moved: moved.length, skipped: skipped.length });
    }
    if (asked.kind === "release") {
      const { slot } = asked.reserved;
      const { released } = await releaseReservedSlot(ctx, slot);
      if (released) return t("released", { slot });
      toast(t("failed"), "error");
      return null;
    }
    const { member } = asked;
    const { device_id: deviceId, name } = member;
    if (asked.kind === "restart") {
      const { restarted } = await restartFleetVideo(ctx, deviceId);
      if (restarted) return t("restarted", { name });
      toast(t("failed"), "error");
      return null;
    }
    const block = blockedBy(memberOf(deviceId)?.member ?? member);
    if (block) {
      toast(block, "warning");
      return null;
    }
    if (asked.kind !== "move") return remove(member, asked.kind === "removeUnheard");
    const { moved, reason } = await moveFleetMember(ctx, deviceId, asked.target.to);
    if (moved) return t("moved", { name, place: asked.target.name });
    toast(reason ?? t("failed"), "error");
    return null;
  };

  const confirm = () => {
    const asked = question;
    setQuestion(null);
    if (!asked) return;
    const subject = subjectOf(asked);
    setBusy((s) => new Set(s).add(subject));
    void run(() => perform(asked)).finally(() =>
      setBusy((s) => new Set([...s].filter((entry) => entry !== subject))),
    );
  };

  const newName = renaming?.name.trim() ?? "";
  const saveName = () => {
    const asked = renaming;
    setRenaming(null);
    if (!asked || newName === "" || newName === asked.member.name) return;
    void run(async () => {
      putMember(groundDeviceId, await renameFleetMember(ctx, asked.member.device_id, newName));
      return t("renamed", { name: newName });
    });
  };

  const words = {
    name:
      question === null || question.kind === "rebalance"
        ? ""
        : question.kind === "release"
          ? question.reserved.name
          : question.member.name,
    place: question?.kind === "move" ? question.target.name : "",
    slot: question?.kind === "release" ? question.reserved.slot : 0,
  };

  return {
    ask: setQuestion,
    rename: (member) => setRenaming({ member, name: member.name }),
    setTier: (member, tier) =>
      void run(async () => {
        putMember(groundDeviceId, await setFleetTier(ctx, member.device_id, tier));
        return null;
      }),
    blockedBy,
    busy,
    dialogs: (
      <>
        <ConfirmDialog
          open={question !== null}
          variant={question && DANGEROUS.has(question.kind) ? "danger" : "primary"}
          title={question ? t(`ask.${question.kind}.title`, words) : ""}
          message={question ? t(`ask.${question.kind}.message`, words) : ""}
          confirmLabel={question ? t(`ask.${question.kind}.action`) : undefined}
          onCancel={() => setQuestion(null)}
          onConfirm={confirm}
        />
        <Modal
          open={renaming !== null}
          onClose={() => setRenaming(null)}
          size="sm"
          title={t("renameTitle", { name: renaming?.member.name ?? "" })}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRenaming(null)}>
                {tCommon("cancel")}
              </Button>
              <Button onClick={saveName} disabled={newName === ""}>
                {t("rename")}
              </Button>
            </>
          }
        >
          <Input
            label={t("nameLabel")}
            autoFocus
            maxLength={32}
            value={renaming?.name ?? ""}
            onChange={(e) => setRenaming((r) => r && { ...r, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newName !== "") saveName();
            }}
          />
        </Modal>
      </>
    ),
  };
}
