"use client";

/**
 * @module fc/calibration/CalibrationStep
 * @description One calibration in the list of them. Only the one being done is
 * open: opening another closes it, and a running one stays open. Outside a
 * `CalibrationSteps` list a step is always open.
 * @license GPL-3.0-only
 */

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface OpenStep {
  open: string | null;
  setOpen: (title: string | null) => void;
}

const OpenStepContext = createContext<OpenStep | null>(null);

export function CalibrationSteps({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const value = useMemo(() => ({ open, setOpen }), [open]);
  return (
    <OpenStepContext.Provider value={value}>
      <div className="flex flex-col gap-2">{children}</div>
    </OpenStepContext.Provider>
  );
}

export type StepTone = "neutral" | "info" | "success" | "warning" | "error";

export function CalibrationStep({ title, description, status, tone = "neutral", busy = false, children }: {
  /** Also identifies the step in its list. */
  title: string;
  description?: ReactNode;
  status?: string;
  tone?: StepTone;
  /** Keeps it open: it is running or waits for an answer. */
  busy?: boolean;
  children: ReactNode;
}) {
  const list = useContext(OpenStepContext);
  const shown = !list || busy || list.open === title;
  return (
    <section className="rounded-lg border border-border-default bg-bg-secondary">
      <div className="flex min-h-11 items-center gap-2 pr-3">
        <h3 className="flex-1 text-ui font-medium text-text-primary">
          {list ? (
            <button
              type="button"
              aria-expanded={shown}
              onClick={() => list.setOpen(list.open === title ? null : title)}
              className="focus-ring flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg pl-3 text-left"
            >
              <ChevronDown size={14} className={cn("shrink-0 text-text-tertiary transition-transform duration-press", !shown && "-rotate-90")} aria-hidden />
              {title}
            </button>
          ) : (
            <span className="block pl-3">{title}</span>
          )}
        </h3>
        {status && <Badge variant={tone}>{status}</Badge>}
      </div>
      {shown && (
        <div className="flex flex-col gap-3 px-3 pb-3">
          {description && <p className="text-xs text-text-secondary">{description}</p>}
          {children}
        </div>
      )}
    </section>
  );
}
