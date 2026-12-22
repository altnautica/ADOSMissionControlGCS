"use client";

/**
 * Notes tab — editable customName, tags, markdown notes, favorite toggle.
 * Debounced 600 ms autosave to history-store + IDB of the fields the
 * operator edited; opening the tab writes nothing.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { useHistoryStore } from "@/stores/history-store";
import type { FlightRecord } from "@/lib/types";

interface NotesTabProps {
  record: FlightRecord;
}

const SAVE_DELAY_MS = 600;

type EditableField = "customName" | "notes" | "tags" | "favorite";

function NotesTabInner({ record }: NotesTabProps) {
  const tq = useTranslations("history.notesTab");
  const [customName, setCustomName] = useState(record.customName ?? "");
  const [notes, setNotes] = useState(record.notes ?? "");
  const [tagsText, setTagsText] = useState((record.tags ?? []).join(", "));
  const [favorite, setFavorite] = useState(record.favorite ?? false);
  const [dirty, setDirty] = useState<ReadonlySet<EditableField>>(() => new Set());
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const sealed = !!record.pilotSignatureHash;

  const markDirty = (field: EditableField) =>
    setDirty((prev) => (prev.has(field) ? prev : new Set(prev).add(field)));

  // Debounced save of the edited fields only — skipped while sealed, so
  // fields changed elsewhere (a tag added on Overview) are never reverted.
  useEffect(() => {
    if (sealed || dirty.size === 0) return;
    const handle = setTimeout(() => {
      const patch: Partial<FlightRecord> = {};
      if (dirty.has("customName")) patch.customName = customName || undefined;
      if (dirty.has("notes")) patch.notes = notes || undefined;
      if (dirty.has("tags")) {
        const tags = tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        patch.tags = tags.length > 0 ? tags : undefined;
      }
      if (dirty.has("favorite")) patch.favorite = favorite;
      const store = useHistoryStore.getState();
      store.updateRecord(record.id, patch);
      void store.persistToIDB();
      setDirty(new Set());
      setSavedAt(Date.now());
    }, SAVE_DELAY_MS);
    return () => clearTimeout(handle);
  }, [record.id, customName, notes, tagsText, favorite, sealed, dirty]);

  return (
    <div className="@container flex flex-col gap-3">
      {sealed && (
        <p className="rounded-md bg-status-success/10 px-3 py-2 text-xs text-text-primary">
          {tq("thisRecordIsSealedUnseal")}
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 @min-[760px]:grid-cols-[1fr_2fr]">
      <Card title={tq("nameTags")} padding={true}>
        <div className="flex flex-col gap-3">
          <Input
            label={tq("customName")}
            value={customName}
            onChange={(e) => {
              setCustomName(e.target.value);
              markDirty("customName");
            }}
            placeholder={tq("fieldANorthSurvey")}
            disabled={sealed}
          />
          <Input
            label={tq("tagsCommaSeparated")}
            value={tagsText}
            onChange={(e) => {
              setTagsText(e.target.value);
              markDirty("tags");
            }}
            placeholder={tq("surveyFieldATest")}
            disabled={sealed}
          />
          <Toggle
            label={tq("favorite")}
            checked={favorite}
            disabled={sealed}
            onChange={(next) => {
              setFavorite(next);
              markDirty("favorite");
            }}
          />
        </div>
      </Card>

      <Card
        title={tq("notesMarkdown")}
        trailing={
          <span role="status" className="text-2xs text-text-tertiary">
            {savedAt && dirty.size === 0
              ? tq("saved", { time: new Date(savedAt).toLocaleTimeString() })
              : dirty.size > 0 && tq("unsaved")}
          </span>
        }
      >
        <textarea
          aria-label={tq("notesMarkdown")}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            markDirty("notes");
          }}
          placeholder={tq("addObservationsIncidentsOrContext")}
          rows={12}
          disabled={sealed}
          className="w-full flex-1 resize-y rounded-md border border-border-default bg-bg-tertiary p-2 text-xs text-text-primary focus:border-accent-primary focus:outline-none focus-ring disabled:cursor-not-allowed disabled:opacity-50"
        />
      </Card>
      </div>
    </div>
  );
}

/**
 * Public NotesTab — keys on `record.id` so React unmounts/remounts the inner
 * editor when the user switches to a different flight, naturally resetting
 * all draft state without ref tricks.
 */
export function NotesTab(props: NotesTabProps) {
  return <NotesTabInner key={props.record.id} {...props} />;
}
