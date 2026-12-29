"use client";

/**
 * Equipment registry editor — props / motors / ESCs / cameras / gimbals /
 * payloads / frames / RC transmitters.
 *
 * Mirrors the {@link BatteryRegistryEditor} shape with an extra type filter
 * dropdown so the operator can browse one category at a time.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Plus, Trash2, Archive, Wrench, AlertTriangle } from "lucide-react";
import { useEquipmentRegistryStore } from "@/stores/equipment-registry-store";
import { AmountField, OpenRecordButton } from "./registry-fields";
import type { EquipmentItem, EquipmentType } from "@/lib/types/operator";
import { isInspectionDue } from "@/lib/equipment-inspection";

const EQUIPMENT_TYPES: EquipmentType[] = [
  "prop_set",
  "motor_set",
  "esc_set",
  "camera",
  "gimbal",
  "payload",
  "frame",
  "rc_tx",
];

function genId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `equip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

type PendingAction = { kind: "delete" | "retire"; id: string };

export function EquipmentRegistryEditor() {
  const t = useTranslations("operatorRegistry.equipment");
  const itemsMap = useEquipmentRegistryStore((s) => s.items);
  const upsert = useEquipmentRegistryStore((s) => s.upsert);
  const update = useEquipmentRegistryStore((s) => s.update);
  const remove = useEquipmentRegistryStore((s) => s.remove);
  const retire = useEquipmentRegistryStore((s) => s.retire);
  const markInspected = useEquipmentRegistryStore((s) => s.markInspected);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showRetired, setShowRetired] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [pending, setPending] = useState<PendingAction | null>(null);

  const typeOptions = EQUIPMENT_TYPES.map((value) => ({ value, label: t(`type.${value}`) }));
  const filterOptions = [{ value: "all", label: t("allTypes") }, ...typeOptions];

  const items = useMemo(() => {
    const all = Object.values(itemsMap);
    return all
      .filter((i) => (showRetired ? true : !i.retiredAt))
      .filter((i) => (typeFilter === "all" ? true : i.type === typeFilter))
      .sort((a, b) => {
        if (a.type !== b.type) return a.type.localeCompare(b.type);
        return a.label.localeCompare(b.label);
      });
  }, [itemsMap, showRetired, typeFilter]);

  const totalCount = Object.values(itemsMap).filter((i) => !i.retiredAt).length;
  const selected = selectedId ? itemsMap[selectedId] : undefined;

  const handleAdd = () => {
    const id = genId();
    const fresh: EquipmentItem = {
      id,
      type: typeFilter === "all" ? "prop_set" : (typeFilter as EquipmentType),
      label: t("newLabel"),
      totalFlightHours: 0,
      totalFlights: 0,
    };
    upsert(fresh);
    setSelectedId(id);
  };

  const confirmPending = () => {
    const action = pending;
    setPending(null);
    if (!action) return;
    if (action.kind === "retire") {
      retire(action.id);
      return;
    }
    remove(action.id);
    if (selectedId === action.id) setSelectedId(null);
  };

  const handleInspected = (id: string) => {
    markInspected(id);
  };

  return (
    <Card title={t("title")}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-2xs text-text-secondary">
            {t("activeCount", { shown: items.length, count: totalCount })}
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <Select
              compact
              ariaLabel={t("typeLabel")}
              value={typeFilter}
              onChange={setTypeFilter}
              options={filterOptions}
            />
            <Toggle label={t("showRetired")} checked={showRetired} onChange={setShowRetired} />
            <Button variant="secondary" size="sm" icon={<Plus size={12} />} onClick={handleAdd}>
              {t("add")}
            </Button>
          </div>
        </div>

        {items.length === 0 ? (
          <p className="text-2xs text-text-tertiary">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border-default">
                  <th className="px-2 py-1.5 text-left text-2xs font-medium text-text-tertiary">{t("colType")}</th>
                  <th className="px-2 py-1.5 text-left text-2xs font-medium text-text-tertiary">{t("colLabel")}</th>
                  <th className="px-2 py-1.5 text-left text-2xs font-medium text-text-tertiary">{t("colFitment")}</th>
                  <th className="px-2 py-1.5 text-right text-2xs font-medium text-text-tertiary">{t("colHours")}</th>
                  <th className="px-2 py-1.5 text-right text-2xs font-medium text-text-tertiary">{t("colFlights")}</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const due = isInspectionDue(i);
                  return (
                    <tr
                      key={i.id}
                      onClick={() => setSelectedId(i.id)}
                      className={`border-b border-border-default cursor-pointer hover:bg-bg-tertiary ${
                        selectedId === i.id ? "bg-accent-primary/10" : ""
                      } ${i.retiredAt ? "opacity-50" : ""}`}
                    >
                      <td className="px-2 py-1.5 text-text-secondary">{t(`typeShort.${i.type}`)}</td>
                      <td className="px-2 py-1.5 text-text-primary">
                        <span className="inline-flex items-center gap-1.5">
                          <OpenRecordButton name={i.label} open={selectedId === i.id} onOpen={() => setSelectedId(i.id)} />
                          {due && (
                            <span title={t("inspectionDue")}>
                              <AlertTriangle size={10} className="text-status-warning" />
                            </span>
                          )}
                          {i.retiredAt && (
                            <span className="text-2xs text-text-tertiary">{t("retiredTag")}</span>
                          )}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-text-tertiary truncate max-w-[120px]" title={i.fitment ?? ""}>
                        {i.fitment ?? "—"}
                      </td>
                      <td className="px-2 py-1.5 text-right text-text-primary font-mono tabular-nums">
                        {(i.totalFlightHours ?? 0).toFixed(2)}
                      </td>
                      <td className="px-2 py-1.5 text-right text-text-primary font-mono tabular-nums">
                        {i.totalFlights ?? 0}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {due && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleInspected(i.id);
                              }}
                              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-text-tertiary hover:text-status-success transition-colors focus-ring pointer-coarse:size-12"
                              aria-label={t("markInspectedNamed", { name: i.label })}
                              title={t("markInspected")}
                            >
                              <Wrench size={14} />
                            </button>
                          )}
                          {!i.retiredAt && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setPending({ kind: "retire", id: i.id });
                              }}
                              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-text-tertiary hover:text-status-warning transition-colors focus-ring pointer-coarse:size-12"
                              aria-label={t("retireNamed", { name: i.label })}
                              title={t("retireItem")}
                            >
                              <Archive size={14} />
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setPending({ kind: "delete", id: i.id });
                            }}
                            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-text-tertiary hover:text-status-error transition-colors focus-ring pointer-coarse:size-12"
                            aria-label={t("deleteNamed", { name: i.label })}
                            title={t("deleteItem")}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {selected && (
          <div key={selected.id} className="rounded-md bg-bg-tertiary/50 p-3">
            <h4 className="mb-2 text-xs font-medium text-text-primary">{selected.label}</h4>
            <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))]">
              <Select
                label={t("typeLabel")}
                value={selected.type}
                onChange={(v) => update(selected.id, { type: v as EquipmentType })}
                options={typeOptions}
              />
              <Input
                label={t("label")}
                value={selected.label}
                onChange={(e) => update(selected.id, { label: e.target.value })}
              />
              <Input
                label={t("manufacturer")}
                value={selected.manufacturer ?? ""}
                onChange={(e) => update(selected.id, { manufacturer: e.target.value })}
              />
              <Input
                label={t("model")}
                value={selected.model ?? ""}
                onChange={(e) => update(selected.id, { model: e.target.value })}
              />
              <Input
                label={t("serialNumber")}
                value={selected.serial ?? ""}
                onChange={(e) => update(selected.id, { serial: e.target.value })}
              />
              <Input
                label={t("fitment")}
                value={selected.fitment ?? ""}
                onChange={(e) => update(selected.id, { fitment: e.target.value })}
                placeholder={t("fitmentPlaceholder")}
              />
              <Input
                label={t("installDate")}
                type="date"
                value={selected.installDate ?? ""}
                onChange={(e) => update(selected.id, { installDate: e.target.value })}
              />
              <AmountField
                label={t("inspectEvery")}
                value={selected.inspectionIntervalHours}
                onChange={(v) => update(selected.id, { inspectionIntervalHours: v })}
                placeholder="25"
              />
              <Input
                label={t("lastInspected")}
                type="date"
                value={selected.lastInspectedAt ?? ""}
                // The interval restarts from today's hours, as the wrench does.
                onChange={(e) =>
                  e.target.value
                    ? markInspected(selected.id, e.target.value)
                    : update(selected.id, { lastInspectedAt: undefined, hoursAtLastInspection: undefined })
                }
              />
              <AmountField
                label={t("totalFlightHours")}
                value={selected.totalFlightHours ?? 0}
                onChange={(v) => update(selected.id, { totalFlightHours: v ?? 0 })}
              />
              <AmountField
                label={t("totalFlights")}
                whole
                value={selected.totalFlights ?? 0}
                onChange={(v) => update(selected.id, { totalFlights: v ?? 0 })}
              />
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pending !== null}
        onConfirm={confirmPending}
        onCancel={() => setPending(null)}
        title={pending?.kind === "retire" ? t("retireTitle") : t("deleteTitle")}
        message={pending?.kind === "retire" ? t("retireMessage") : t("deleteMessage")}
        confirmLabel={pending?.kind === "retire" ? t("retire") : t("delete")}
        variant="danger"
      />
    </Card>
  );
}
