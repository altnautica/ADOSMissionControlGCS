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
import { useParamMetadata } from "@/hooks/use-param-metadata";
import type { ParamWords } from "@/lib/fc/param-judgement";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { revealIn } from "@/lib/reveal";
import { cn } from "@/lib/utils";
import { guardLeave } from "@/stores/dirty-panels-store";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { changesParamList } from "@/stores/param-list-cache";
import { FcGroups, FcPage, FIELD_GRID, NothingHere, WhileLoading } from "./FcPage";
import { ArmedFields } from "./ArmedFields";
import { FieldRow } from "./FieldRow";
import { FieldTable } from "./FieldTable";
import { useFcNavStore } from "./nav-store";
import { blockingProblem, pageProblems, usePageChecks, type PageChecks } from "./page-checks";
import type { PageModel } from "./page-model";
import type { FcFieldSpec, FcPageSpec, FcTableSpec, FcValues, FcVehicle } from "./page-spec";
import { resolvePage, type PageGroup, type PageVehicle } from "./resolve-page";
import { labelsOffCard, shownNumber, withDistinctLabels, type PageField } from "./use-page-fields";
import { useParamPage } from "./use-param-page";
import { tableCell, useSpecFields } from "./use-spec-fields";
import { useSettingsPage } from "./use-settings-page";
import { useGateVehicle, useVehicleParams, type VehicleParams } from "./use-vehicle-params";
import { firmwareFamily } from "./vehicle-gate";

export function FcWorkbenchPage({ spec }: { spec: FcPageSpec }) {
  // The class the vehicle reported: a firmware handler shared by several
  // classes names only one of them.
  const { firmwareType, vehicleClass = null } = useGateVehicle();
  const { metadata, failed: metadataFailed } = useParamMetadata();
  const vehicleParams = useVehicleParams();
  const { names } = vehicleParams;
  const vehicle = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo) ?? null;
  const family = firmwareType && firmwareFamily(firmwareType);
  const finds = spec.groups.some((g) => g.match);

  const groups = useMemo(() => {
    if (!family) return [];
    // iNav's list takes seconds over a slow port; a page that names all its
    // settings asks for just those instead of waiting.
    const has: PageVehicle = { family, vehicleClass, metadata, names: family === "inav" && !finds ? null : names };
    return resolvePage(spec, has);
  }, [spec, family, vehicleClass, metadata, names, finds]);
  const wantedKey = groups.flatMap((g) => g.fields.map((f) => f.param)).join();
  const wanted = useMemo(() => (wantedKey ? wantedKey.split(",") : []), [wantedKey]);

  const fieldAt = useSpecFields(metadata, vehicle);
  const tGroup = useTranslations("fcGroups");
  const words = useCallback((param: string, values: FcValues): ParamWords => {
    const cards = groups.map(({ spec: { title, table }, fields }) => {
      const read = fields.map((f) => fieldAt(f, values, table));
      return { title: tGroup(title), fields: table ? read : withDistinctLabels(read) };
    });
    const field = cards.flatMap((card) => card.fields).find((f) => f.param === param) ?? fieldAt({ param }, values);
    return { label: labelsOffCard(cards).get(param) ?? field.label, show: (value) => shownNumber(field, value) };
  }, [groups, fieldAt, tGroup]);
  const checks = usePageChecks(spec, vehicle, words);

  if (!family) return null;
  const props = { spec, groups, wanted, metadata, metadataFailed, vehicleParams, finds, vehicle, checks };
  return family === "inav" ? <SettingsPage {...props} /> : <ParamPage {...props} />;
}

