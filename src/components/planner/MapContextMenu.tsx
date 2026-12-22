/**
 * @module MapContextMenu
 * @description Right-click menu of the planner map, opened at the pointer.
 * @license GPL-3.0-only
 */
"use client";

import { useTranslations } from "next-intl";
import { ContextMenu, ContextMenuDivider, ContextMenuItem as MenuItem } from "@/components/ui/context-menu";

export interface ContextMenuItem {
  id: string;
  label: string;
  danger?: boolean;
  divider?: boolean;
}

interface MapContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
}

export function MapContextMenu({ x, y, items, onSelect, onClose }: MapContextMenuProps) {
  const t = useTranslations("planner.contextMenu");
  return (
    <ContextMenu x={x} y={y} onClose={onClose} ariaLabel={t("label")}>
      {items.map((item) =>
        item.divider ? (
          <ContextMenuDivider key={item.id} />
        ) : (
          <MenuItem
            key={item.id}
            label={item.label}
            danger={item.danger}
            onSelect={() => {
              onSelect(item.id);
              onClose();
            }}
          />
        ),
      )}
    </ContextMenu>
  );
}
