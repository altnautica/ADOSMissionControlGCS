"use client";

/**
 * @module node-detail/agent/AgentTab
 * @description The Agent page: a two-pane surface (ONE sectioned secondary
 * sidebar + the active sub-page) that collapses every companion-computer
 * surface and every node configuration page behind one node-detail tab. For a
 * drone with no companion paired it renders the onboarding showcase instead of
 * the sidebar. The active sub-page is remembered per node and can be deep-linked
 * via the panel's pendingAgentPanel handoff.
 *
 * The configuration pages used to hang off a `settings` sub-page that carried a
 * third sidebar of its own. They are hoisted into this one, so this component
 * now owns what that host owned: the single `useNodeConfig()` call feeding every
 * config page and its availability gate, the transport banners — scoped to the
 * pages that actually read the config — and the per-node key that stops one
 * node's unsaved field draft from being applied to another.
 * @license GPL-3.0-only
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslations } from "next-intl";
import { useUiStore } from "@/stores/ui-store";
import { useUiPrefsStore } from "@/stores/ui-prefs-store";
import { guardLeave } from "@/stores/dirty-panels-store";
import { Page } from "@/components/ui/page";
import { InfoNote } from "@/components/command/settings/Section";
import { RestartBanner } from "@/components/command/settings/RestartBanner";
import { SettingsForm } from "@/components/command/settings/SettingsForm";
import { useNodeConfig } from "@/components/command/settings/use-node-config";
import { useNodeHostKind } from "@/components/command/settings/use-node-host";
import type { SearchItem } from "@/lib/search-items";
import { useStableRelayReach } from "@/hooks/use-stable-relay-reach";
import { focusPluginSetting, useNodeSettingsIndex } from "@/lib/plugins/parameters/node-settings-index";
import type { SettingFocus, SettingsPageContext } from "@/components/command/settings/settings-nav";
import type { SurfaceContext } from "../surface-types";
import { surfaceNodeDeviceId } from "../surface-types";
import { AgentSearch } from "./AgentSearch";
import { buildAgentSearchIndex, EXTENSION_RESULT } from "./agent-search-index";
import { useRevealSetting } from "./use-reveal-setting";
import { NodeSubNav, type SubNavSection } from "./NodeSubNav";
import { AgentShowcase } from "./AgentShowcase";
import { resolveAgentNav, resolveSubpage, subpageLabelKey } from "./agent-nav-sections";
import { SurfaceErrorBoundary, SurfaceBody } from "../SurfaceErrorBoundary";
import { SegmentedPane } from "../SegmentedPane";
import { useDemoMode } from "@/hooks/use-demo-mode";

const DEFAULT_PANEL = "system";

/**
 * The config-transport banner: no path to the node, or a read that failed (a
 * first read in flight shows as placeholders in the fields). Rendered only above a page that reads the node config —
 * "Could not read the node configuration" over Health, Logs, Wi-Fi or Operating
 * region would be a false alarm about a document those pages never open.
 */
function ConfigBanner({ readOnly, failed }: { readOnly: boolean; failed: boolean }) {
  const t = useTranslations("nodeSettings");
  if (readOnly) return <InfoNote>{t("readOnlyNoAgent")}</InfoNote>;
  if (failed) {
    return (
      <div role="alert" className="rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
        {t("loadFailed")}
      </div>
    );
  }
  return null;
}

