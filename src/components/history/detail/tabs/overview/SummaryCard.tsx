"use client";

/**
 * AI-generated flight summary + suggested tag chips.
 *
 * @module components/history/detail/tabs/overview/SummaryCard
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { useHistoryStore } from "@/stores/history-store";
import { summarizeFlight, suggestTags } from "@/lib/ai/flight-summarizer";
import { Wand2, Tag } from "lucide-react";
import type { FlightRecord } from "@/lib/types";

export function SummaryCard({ record }: { record: FlightRecord }) {
  const tq = useTranslations("history.summaryCard");
  const summary = summarizeFlight(record);
  const suggested = suggestTags(record);
  const existingTags = record.tags ?? [];
  const newTags = suggested.filter((t) => !existingTags.includes(t));

  const addTag = (tag: string) => {
    const store = useHistoryStore.getState();
    const current = store.records.find((r) => r.id === record.id)?.tags ?? [];
    if (current.includes(tag)) return;
    store.updateRecord(record.id, { tags: [...current, tag] });
    void store.persistToIDB();
  };

  return (
    <Card title={tq("summary")} padding={true}>
      <p className="text-xs leading-relaxed text-text-primary">{summary}</p>
      {newTags.length > 0 && (
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
          <span className="text-2xs text-text-tertiary">{tq("suggestedTags")}</span>
          {newTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => addTag(tag)}
              className="cursor-pointer rounded-sm bg-bg-tertiary px-1.5 py-0.5 text-2xs text-text-secondary transition-colors duration-press hover:text-text-primary focus-ring"
            >
              + {tag}
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}