interface BackedPageProps {
  spec: FcPageSpec;
  groups: PageGroup[];
  wanted: readonly string[];
  metadata: ReadonlyMap<string, ParamMetadata>;
  metadataFailed: boolean;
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

function PageView({ spec, groups, metadataFailed, vehicleParams, finds, vehicle, model }: BackedPageProps & { model: PageModel }) {
  const t = useTranslations("fcWorkbench");
  const tPage = useTranslations("fcPages");
  const tGroup = useTranslations("fcGroups");
  const tParameters = useTranslations("parameters");
  const fieldAt = useSpecFields(model.metadata, vehicle);
  const listing = finds && vehicleParams.status === "loading";
  const pending = listing || (!model.hasLoaded && !model.error);

  const problems = pageProblems(spec, model.values, vehicle);
  // Each parameter a problem is about says so in its own row.
  const reasons = new Map(problems.flatMap((p) => (p.params ?? []).map((param) => [param, tPage(p.key, p.values)] as const)));
  const fieldOf = (f: FcFieldSpec, table?: FcTableSpec): PageField => ({ ...fieldAt(f, model.values, table), problem: reasons.get(f.param) });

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
        .map((f) => fieldOf(f, table));
      return {
        spec: group,
        waiting: listing && group.match !== undefined,
        fields: table ? fields : withDistinctLabels(fields),
      };
    })
    .filter((g) => g.fields.length > 0 || g.waiting);

  // Every change is saved, also one whose row another setting has since hidden.
  const onScreen = new Map(visible.flatMap((g) => g.fields).map((field) => [field.param, field]));
  const labels = labelsOffCard(visible.map((g) => ({ title: tGroup(g.spec.title), fields: g.fields })));
  const items = groups.flatMap((g) => g.fields)
    .filter((f) => model.dirty.has(f.param))
    .map((f) => {
      const field = onScreen.get(f.param) ?? fieldOf(f);
      const before = model.previous(field.param);
      return {
        id: field.param,
        label: labels.get(field.param) ?? field.label,
        before: before === undefined ? "—" : field.format(before),
        after: field.format(model.values.get(field.param)!),
      };
    });

  const problem = blockingProblem(problems, model.dirty);
  const inColumns = visible.filter((g) => !g.spec.table && !g.spec.body);
  const wide = visible.filter((g) => (g.spec.table || g.spec.body) && !needsPageWidth(g.spec));
  const widest = visible.filter((g) => needsPageWidth(g.spec));
  const card = (g: (typeof visible)[number]) => (
    <GroupCard key={g.spec.id} page={spec.id} group={g.spec} fields={g.fields} waiting={g.waiting} model={model} />
  );

  const listFailed = finds && vehicleParams.status === "failed";
  const error = model.error ?? (listFailed ? t("listIncomplete") : null);
  const Visual = spec.visual;
  const draws = Visual && visible.length > 0 && (!spec.visualWhen || spec.visualWhen(model.values));
  const Tools = spec.tools;
  const Actions = spec.actions;
  const content = useFocusedField(spec.id, model.hasLoaded && !listing);
  const refresh = () => {
    if (listFailed) vehicleParams.retry();
    // A feature switched on or off, or a restart, may have changed which
    // parameters there are, so the list comes before their values.
    void vehicleParams.refresh().then(model.refresh);
  };
  // A tool or a profile changed what the vehicle holds; what is staged here is asked about first.
  const reload = () => guardLeave(refresh);
  // A switch on this page was written since the list was read: the rows it brings are not here yet.
  const offersMore = vehicleParams.stale && !vehicleParams.refreshing && !model.saving && model.dirty.size === 0
    && groups.some((g) => g.fields.some((f) => changesParamList(f.param)));
  return (
    <FcPage
      id={spec.id}
      title={tPage(spec.title)}
      help={tPage(spec.help)}
      actions={Actions && <Actions reload={reload} />}
      loading={model.loading || listing || vehicleParams.refreshing}
      error={error}
      onRefresh={refresh}
      visual={draws ? <Visual values={model.values} dirty={model.dirty} set={model.set} /> : undefined}
      below={widest.length > 0 ? widest.map(card) : undefined}
      changes={{ count: model.dirty.size, items, save: model.save, discard: model.discard, saving: model.saving, blocked: problem ? tPage(problem.key, problem.values) : undefined }}
    >
      <div ref={content} className="flex min-w-0 flex-1 flex-col gap-3">
        {metadataFailed && <p role="status" className="text-xs text-status-warning">{tParameters("metadataFailed")}</p>}
        {offersMore && (
          <div role="status" className="flex items-center gap-2 rounded-md bg-accent-primary/10 px-3 py-1.5 text-xs text-text-secondary">
            <span className="mr-auto min-w-0">{t("otherSettingsNow")}</span>
            <Button variant="secondary" size="sm" onClick={refresh}>{t("readThem")}</Button>
          </div>
        )}
        {visible.length === 0 ? (
          !error && <NothingHere />
        ) : (
          <>
            {inColumns.length > 0 && <FcGroups count={inColumns.length}>{inColumns.map(card)}</FcGroups>}
            {wide.map(card)}
            {Tools && <Tools values={model.values} dirty={model.dirty} set={model.set} settledAt={model.settledAt} reload={reload} />}
          </>
        )}
      </div>
    </FcPage>
  );
}

/** Beside a drawing there is room for a table of about five columns, fewer when they hold long names. */
const needsPageWidth = ({ table }: PageGroup["spec"]) => table !== undefined && (table.wide === true || table.columns.length > 5);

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
        {Body && <WhileLoading><Body values={model.values} dirty={model.dirty} set={model.set} /></WhileLoading>}
        {group.table && <ArmedFields fields={fields}><FieldTable table={group.table} fields={fields} model={model} /></ArmedFields>}
      </Card>
    );
  }

  const advanced = fields.filter((f) => f.advanced);
  // Folding every field of a group away would leave an empty card.
  const folds = advanced.length > 0 && advanced.length < fields.length;
  const basic = folds ? fields.filter((f) => !f.advanced) : fields;
  const open = opened || advanced.some((f) => model.dirty.has(f.param) || f.param === target);
  const rows = (list: PageField[]) => list.map((f) => <FieldRow key={f.param} field={f} model={model} />);
  // A slider takes the whole row; the card's other controls stay in line with it.
  const grid = fields.some((f) => f.kind === "slider") ? "flex flex-col" : FIELD_GRID;

  return (
    <Card title={tGroup(group.title)} help={group.help && tGroup(group.help)} className="h-auto">
      <ArmedFields fields={open ? fields : basic}>
        <div className={grid}>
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
            {open && <div className={grid}>{rows(advanced)}</div>}
          </>
        )}
      </ArmedFields>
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