export function AgentTab({ ctx }: { ctx: SurfaceContext }) {
  const t = useTranslations("nodeSettings");
  const tRoot = useTranslations();
  const pendingAgentPanel = useUiStore((s) => s.pendingAgentPanel);
  const setPendingAgentPanel = useUiStore((s) => s.setPendingAgentPanel);
  // The node this page is rendered FOR — direct reach when the GCS has it,
  // else the relayed drone's own peer id. Passed explicitly so the config
  // surface can never read or write the previously focused node: the singleton
  // connection store lags this render (focus is applied asynchronously, and a
  // failed connect or a node with no LAN credentials leaves the prior client
  // attached).
  const nodeDeviceId = surfaceNodeDeviceId(ctx);
  // `ctx.relayReach` is re-minted every render; the pages that resolve their
  // own transport from it need a stable reference or their effects re-fire on
  // every parent render.
  const relayReach = useStableRelayReach(ctx.relayReach);
  const nodeConfig = useNodeConfig(nodeDeviceId, relayReach);
  const { config, readOnly, error, setValue, schema } = nodeConfig;
  /** The setting a search result named, until another page is opened. */
  const [focus, setFocus] = useState<SettingFocus | null>(null);

  const [active, setActive] = useState(
    () =>
      useUiPrefsStore.getState().getLastAgentPanel(ctx.droneId) ?? DEFAULT_PANEL,
  );
  // Reseed on a node switch. The panel is not remounted per node, so a
  // mount-only initializer kept node A's sub-page on node B and the persist
  // effect then wrote it into B's record.
  const seededForNode = useRef(ctx.droneId);
  if (seededForNode.current !== ctx.droneId) {
    seededForNode.current = ctx.droneId;
    setActive(
      useUiPrefsStore.getState().getLastAgentPanel(ctx.droneId) ??
        DEFAULT_PANEL,
    );
    setFocus(null);
  }

  const profile = ctx.drone.profile ?? "drone";
  const demoMode = useDemoMode();
  const hostKind = useNodeHostKind(nodeDeviceId);
  const settingsCtx: SettingsPageContext = useMemo(
    () => ({
      droneId: ctx.droneId,
      nodeDeviceId,
      relayReach,
      profile,
      hostKind,
      config,
      readOnly,
      setValue,
      demoMode,
      focus,
    }),
    [
      ctx.droneId,
      nodeDeviceId,
      relayReach,
      profile,
      hostKind,
      config,
      readOnly,
      setValue,
      demoMode,
      focus,
    ],
  );

  const nav = useMemo(
    () => resolveAgentNav(ctx, settingsCtx, ctx.pluginAgentPages),
    [ctx, settingsCtx],
  );
  const { sections, entries } = nav;
  // A persisted or deep-linked id that this node does not offer (a page whose
  // gate closed, or one renamed out from under the stored value) falls back to
  // the first visible entry rather than rendering an empty pane.
  //
  // A retired "…-config" id resolves to the live page that absorbed it, with
  // the Setup segment named — so a deep link to the old page lands on the
  // half the operator asked for. When this node has no such live page the
  // configuration page is its own row, and the id selects it directly.
  const requested = resolveSubpage(active, entries);
  const activeItem =
    entries.find((e) => e.id === requested.id) ?? entries[0];
  const activeId = activeItem?.id ?? DEFAULT_PANEL;
  // The fallback fired: the operator asked for a page this node does not
  // offer. Saying so is the difference between "the vision page is empty" and
  // "you are reading the Health page".
  const requestedMissing = entries.length > 0 && activeId !== requested.id;

  // Every way to another sub-page asks about unsaved edits first. A row that
  // belongs to a top-level tab opens that tab.
  const openPage = useCallback(
    (id: string, setting: string | null = null) => {
      const tab = sections.flatMap((s) => s.items).find((e) => e.id === id)?.opensTab;
      const show = () => {
        if (tab) useUiStore.getState().setPendingDetailTab(tab);
        else {
          setActive(id);
          setFocus(setting === null ? null : { key: setting });
        }
      };
      // A setting on the page that is already open leaves nothing behind.
      if (setting !== null && id === active) show();
      else guardLeave(show);
    },
    [sections, active],
  );
  const panelRef = useRef<HTMLDivElement>(null);
  useRevealSetting(panelRef, focus);

  const extensionSettings = useNodeSettingsIndex(nodeDeviceId ?? undefined);
  const searchIndex = useCallback(
    () => buildAgentSearchIndex(nav, schema, extensionSettings, tRoot),
    [nav, schema, extensionSettings, tRoot],
  );
  const openResult = (item: SearchItem) => {
    if (!item.page.startsWith(EXTENSION_RESULT)) return openPage(item.page, item.param ?? null);
    if (item.param) focusPluginSetting(item.page.slice(EXTENSION_RESULT.length), item.param);
    openPage("plugins");
  };

  // Consume a deep-link handoff (a persisted or Cmd+K jump to a now-nested id).
  useEffect(() => {
    if (pendingAgentPanel) {
      openPage(pendingAgentPanel);
      setPendingAgentPanel(null);
    }
  }, [pendingAgentPanel, setPendingAgentPanel, openPage]);

  // Remember the last sub-page per node so re-opening the Agent page returns
  // to it — but only when the node actually offered it. Writing the FALLBACK
  // id here is what destroyed the remembered position whenever a gate closed
  // transiently: an extension page disabled while parked on it rewrote the
  // record to Health, and enabling it again did not restore it.
  useEffect(() => {
    if (requestedMissing) return;
    useUiPrefsStore.getState().setLastAgentPanel(ctx.droneId, activeId);
  }, [ctx.droneId, activeId, requestedMissing]);

  const subNavSections: SubNavSection[] = useMemo(
    () =>
      sections.map((section) => ({
        key: section.key,
        label: tRoot(section.labelKey),
        items: section.items.map((entry) => ({
          id: entry.id,
          label: entry.label ?? tRoot(entry.labelKey),
          icon: entry.icon,
          external: entry.opensTab !== undefined,
        })),
      })),
    [sections, tRoot],
  );

  // A drone with no companion the GCS can reach: sell what an onboard computer
  // unlocks rather than showing a near-empty page. A drone reached through its
  // ground station's relay-proxy DOES have one, and every sub-page below reads
  // it over that lane, so it must not land here.
  //
  // Logs are the one sub-page that works without a companion (they read the
  // GCS history store), and the row menu offers "View logs" on every profile.
  // The pending-panel effect above has already consumed and cleared the
  // request by the time this branch runs, so the showcase has to honour it —
  // otherwise a deep link to Logs lands on a "pair a computer" upsell and the
  // request is silently discarded.
  const noCompanion =
    profile === "drone" && ctx.agentDeviceId === null && ctx.relayReach === null;
  if (noCompanion) {
    return (
      <AgentShowcase droneId={ctx.droneId} initialShowLogs={active === "logs"} />
    );
  }

  // The scrolling pane, title, banners and change bar every configuration page
  // renders inside. Shared by a standalone config row and by the Setup segment
  // of a merged subsystem. Keyed by node and page, so an unsaved value typed
  // for one node can never show over another or be written to it.
  const configChrome = (pane: {
    labelKey: string;
    label?: string;
    helpKey?: string;
    readsConfig: boolean;
    render: () => ReactNode;
  }) => (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <SettingsForm
        key={`${ctx.droneId}:${activeId}`}
        panelId={`node-settings:${ctx.droneId}`}
        node={nodeConfig}
      >
        <Page
          variant="wide"
          title={pane.label ?? tRoot(pane.labelKey)}
          help={
            <>
              {pane.helpKey && <p className="mb-1.5">{tRoot(pane.helpKey)}</p>}
              <p>{ctx.relayReach !== null ? t("subtitleRelayed") : t("subtitle")}</p>
            </>
          }
        >
          {pane.readsConfig && <ConfigBanner readOnly={readOnly} failed={error !== null} />}
          <RestartBanner nodeId={ctx.droneId} nodeDeviceId={nodeDeviceId} />
          <SurfaceBody render={pane.render} />
        </Page>
      </SettingsForm>
    </div>
  );

  const missingLabelKey = subpageLabelKey(active);

  return (
    <div className="flex-1 flex min-h-0 min-w-0 overflow-clip">
      <NodeSubNav
        title={tRoot("dronePanel.agent")}
        sections={subNavSections}
        activeId={activeId}
        onSelect={openPage}
        search={(menu) => <AgentSearch items={searchIndex} onOpen={openResult}>{menu}</AgentSearch>}
      />
      <div
        ref={panelRef}
        id="node-subnav-panel"
        tabIndex={-1}
        className="flex-1 min-w-0 min-h-0 overflow-clip flex flex-col"
      >
        {requestedMissing && (
          <div className="m-3" role="status">
            <InfoNote>
              {missingLabelKey
                ? t("pageUnavailableHere", { page: tRoot(missingLabelKey) })
                : t("pageUnavailable")}
            </InfoNote>
          </div>
        )}
        {/* One boundary per SUB-PAGE, keyed by its id — not one around the
            whole Agent page. A single outer boundary made the sidebar a child
            of the thing that threw, so any render error in one page replaced
            the entire configuration surface (navigation included) with a
            generic card, leaving no way to reach a working page, and "Try
            again" re-mounted the same failing page forever. Keying by id also
            clears the caught error the moment the operator picks another
            page. */}
        <SurfaceErrorBoundary
          key={activeId}
          message={tRoot("dronePanel.surfaceError")}
          retryLabel={tRoot("dronePanel.surfaceErrorRetry")}
        >
          {activeItem?.setup ? (
            // A merged subsystem: one row, two segments. Keyed by the
            // requested segment so a deep link to the retired "…-config" id
            // opens on Setup rather than the live view beside it.
            <SegmentedPane
              key={`${activeId}:${requested.segment}`}
              ariaLabel={activeItem.label ?? tRoot(activeItem.labelKey)}
              initialId={requested.segment}
              segments={[
                {
                  id: "live",
                  label: t("segmentLive"),
                  render: () => <SurfaceBody render={activeItem.render} />,
                },
                {
                  id: "setup",
                  label: t("segmentSetup"),
                  render: () => configChrome(activeItem.setup!),
                },
              ]}
            />
          ) : activeItem?.isConfigPage ? (
            configChrome(activeItem)
          ) : activeItem ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <SurfaceBody render={activeItem.render} />
            </div>
          ) : null}
        </SurfaceErrorBoundary>
      </div>
    </div>
  );
}
