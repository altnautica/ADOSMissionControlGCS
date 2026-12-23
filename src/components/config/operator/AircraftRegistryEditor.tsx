"use client";

/**
 * Aircraft registry editor — table of all known aircraft + per-row edit form.
 *
 * Reads from {@link useAircraftRegistryStore}. Aircraft are auto-seeded by
 * the flight lifecycle at the first arm, but can also be manually added here
 * for off-platform / pre-existing fleet entries.
 *
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Plus, Trash2 } from "lucide-react";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import { LinkedControllerSelect } from "./LinkedControllerSelect";
import { AmountField, OpenRecordButton } from "./registry-fields";
import type { AircraftRecord, VehicleType, AircraftCategory } from "@/lib/types/operator";

const VEHICLE_TYPES: VehicleType[] = ["copter", "plane", "vtol", "rover", "sub"];
const CATEGORIES: AircraftCategory[] = ["nano", "micro", "small", "medium", "large"];

export function AircraftRegistryEditor() {
  const t = useTranslations("operatorRegistry.aircraft");
  const aircraftMap = useAircraftRegistryStore((s) => s.aircraft);
  const upsert = useAircraftRegistryStore((s) => s.upsert);
  const update = useAircraftRegistryStore((s) => s.update);
  const remove = useAircraftRegistryStore((s) => s.remove);

  const aircraft = Object.values(aircraftMap);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const selected = selectedId ? aircraftMap[selectedId] : undefined;

  const vehicleOptions = VEHICLE_TYPES.map((value) => ({ value, label: t(`vehicleType.${value}`) }));
  const categoryOptions = CATEGORIES.map((value) => ({ value, label: t(`category.${value}`) }));

  const handleAdd = () => {
    const id = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fresh: AircraftRecord = {
      id,
      name: t("newName"),
      totalFlightHours: 0,
      totalFlights: 0,
    };
    upsert(fresh);
    setSelectedId(id);
  };

  const confirmDelete = () => {
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    if (!id) return;
    remove(id);
    if (selectedId === id) setSelectedId(null);
  };

  return (
    <Card title={t("title")}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-2xs text-text-secondary">
            {t("registeredCount", { count: aircraft.length })}
          </span>
          <Button variant="secondary" size="sm" icon={<Plus size={12} />} onClick={handleAdd}>
            {t("add")}
          </Button>
        </div>

        {aircraft.length === 0 ? (
          <p className="text-2xs text-text-tertiary">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border-default">
                  <th className="px-2 py-1.5 text-left text-2xs font-medium text-text-tertiary">{t("colName")}</th>
                  <th className="px-2 py-1.5 text-left text-2xs font-medium text-text-tertiary">{t("colReg")}</th>
                  <th className="px-2 py-1.5 text-left text-2xs font-medium text-text-tertiary">{t("colType")}</th>
                  <th className="px-2 py-1.5 text-right text-2xs font-medium text-text-tertiary">{t("colHours")}</th>
                  <th className="px-2 py-1.5 text-right text-2xs font-medium text-text-tertiary">{t("colFlights")}</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {aircraft.map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => setSelectedId(a.id)}
                    className={`border-b border-border-default cursor-pointer hover:bg-bg-tertiary ${
                      selectedId === a.id ? "bg-accent-primary/10" : ""
                    }`}
                  >
                    <td className="px-2 py-1.5">
                      <OpenRecordButton name={a.name} open={selectedId === a.id} onOpen={() => setSelectedId(a.id)} />
                    </td>
                    <td className="px-2 py-1.5 text-text-primary font-mono">{a.registrationNumber ?? "—"}</td>
                    <td className="px-2 py-1.5 text-text-secondary">
                      {a.vehicleType ? t(`vehicleType.${a.vehicleType}`) : "—"}
                    </td>
                    <td className="px-2 py-1.5 text-text-primary font-mono text-right tabular-nums">
                      {(a.totalFlightHours ?? 0).toFixed(2)}
                    </td>
                    <td className="px-2 py-1.5 text-text-primary font-mono text-right tabular-nums">
                      {a.totalFlights ?? 0}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingDeleteId(a.id);
                        }}
                        className="ml-auto flex size-7 cursor-pointer items-center justify-center rounded-md text-text-tertiary hover:text-status-error transition-colors focus-ring pointer-coarse:size-12"
                        aria-label={t("deleteNamed", { name: a.name })}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selected && (
          <div key={selected.id} className="rounded-md bg-bg-tertiary/50 p-3">
            <h4 className="mb-2 text-xs font-medium text-text-primary">
              {selected.name}
            </h4>
            <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))]">
              <Input
                label={t("name")}
                value={selected.name}
                onChange={(e) => update(selected.id, { name: e.target.value })}
              />
              <Input
                label={t("registration")}
                value={selected.registrationNumber ?? ""}
                onChange={(e) => update(selected.id, { registrationNumber: e.target.value })}
                placeholder={t("registrationPlaceholder")}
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
                value={selected.serialNumber ?? ""}
                onChange={(e) => update(selected.id, { serialNumber: e.target.value })}
              />
              <Input
                label={t("remoteIdSerial")}
                value={selected.remoteIdSerial ?? ""}
                onChange={(e) => update(selected.id, { remoteIdSerial: e.target.value })}
              />
              <Select
                label={t("vehicleTypeLabel")}
                value={selected.vehicleType ?? ""}
                placeholder={t("notSet")}
                onChange={(v) => update(selected.id, { vehicleType: v as VehicleType })}
                options={vehicleOptions}
              />
              <Select
                label={t("categoryLabel")}
                value={selected.category ?? ""}
                placeholder={t("notSet")}
                onChange={(v) => update(selected.id, { category: v as AircraftCategory })}
                options={categoryOptions}
              />
              <AmountField
                label={t("mtomKg")}
                value={selected.mtomKg}
                onChange={(v) => update(selected.id, { mtomKg: v })}
              />
              <Input
                label={t("airworthinessCert")}
                value={selected.airworthinessCertNumber ?? ""}
                onChange={(e) => update(selected.id, { airworthinessCertNumber: e.target.value })}
              />
              <Input
                label={t("airworthinessExpiry")}
                type="date"
                value={selected.airworthinessExpiry ?? ""}
                onChange={(e) => update(selected.id, { airworthinessExpiry: e.target.value })}
              />
              <Input
                label={t("lastMaintenance")}
                type="date"
                value={selected.lastMaintenanceDate ?? ""}
                onChange={(e) => update(selected.id, { lastMaintenanceDate: e.target.value })}
              />
              <LinkedControllerSelect aircraft={selected} />
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingDeleteId !== null}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
        title={t("deleteTitle")}
        message={t("deleteMessage")}
        confirmLabel={t("delete")}
        variant="danger"
      />
    </Card>
  );
}
