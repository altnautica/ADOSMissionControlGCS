"use client";

import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";

interface DroneChoiceProps {
  title: string;
  /** Shown when there is no drone to choose. */
  emptyText: string;
  drones: readonly { id: string; name: string }[];
  onPick: (id: string) => void;
}

/** The drones a settings page can act on, for when none is selected. */
export function DroneChoice({ title, emptyText, drones, onPick }: DroneChoiceProps) {
  return (
    <Card
      title={title}
      state={drones.length === 0 ? "empty" : "ready"}
      emptyText={emptyText}
      className="h-auto!"
      bodyClassName="grid gap-2 @min-[560px]:grid-cols-2 @min-[900px]:grid-cols-3"
    >
      {drones.map((d) => (
        <button
          key={d.id}
          type="button"
          onClick={() => onPick(d.id)}
          className="focus-ring flex items-center justify-between gap-2 rounded-md bg-bg-tertiary/50 px-3 py-2.5 text-left text-ui text-text-primary hover:bg-bg-tertiary pointer-coarse:min-h-12"
        >
          <span className="truncate">{d.name}</span>
          <ChevronRight size={14} className="shrink-0 text-text-tertiary" aria-hidden />
        </button>
      ))}
    </Card>
  );
}
