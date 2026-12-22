"use client";

/**
 * @module ui/context-menu
 * @description Menu opened at a point (a right-click, a row's "more" button).
 * It stays inside the window, takes focus when it opens and hands it back when
 * it closes, walks its items with the arrow keys, and closes on Escape or a
 * press outside it. A menu may hold a text field instead of items.
 * @license GPL-3.0-only
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** Smallest gap kept between the menu and the window's edges. */
const EDGE_GAP_PX = 8;

const ENABLED_ITEM = '[role="menuitem"]:not(:disabled)';

interface ContextMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  ariaLabel: string;
  children: ReactNode;
}

export function ContextMenu({ x, y, onClose, ariaLabel, children }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ left: x, top: y });

  // Measured before paint, so a menu near an edge never shows cut off first.
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const left = Math.max(EDGE_GAP_PX, Math.min(x, window.innerWidth - menu.offsetWidth - EDGE_GAP_PX));
    const top = Math.max(EDGE_GAP_PX, Math.min(y, window.innerHeight - menu.offsetHeight - EDGE_GAP_PX));
    setStyle((s) => (s.left === left && s.top === top ? s : { left, top }));
  }, [x, y, children]);

  useEffect(() => {
    const previous = document.activeElement;
    const menu = ref.current;
    // A text field inside the menu has already taken focus for itself.
    if (menu && !menu.contains(previous)) {
      (menu.querySelector<HTMLElement>(ENABLED_ITEM) ?? menu).focus({ preventScroll: true });
    }
    return () => {
      const active = document.activeElement;
      if (previous instanceof HTMLElement && (!active || active === document.body)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (e.target instanceof Node && !ref.current?.contains(e.target)) onClose();
    };
    // Capture phase and stopped, so the menu's keys reach nothing behind it.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = Array.from(ref.current?.querySelectorAll<HTMLElement>(ENABLED_ITEM) ?? []);
      if (items.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const at = items.findIndex((item) => item === document.activeElement);
      const next = e.key === "ArrowDown" ? at + 1 : at < 0 ? items.length - 1 : at - 1;
      items[(next + items.length) % items.length].focus();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={ariaLabel}
      tabIndex={-1}
      style={style}
      onContextMenu={(e) => {
        // React bubbles this through the portal to the row that opened the menu.
        e.preventDefault();
        e.stopPropagation();
      }}
      className="fixed z-[2000] max-h-[calc(100vh-16px)] min-w-44 overflow-y-auto rounded-md border border-border-default bg-bg-secondary p-1 shadow-popover outline-none"
    >
      {children}
    </div>,
    document.body,
  );
}

export function ContextMenuItem({
  icon,
  label,
  onSelect,
  danger = false,
  disabled = false,
  unavailableReason,
}: {
  icon?: ReactNode;
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Why the item cannot be used now: it stays focusable and explains itself. */
  unavailableReason?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      aria-disabled={unavailableReason !== undefined || undefined}
      title={unavailableReason}
      onClick={unavailableReason === undefined ? onSelect : undefined}
      className={cn(
        "flex h-7 w-full cursor-pointer items-center gap-2 rounded-sm px-2 text-left text-xs transition-colors duration-press focus-ring",
        "disabled:cursor-default disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
        danger ? "text-status-error hover:bg-status-error/10" : "text-text-primary hover:bg-bg-tertiary",
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

export function ContextMenuDivider() {
  return <div role="separator" className="my-1 h-px bg-border-default" />;
}
