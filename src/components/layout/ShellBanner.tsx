"use client";

/**
 * @module layout/ShellBanner
 * @description The shell's notices. `ShellBannerStack` floats them over the
 * top of the page, newest concern first, so one appearing or going never moves
 * the page (or a control under the operator's finger). `ShellBanner` is the
 * one look they share.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ShellBannerTone = "neutral" | "info" | "warning" | "error" | "critical";

const TONE: Record<ShellBannerTone, { frame: string; icon: string }> = {
  neutral: { frame: "border-border-strong bg-bg-secondary", icon: "text-text-tertiary" },
  info: { frame: "border-accent-primary/50 bg-bg-secondary", icon: "text-accent-primary" },
  warning: { frame: "border-status-warning/60 bg-bg-secondary", icon: "text-status-warning" },
  error: { frame: "border-status-error/60 bg-bg-secondary", icon: "text-status-error" },
  critical: { frame: "border-status-error bg-status-error text-on-status", icon: "text-on-status" },
};

export function ShellBannerStack({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex flex-col items-center gap-2 px-4">
      {children}
    </div>
  );
}

interface ShellBannerProps {
  tone: ShellBannerTone;
  icon: ReactNode;
  children: ReactNode;
  /** Buttons and links at the end of the row. */
  actions?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  testId?: string;
}

export function ShellBanner({ tone, icon, children, actions, onDismiss, dismissLabel, testId }: ShellBannerProps) {
  const alert = tone === "error" || tone === "critical";
  return (
    <div
      role={alert ? "alert" : "status"}
      data-testid={testId}
      className={cn(
        "pointer-events-auto flex w-full max-w-2xl items-center gap-3 rounded-lg border px-3 py-2 text-xs text-text-primary shadow-popover",
        "transition-[opacity,transform] duration-popover ease-out starting:-translate-y-2 starting:opacity-0 motion-reduce:starting:translate-y-0",
        TONE[tone].frame,
      )}
    >
      <span className={cn("shrink-0", TONE[tone].icon)} aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="relative -mr-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-70 transition-opacity duration-press hover:opacity-100 focus-ring after:absolute after:-inset-2 after:content-['']"
        >
          <X size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}
