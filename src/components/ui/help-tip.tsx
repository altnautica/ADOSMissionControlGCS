"use client";

/**
 * @module ui/help-tip
 * @description An info icon that opens its explanation on click or keyboard
 * activation. The one place explanatory prose lives: pages show controls and
 * readings, and the reasons sit one press away.
 * @license GPL-3.0-only
 */

import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover } from "./popover";

interface HelpTipProps {
  /** What the help is about: names the button for assistive technology. */
  subject: string;
  children: ReactNode;
  className?: string;
}

export function HelpTip({ subject, children, className }: HelpTipProps) {
  const t = useTranslations("ui.helpTip");
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-label={t("about", { subject })}
        aria-expanded={open}
        aria-haspopup="dialog"
        // A tip can sit inside a label or a clickable card: opening it is not
        // a press on that control.
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={cn(
          "relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-tertiary",
          "transition-colors duration-press hover:text-text-primary focus-ring",
          "after:absolute after:-inset-2 after:content-['']",
          open && "text-text-primary",
          className,
        )}
      >
        <Info size={13} aria-hidden />
      </button>
      <Popover
        anchorRef={anchorRef}
        open={open}
        onOpenChange={setOpen}
        ariaLabel={subject}
        className="max-w-80 px-3 py-2.5 text-xs leading-relaxed text-text-secondary"
      >
        {children}
      </Popover>
    </>
  );
}
