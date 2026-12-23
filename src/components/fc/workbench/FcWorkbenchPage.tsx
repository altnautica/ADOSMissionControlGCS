"use client";

/**
 * @module fc/workbench/FcWorkbenchPage
 * @description Renders a page spec for the connected vehicle: reads its
 * parameters, lays the groups out beside the drawing and saves what changed.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { revealIn } from "@/lib/reveal";
import { cn } from "@/lib/utils";
import { guardLeave } from "@/stores/dirty-panels-store";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { useUiStore } from "@/stores/ui-store";
import { FcGroups, FcPage, FIELD_GRID } from "./FcPage";
import { FieldRow } from "./FieldRow";
import { FieldTable, tableCell } from "./FieldTable";
import { useFcNavStore } from "./nav-store";
import { blockingProblem, pageProblems, usePageChecks, type PageChecks } from "./page-checks";
import type { PageModel } from "./page-model";
import type { FcFieldSpec, FcPageSpec, FcTableSpec, FcVehicle } from "./page-spec";
import { resolvePage, type PageGroup, type PageVehicle } from "./resolve-page";
import { usePageFields, withDistinctLabels, type PageField } from "./use-page-fields";
import { useParamPage } from "./use-param-page";
import { useSettingsPage } from "./use-settings-page";
import { useGateVehicle, useVehicleParams, type VehicleParams } from "./use-vehicle-params";
import { firmwareFamily } from "./vehicle-gate";

export function FcWorkbenchPage({ spec }: { spec: FcPageSpec }) {
  // The class the vehicle reported: a firmware handler shared by several
  // classes names only one of them.
  const { firmwareType, vehicleClass = null } = useGateVehicle();
  const metadata = useParamMetadataMap();
  const vehicleParams = useVehicleParams();
  const { values: known } = vehicleParams;
  const vehicle = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo) ?? null;
  const checks = usePageChecks(spec, vehicle);
  const family = firmwareType && firmwareFamily(firmwareType);
  const finds = spec.groups.some((g) => g.match);

  // Which names exist does not change with a value, so a write keeps them.
  const names = useMemo(() => (known ? new Set(known.keys()) : null), [known]);
  const nameKey = names ? [...names].join() : "";
  const groups = useMemo(() => {
    if (!family) return [];
    // iNav's list takes seconds over a slow port; a page that names all its
    // settings asks for just those instead of waiting.
    const has: PageVehicle = { family, vehicleClass, metadata, names: family === "inav" && !finds ? null : names };
    return resolvePage(spec, has);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- names is compared by content
  }, [spec, family, vehicleClass, metadata, nameKey, finds]);
  const wantedKey = groups.flatMap((g) => g.fields.map((f) => f.param)).join();
  const wanted = useMemo(() => (wantedKey ? wantedKey.split(",") : []), [wantedKey]);

  if (!family) return null;
  const props = { spec, groups, wanted, metadata, vehicleParams, finds, vehicle, checks };
  return family === "inav" ? <SettingsPage {...props} /> : <ParamPage {...props} />;
}

interface BackedPageProps {
  spec: FcPageSpec;
  groups: PageGroup[];
  wanted: readonly string[];
  metadata: ReadonlyMap<string, ParamMetadata>;
  vehicleParams: VehicleParams;
  finds: boolean;
  vehicle: FcVehicle;
  checks: PageChecks;
}

function ParamPage(props: BackedPageProps) {
  const { spec, wanted, vehicleParams, metadata, checks } = props;
  const model = useParamPage({ pageId: spec.id, params: wanted, known: vehicleParams.values, metadata, checks });
  return <PageView {...props} model={model} />;
}

function SettingsPage(props: BackedPageProps) {
  const { spec, wanted, vehicleParams, metadata, checks, finds } = props;
  const model = useSettingsPage({ pageId: spec.id, params: wanted, known: finds ? vehicleParams.values : null, metadata, checks });
  return <PageView {...props} model={model} />;
}

function PageView({ spec, groups, vehicleParams, finds, vehicle, model }: BackedPageProps & { model: PageModel }) {
  const t = useTranslations("fcWorkbench");
  const tPage = useTranslations("fcPages");
  const tField = useTranslations("fcFields");
  const describe = usePageFields(model.metadata);
  const listing = finds && vehicleParams.status === "loading";
  const pending = listing || (!model.hasLoaded && !model.error);

  const problems = pageProblems(spec, model.values, vehicle);
  // Each parameter a problem is about says so in its own row.
  const reasons = new Map(problems.flatMap((p) => (p.params ?? []).map((param) => [param, tPage(p.key, p.values)] as const)));
  const fieldOf = (f: FcFieldSpec): PageField => ({
    ...describe(f.reads ? { ...f, ...f.reads(model.values, vehicle) } : f, model.values.get(f.param)),
    problem: reasons.get(f.param),
  });

  /** A cell's own name, for its control and for Review: "Output 3 minimum". */
  const named = (table: FcTableSpec, field: PageField): PageField => {
    const cell = tableCell(table, field.param);
    const column = table.columns.find((c) => c.col === cell?.col);
    return cell && column ? { ...field, label: `${tField(table.row, { n: cell.row })} ${tField(column.label)}` } : field;
  };

  // A field with no value stays while it may still arrive or failed to; one
  // the vehicle does not have is left out.
  const shown = (field: FcFieldSpec) =>
    (model.values.has(field.param) || pending || model.isUnread(field.param)) &&
    (!field.showWhen || field.showWhen(model.values, vehicle));
  const visible = groups
    .filter((g) => !g.spec.showWhen || g.spec.showWhen(model.values))
    .map(({ spec: group, fields: all }) => {
      const { table } = group;
      const used = table?.rows?.(model.values) ?? Infinity;
      const fields = all.filter((f) => shown(f) && (!table || (tableCell(table, f.param)?.row ?? Infinity) <= used))
        .map(fieldOf);
      return {
        spec: group,
        waiting: listing && group.match !== undefined,
        fields: table ? fields.map((f) => named(table, f)) : withDistinctLabels(fields),
      };
    })
    .filter((g) => g.fields.length > 0 || g.waiting);

  // Every change is saved, also one whose row another setting has since hidden.
  const onScreen = new Map(visible.flatMap((g) => g.fields).map((field) => [field.param, field]));
  const items = groups.flatMap((g) => g.fields)
    .filter((f) => model.dirty.has(f.param))
    .map((f) => {
      const field = onScreen.get(f.param) ?? fieldOf(f);
      const before = model.previous(field.param);
      return {
        id: field.param,
        label: field.label,
        before: before === undefined ? "—" : field.format(before),
        after: field.format(model.values.get(field.param)!),
      };
    });

  const problem = blockingProblem(problems, model.dirty);
  const inColumns = visible.filter((g) => !g.spec.table && !g.spec.body);
  const wide = visible.filter((g) => (g.spec.table || g.spec.body) && !isManyColumned(g.spec));
  const widest = visible.filter((g) => isManyColumned(g.spec));
  const card = (g: (typeof visible)[number]) => (
    <GroupCard key={g.spec.id} page={spec.id} group={g.spec} fields={g.fields} waiting={g.waiting} model={model} />
  );

  const listFailed = finds && vehicleParams.status === "failed";
  const error = model.error ?? (listFailed ? t("listIncomplete") : null);
  const Visual = spec.visual;
  const Tools = spec.tools;
  const Actions = spec.actions;
  const content = useFocusedField(spec.id, model.hasLoaded && !listing);
  // A tool or a profile changed what the vehicle holds; what is staged here is asked about first.
  const reload = () => guardLeave(model.refresh);

  return (
    <FcPage
      id={spec.id}
      title={tPage(spec.title)}
      help={tPage(spec.help)}
      actions={Actions && <Actions reload={reload} />}
      loading={model.loading || listing}
      error={error}
      onRefresh={() => {
        if (listFailed) vehicleParams.retry();
        model.refresh();
      }}
      visual={Visual && visible.length > 0 ? <Visual values={model.values} dirty={model.dirty} set={model.set} /> : undefined}
      below={widest.length > 0 ? widest.map(card) : undefined}
      changes={{ count: model.dirty.size, items, save: model.save, discard: model.discard, saving: model.saving, blocked: problem ? tPage(problem.key, problem.values) : undefined }}
    >
      <div ref={content} className="contents">
        {visible.length === 0 ? (
          !error && <NothingHere />
        ) : (
          <>
            {inColumns.length > 0 && <FcGroups count={inColumns.length}>{inColumns.map(card)}</FcGroups>}
            {wide.length > 0 && <div className="mb-3 flex flex-col gap-3">{wide.map(card)}</div>}
          </>
        )}
        {Tools && visible.length > 0 && (
          <div className="flex flex-col gap-3">
            <Tools values={model.values} dirty={model.dirty} set={model.set} reload={reload} />
          </div>
        )}
      </div>
    </FcPage>
  );
}

