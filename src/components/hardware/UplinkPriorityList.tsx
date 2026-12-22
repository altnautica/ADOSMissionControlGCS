"use client";

/**
 * @module UplinkPriorityList
 * @description Reorderable list of uplink interfaces: drag a row, or use its
 * up and down buttons from a keyboard or a touch screen. The active interface
 * is marked. The parent owns the array; `onChange` carries the new order.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/ui/status-dot";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";

interface UplinkPriorityListProps {
  priority: string[];
  active: string | null;
  onChange: (priority: string[]) => void;
  labelFor?: (iface: string) => string;
  disabled?: boolean;
}

/** Uplink kind by the start of its interface name, as the agent's router names
 * them, with the `hardware.uplinkPriorityList.*` name of each. */
const UPLINK_KINDS: readonly [prefix: string, key: string][] = [
  ["eth", "ethernet"],
  ["wlan", "wifiClient"],
  ["wifi", "wifiClient"],
  ["wwan", "modem"],
  ["modem", "modem"],
  ["cellular", "modem"],
  ["usb", "usb"],
];

/** Names an uplink's kind; one this build does not know keeps the agent's id. */
export function useUplinkLabel(): (iface: string) => string {
  const t = useTranslations("hardware.uplinkPriorityList");
  return (iface) => {
    const kind = UPLINK_KINDS.find(([prefix]) => iface.startsWith(prefix));
    return kind ? t(kind[1]) : iface;
  };
}

export function UplinkPriorityList({
  priority,
  active,
  onChange,
  labelFor,
  disabled,
}: UplinkPriorityListProps) {
  const tk = useTranslations("hardware.uplinkPriorityList");
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const uplinkLabel = useUplinkLabel();
  const label = labelFor ?? uplinkLabel;

  const handleDragStart = (index: number) => (e: React.DragEvent) => {
    if (disabled) {
      e.preventDefault();
      return;
    }
    setDragIndex(index);
    e.dataTransfer.effectAllowed = "move";
    // Firefox needs some data set to start dragging
    try {
      e.dataTransfer.setData("text/plain", String(index));
    } catch {
      // ignore
    }
  };

  const handleDragOver = (index: number) => (e: React.DragEvent) => {
    e.preventDefault();
    if (disabled) return;
    e.dataTransfer.dropEffect = "move";
    if (hoverIndex !== index) setHoverIndex(index);
  };

  const handleDragLeave = () => {
    setHoverIndex(null);
  };

  const handleDrop = (dropIndex: number) => (e: React.DragEvent) => {
    e.preventDefault();
    if (disabled) return;
    if (dragIndex == null || dragIndex === dropIndex) {
      setDragIndex(null);
      setHoverIndex(null);
      return;
    }
    const next = [...priority];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(dropIndex, 0, moved);
    setDragIndex(null);
    setHoverIndex(null);
    onChange(next);
  };

  const move = (index: number, by: -1 | 1) => {
    const next = [...priority];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setHoverIndex(null);
  };

  if (priority.length === 0) {
    return (
      <div className="rounded-md px-3 py-4 text-center text-xs text-text-tertiary">
        {tk("noUplinksConfigured")}
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-1">
      {priority.map((iface, idx) => {
        const isActive = iface === active;
        const isHovered = hoverIndex === idx && dragIndex !== null && dragIndex !== idx;
        const isDragging = dragIndex === idx;
        return (
          <li
            key={iface}
            draggable={!disabled}
            onDragStart={handleDragStart(idx)}
            onDragOver={handleDragOver(idx)}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop(idx)}
            onDragEnd={handleDragEnd}
            className={cn(
              "flex items-center gap-2 rounded-md border px-2.5 py-1.5 transition-colors",
              isHovered
                ? "border-accent-primary bg-accent-primary/10"
                : "border-transparent bg-bg-tertiary/50",
              isDragging && "opacity-50",
              !disabled && "cursor-grab",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <GripVertical
              size={14}
              className="text-text-tertiary"
              aria-hidden="true"
            />
            <span className="flex-1 text-xs text-text-primary">
              {label(iface)}
            </span>
            <span className="font-mono text-2xs text-text-tertiary">
              {iface}
            </span>
            {isActive ? (
              <span className="flex items-center gap-1.5 text-2xs text-text-secondary">
                <StatusDot status="good" size="xs" label={tk("active")} />
                {tk("active")}
              </span>
            ) : null}
            {([-1, 1] as const).map((by) => {
              const Icon = by === -1 ? ChevronUp : ChevronDown;
              return (
                <button
                  key={by}
                  type="button"
                  onClick={() => move(idx, by)}
                  disabled={disabled || (by === -1 ? idx === 0 : idx === priority.length - 1)}
                  aria-label={tk(by === -1 ? "moveUp" : "moveDown", { name: label(iface) })}
                  className="focus-ring rounded-sm p-1 text-text-secondary hover:bg-bg-tertiary hover:text-text-primary disabled:pointer-events-none disabled:opacity-30 pointer-coarse:p-2.5"
                >
                  <Icon size={14} aria-hidden="true" />
                </button>
              );
            })}
          </li>
        );
      })}
    </ul>
  );
}
