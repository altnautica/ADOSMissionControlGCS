"use client";

/**
 * @module fc/workbench/FcPage
 * @description The shell of every configuration page: title, refresh, a
 * drawing beside the controls where there is room, and the change bar. It
 * takes the whole width it is given. A page with its own protocol puts its
 * controls in here; a page of parameters is an `FcWorkbenchPage`.
 * @license GPL-3.0-only
 */

import { Children, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { cn } from "@/lib/utils";
import { guardLeave } from "@/stores/dirty-panels-store";
import { useUiStore } from "@/stores/ui-store";
import { SaveQuestionDialog } from "../shared/SaveQuestionDialog";
import { ChangeBar, type PageChanges } from "./ChangeBar";

interface FcPageProps {
  /** Registry id; remembers the scroll position. */
  id: string;
  title: string;
  /** One or two sentences behind the info icon. */
  help?: ReactNode;
  /** Right end of the title row: a profile picker, a status chip. */
  actions?: ReactNode;
  /** The drawing. Without one the controls take the full width. */
  visual?: ReactNode;
  children: ReactNode;
  /** What needs the whole page width: a table with many columns, under the drawing and the controls. */
  below?: ReactNode;
  loading?: boolean;
  /** Why the last read did not finish; the page stays, with a way to retry. */
  error?: string | null;
  /** The vehicle does not have what the page is about; said in place of its controls. */
  absent?: boolean;
  /** Reads the page again. Unsaved edits are asked about first. */
  onRefresh?: () => void;
  changes?: PageChanges;
  /** Only shows what the vehicle reports: nothing on it is written, so an armed vehicle needs no notice. */
  readsOnly?: boolean;
}

export function FcPage({ id, title, help, actions, visual, children, below, loading = false, error, absent = false, onRefresh, changes, readsOnly = false }: FcPageProps) {
  const t = useTranslations("fcWorkbench");
  const scrollRef = usePanelScroll(id);
  const { isArmed, lockMessage } = useArmedLock();
  const refresh = onRefresh && (() => guardLeave(onRefresh));
  return (
    // Positioned, so hidden labels inside stay in this scroller instead of stretching the app's shell.
    <div ref={scrollRef} data-fc-page={id} className="@container relative flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex flex-1 flex-col gap-3 p-4">
        <header className="flex min-h-8 items-center gap-2">
          <h1 className="min-w-0 truncate text-base font-semibold text-text-primary">{title}</h1>
          {help && <HelpTip subject={title}>{help}</HelpTip>}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {!absent && actions}
            {refresh && (
              <Button variant="ghost" size="icon" aria-label={t("refresh")} title={t("refresh")} disabled={loading} onClick={refresh}>
                <RefreshCw size={14} className={cn(loading && "animate-spin")} />
              </Button>
            )}
          </div>
        </header>
        {isArmed && !readsOnly && (
          <p className="flex items-center gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
            <ShieldAlert size={14} className="shrink-0" aria-hidden />
            {lockMessage}
          </p>
        )}
        {error && !loading && !absent && (
          <div role="alert" className="flex items-center gap-2 rounded-md bg-status-error/10 px-3 py-1.5 text-xs text-status-error">
            <CircleAlert size={14} className="shrink-0" aria-hidden />
            <span className="mr-auto min-w-0 break-words">{error}</span>
            {refresh && <Button variant="secondary" size="sm" onClick={refresh}>{t("retry")}</Button>}
          </div>
        )}
        {absent ? <NothingHere /> : (
          <div className={visual ? cn("grid content-start gap-3 @min-[980px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]", !below && "flex-1") : "flex flex-1 flex-col"}>
            {visual && (
              <div className="min-w-0">
                {/* A drawing needs the height for its text; a list (`data-list`) is as tall as its rows. */}
                <Card
                  className="h-auto! max-h-[420px] min-h-[320px] has-[[data-list]]:min-h-0 @min-[980px]:sticky @min-[980px]:top-4 @min-[980px]:aspect-[4/3] @min-[980px]:max-h-[70dvh] @min-[980px]:w-full @min-[980px]:has-[[data-list]]:aspect-auto"
                  bodyClassName="grid overflow-hidden @min-[980px]:overflow-y-auto"
                >
                  <WhileLoading>{visual}</WhileLoading>
                </Card>
              </div>
            )}
            {/* The same element with and without a drawing, so the controls keep focus and state when an edit brings it. */}
            <div className={cn("@container min-w-0", !visual && "flex flex-1 flex-col")}>{children}</div>
          </div>
        )}
        {below && !absent && <div className="flex flex-col gap-3">{below}</div>}
      </div>
      <ChangeBar changes={changes} />
      <SaveQuestionDialog />
    </div>
  );
}

/** In place of a page's controls when the vehicle has none of them. */
export function NothingHere() {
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

const COLUMNS = [
  "",
  "@min-[760px]:columns-2",
  "@min-[760px]:columns-2 @min-[1140px]:columns-3",
] as const;

/**
 * Cards packed into as many columns as the space holds. It never opens more
 * columns than there are cards, so a page with one group stays full width.
 */
export function FcGroups({ count, children }: { count: number; children: ReactNode }) {
  // Padding, not a margin: a margin at the foot of a column is dropped, and
  // columns of unequal cards would lose their gap. The last one is taken back,
  // so the gap under the group is its parent's.
  return (
    <div className={cn("-mb-3 columns-1 gap-3", COLUMNS[Math.min(count, 3) - 1])}>
      {Children.toArray(children).map((card, i) => <div key={i} className="break-inside-avoid pb-3 empty:hidden">{card}</div>)}
    </div>
  );
}

/** A soft block in place of a drawing or a card's content until its code is there. */
export function WhileLoading({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <div aria-hidden className="hidden min-h-24 animate-pulse rounded-md bg-bg-tertiary/50 only:block" />
    </>
  );
}

/** Field rows that flow side by side when their card is wide. */
export const FIELD_GRID = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-x-8";