/** Beside a drawing there is room for a table of about five columns. */
const isManyColumned = (group: PageGroup["spec"]) => (group.table?.columns.length ?? 0) > 5;

function NothingHere() {
  const t = useTranslations("fcWorkbench");
  return (
    <div className="m-auto flex flex-col items-center gap-3 py-12 text-center">
      <p className="text-ui text-text-secondary">{t("notOnVehicle")}</p>
      <Button variant="secondary" onClick={() => useUiStore.getState().setPendingDetailTab("parameters")}>
        {t("openParameters")}
      </Button>
    </div>
  );
}

function GroupCard({ page, group, fields, waiting, model }: {
  page: string;
  group: PageGroup["spec"];
  fields: PageField[];
  /** More parameters may turn up once the vehicle's list is in. */
  waiting: boolean;
  model: PageModel;
}) {
  const t = useTranslations("fcWorkbench");
  const tGroup = useTranslations("fcGroups");
  const [opened, setOpened] = useState(false);
  const clearFocus = useFcNavStore((s) => s.clearFocus);
  const target = useFcNavStore((s) => (s.focus?.page === page ? s.focus.param : null));

  const Body = group.body;
  if (Body || group.table) {
    return (
      <Card title={tGroup(group.title)} help={group.help && tGroup(group.help)} className="h-auto">
        {Body && <Body values={model.values} dirty={model.dirty} set={model.set} />}
        {group.table && <FieldTable table={group.table} fields={fields} model={model} />}
      </Card>
    );
  }

  const advanced = fields.filter((f) => f.meta?.advanced);
  // Folding every field of a group away would leave an empty card.
  const folds = advanced.length > 0 && advanced.length < fields.length;
  const basic = folds ? fields.filter((f) => !f.meta?.advanced) : fields;
  const open = opened || advanced.some((f) => model.dirty.has(f.param) || f.param === target);
  const rows = (list: PageField[]) => list.map((f) => <FieldRow key={f.param} field={f} model={model} />);

  return (
    <Card title={tGroup(group.title)} help={group.help && tGroup(group.help)} className="h-auto">
      <div className={FIELD_GRID}>
        {rows(basic)}
        {waiting && ["w-1/2", "w-2/3", "w-2/5", "w-3/5"].map((width) => (
          <div key={width} className="flex min-h-9 items-center justify-between gap-6">
            <span className={cn("h-3 animate-pulse rounded-sm bg-bg-tertiary", width)} />
            <span className="h-7 w-28 animate-pulse rounded-md bg-bg-tertiary" />
          </div>
        ))}
      </div>
      {folds && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setOpened(!open);
              clearFocus();
            }}
            className="-mx-1 mt-1 flex min-h-8 cursor-pointer items-center gap-1.5 self-start rounded-md px-1 text-xs text-text-tertiary transition-colors duration-press hover:text-text-primary focus-ring"
          >
            <ChevronDown size={14} className={cn("transition-transform duration-press", !open && "-rotate-90")} aria-hidden />
            {t("advanced", { count: advanced.length })}
          </button>
          {open && <div className={FIELD_GRID}>{rows(advanced)}</div>}
        </>
      )}
    </Card>
  );
}

/** Brings the field the search asked for into view, once, and marks it. */
function useFocusedField(page: string, ready: boolean) {
  const content = useRef<HTMLDivElement>(null);
  const focus = useFcNavStore((s) => (s.focus?.page === page ? s.focus : null));
  const bring = useCallback((param: string) => {
    const scroller = content.current?.closest<HTMLElement>("[data-fc-page]");
    const row = scroller?.querySelector<HTMLElement>(`[data-param="${CSS.escape(param)}"]`);
    if (!scroller || !row) return;
    revealIn(scroller, row);
    row.querySelector<HTMLElement>("input, [role=switch], [role=combobox]")?.focus({ preventScroll: true });
    row.animate(
      [{ backgroundColor: "color-mix(in srgb, var(--color-accent-primary) 28%, transparent)" }, { backgroundColor: "transparent" }],
      { duration: 1800, easing: "ease-out" },
    );
  }, []);
  useEffect(() => {
    if (!focus || !ready) return;
    // Unfolding the group's advanced fields happens in this render; the row
    // is there on the next frame.
    const frame = requestAnimationFrame(() => bring(focus.param));
    return () => cancelAnimationFrame(frame);
  }, [focus, ready, bring]);
  return content;
}
