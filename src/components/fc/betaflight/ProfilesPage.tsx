"use client";

/**
 * @module fc/betaflight/ProfilesPage
 * @description Betaflight's PID and rate profiles: the name of the ones in use,
 * when the PID profile is picked by itself, and copying one over another.
 * @license GPL-3.0-only
 */

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { bfProfilesPage } from "@/components/fc/pages/bf-profiles";
import { NO_SETTINGS, heldChanges, readHeld, useHeldFields, type HeldSettings } from "@/components/fc/msp/held-fields";
import { TextCell } from "@/components/fc/msp/TextCell";
import { Row, SelectCell } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { BfPidProfile, BfRateProfile } from "@/components/fc/workbench/ProfilePicker";
import { accepted, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { managedDroneId } from "@/lib/fc/vehicle-restart";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { BfProfileKind, BfProfiles } from "@/lib/protocol/types/betaflight";
import { guardLeave } from "@/stores/dirty-panels-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { invalidateParamList } from "@/stores/param-list-cache";
import { useSaveQuestionStore } from "@/stores/param-save-question-store";

const KINDS = ["pid", "rate"] as const;
/** MAX_PROFILE_NAME_LENGTH. */
const NAME_LENGTH = 8;

interface Profiles {
  /** Null on firmware that does not name profiles. */
  names: Record<BfProfileKind, string | null>;
  now: BfProfiles | null;
  held: HeldSettings;
}
const EMPTY: Profiles = { names: { pid: null, rate: null }, now: null, held: NO_SETTINGS };

const read = async (protocol: DroneProtocol): Promise<Profiles> => {
  const msp = mspOf(protocol);
  const now = await msp.getProfiles();
  const names = { pid: await msp.getProfileName("pid"), rate: await msp.getProfileName("rate") };
  return { now, names, held: await readHeld(protocol, bfProfilesPage) };
};
const renamed = (draft: Profiles, saved: Profiles) => KINDS.filter((kind) => draft.names[kind] !== saved.names[kind]);
const count = (draft: Profiles, saved: Profiles) => renamed(draft, saved).length + heldChanges(draft.held, saved.held);

export function ProfilesPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const fields = useHeldFields(bfProfilesPage);
  const write = useCallback(async (protocol: DroneProtocol, draft: Profiles, saved: Profiles) => {
    await fields.write(protocol, draft.held, saved.held);
    for (const kind of renamed(draft, saved)) accepted(await mspOf(protocol).setProfileName(kind, draft.names[kind]!.trim()));
  }, [fields]);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Profiles>({
    id: "bf-profiles", initial: EMPTY, read, write, count,
    problem: (now, before) => fields.problem(now.held, before.held),
  });
  const { names, now } = draft;
  const label = (kind: BfProfileKind) => t(kind === "pid" ? "pidProfile" : "rateProfile");
  return (
    <FcPage
      id="bf-profiles"
      title={tPage("profiles")}
      help={tPage("profilesHelp")}
      actions={<><BfPidProfile reload={page.onRefresh} /><BfRateProfile reload={page.onRefresh} /></>}
      {...page}
    >
      {!hasLoaded || !now ? <Card state="loading" /> : (
        <FcGroups count={3}>
          <Card title={t("profileNames")} help={t("profileNamesHelp")} className="h-auto">
            {KINDS.map((kind) => (
              <Row key={kind} label={t("profileInUse", { kind: label(kind), n: now[kind] + 1 })} changed={names[kind] !== saved.names[kind]}>
                {names[kind] === null
                  ? <span className="text-xs text-text-tertiary">{t("namesNeed")}</span>
                  : <TextCell label={t("nameOf", { kind: label(kind) })} value={names[kind]} length={NAME_LENGTH} placeholder={t("noName")} disabled={page.loading}
                      onChange={(name) => setDraft((d) => ({ ...d, names: { ...d.names, [kind]: name } }))} />}
              </Row>
            ))}
          </Card>
          {fields.cards(draft.held, saved.held, page.loading, (next) => setDraft((d) => ({ ...d, held: next(d.held) })))}
          <Card title={t("copyProfile")} help={t("copyProfileHelp")} className="h-auto">
            {KINDS.map((kind) => <CopyRow key={kind} kind={kind} label={label(kind)} active={now[kind]} count={now[`${kind}Count`]} reload={page.onRefresh} />)}
          </Card>
        </FcGroups>
      )}
    </FcPage>
  );
}

function CopyRow({ kind, label, active, count: profiles, reload }: { kind: BfProfileKind; label: string; active: number; count: number; reload: () => void }) {
  const t = useTranslations("fcTables");
  const { toast } = useToast();
  const { isArmed, lockMessage } = useArmedLock();
  const protocol = useDroneManager(selectSelectedProtocol);
  const [from, setFrom] = useState(active);
  const [to, setTo] = useState((active + 1) % Math.max(1, profiles));
  const [busy, setBusy] = useState(false);
  const options = Array.from({ length: profiles }, (_, i) => ({ value: String(i), label: String(i + 1) }));

  const copy = async () => {
    if (!protocol || !(await useSaveQuestionStore.getState().ask(t("copyAsk", { kind: label, from: from + 1, to: to + 1 })))) return;
    setBusy(true);
    try {
      accepted(await mspOf(protocol).copyProfile(kind, from, to));
      accepted(await protocol.commitParamsToFlash());
      const droneId = managedDroneId(protocol);
      if (droneId !== null) invalidateParamList(droneId);
      toast(t("copied", { from: from + 1, to: to + 1 }), "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
    setBusy(false);
    reload();
  };

  return (
    <Row label={label}>
      <SelectCell label={t("copyFrom", { kind: label })} value={from} options={options} disabled={busy} onChange={setFrom} />
      <span className="text-xs text-text-tertiary" aria-hidden>→</span>
      <SelectCell label={t("copyTo", { kind: label })} value={to} options={options} disabled={busy} onChange={setTo} />
      <Button variant="secondary" size="icon" aria-label={t("copyNow", { kind: label })} title={isArmed ? lockMessage : t("copyNow", { kind: label })}
        disabled={busy || isArmed || from === to} onClick={() => guardLeave(() => void copy())}>
        <Copy size={13} />
      </Button>
    </Row>
  );
}
