"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useTranslations } from "next-intl";
import { useRouter, usePathname } from "next/navigation";
import { Search, LayoutDashboard, Route, History, Settings, Battery, Home, Plug, SlidersHorizontal, Play, Bot, Gauge } from "lucide-react";
import { getFleetDrones, useFleetDrones } from "@/stores/node-registry/use-fleet-drones";
import { useDroneManager } from "@/stores/drone-manager";
import { guardLeave } from "@/stores/dirty-panels-store";
import { useConfigPageCommands } from "./use-config-page-commands";
import { CONFIG_NAV_ITEMS } from "@/components/config/config-nav-items";
import { NodeGlyph } from "@/components/command/nodes/node-glyph";
import { agentEffProfile } from "@/lib/nodes/node-profile";
import { useConnectDialogStore } from "@/stores/connect-dialog-store";
import { useUiStore } from "@/stores/ui-store";
import { useToast } from "@/components/ui/toast";
import { getRegisteredCommands } from "@/lib/command-palette-registry";
import { cn } from "@/lib/utils";
import { knownRemainingPct } from "@/lib/battery";
import { activateBound, buildSkillContext, useSkillRegistry } from "@/lib/skills";
import { skillDisplayLabel } from "@/lib/skills/skill-label";
import { resolveSkillIcon } from "@/lib/skills/skill-icon";
import { RthAllConfirmDialog } from "./rth-all-confirm-dialog";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/lib/command-palette-open";


interface CommandAction {
  id: string;
  label: string;
  category: string;
  /** Second line under the label (a parameter's name and units). */
  detail?: string;
  icon?: React.ReactNode;
  action: () => void;
}

export function CommandPalette() {
  const t = useTranslations("commandPalette");
  const tRoot = useTranslations();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [rthConfirmOpen, setRthConfirmOpen] = useState(false);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const selectedIsDrone = useFleetDrones(
    (drones) => drones.find((d) => d.id === selectedDroneId)?.profile === "drone",
  );
  const paramMeta = useParamMetadataMap();
  const tConfig = useTranslations("configNav");
  const configPages = useConfigPageCommands(open && query !== "" && selectedIsDrone);

  /** Leave for another place, once unsaved edits on this one are settled. */
  const go = (path: string, before?: () => void) =>
    guardLeave(() => {
      before?.();
      router.push(path);
    });
  // Read when the palette renders; a telemetry frame does not re-render it.
  const fleetNodes = open ? getFleetDrones() : [];

  // `/analytics` and `/wizard` had entries here and neither route exists under
  // `src/app`, so two localised palette items navigated straight to a 404 from
  // the app's primary command surface. Removed rather than stubbed: a route
  // that was never built is not a navigation target.
  const actions: CommandAction[] = [
    { id: "nav-dashboard", label: t("goToDashboard"), category: t("navigation"), icon: <LayoutDashboard size={14} />, action: () => go("/") },
    { id: "nav-plan", label: t("goToPlan"), category: t("navigation"), icon: <Route size={14} />, action: () => go("/plan") },
    { id: "nav-simulate", label: t("goToSimulate"), category: t("navigation"), icon: <Play size={14} />, action: () => go("/simulate") },
    { id: "nav-history", label: t("goToHistory"), category: t("navigation"), icon: <History size={14} />, action: () => go("/flight-logs") },
    { id: "nav-mcp", label: t("goToMcp"), category: t("navigation"), icon: <Bot size={14} />, action: () => go("/mcp") },
    { id: "nav-config", label: t("goToConfig"), category: t("navigation"), icon: <Settings size={14} />, action: () => go("/config") },
    // The selected node's Flight tab, embedded in the node detail; the
    // operator takes it full screen from its own top bar. Only a drone has a
    // cockpit, as in the node header.
    ...(selectedIsDrone
      ? [{
          id: "nav-cockpit", label: t("openCockpit"), category: t("navigation"), icon: <Gauge size={14} />,
          action: () => go("/", () => useUiStore.getState().setPendingDetailTab("cockpit")),
        }]
      : []),
    // Listed only for a search: a fleet and every settings page would bury the
    // commands above them.
    ...(query
      ? [
          ...fleetNodes.map((node) => ({
            id: `node-${node.id}`,
            label: node.name,
            category: t("nodes"),
            icon: <NodeGlyph profile={agentEffProfile(node.profile)} size={14} />,
            action: () => guardLeave(() => useDroneManager.getState().selectDrone(node.id, () => router.push("/"))),
          })),
          ...CONFIG_NAV_ITEMS.map((page) => ({
            id: `settings-${page.href}`,
            label: tConfig(page.labelKey),
            category: t("settings"),
            icon: page.icon,
            action: () => go(page.href),
          })),
          ...configPages.map(({ id, label, icon: Icon, open: openPage }) => ({
            id: `setup-${id}`,
            label,
            category: t("setup"),
            icon: <Icon size={14} />,
            action: () => go("/", openPage),
          })),
        ]
      : []),
    {
      id: "cmd-connect", label: t("connectDrone"), category: t("commands"), icon: <Plug size={14} />,
      action: () => useConnectDialogStore.getState().openDialog(),
    },
    {
      // Recalling every drone is one keypress from the palette, so it asks
      // with the same dialog the dashboard's RTH All button uses.
      id: "cmd-rth", label: t("returnToHomeAll"), category: t("commands"), icon: <Home size={14} />,
      action: () => setRthConfirmOpen(true),
    },
    {
      id: "cmd-bat", label: t("checkBattery"), category: t("commands"), icon: <Battery size={14} />,
      action: () => {
        const drones = getFleetDrones();
        if (drones.length === 0) { toast(t("noDronesInFleet")); return; }
        const packs = drones.flatMap((d) => {
          const pct = knownRemainingPct(d.battery?.remaining);
          return pct === null ? [] : [pct];
        });
        if (packs.length === 0) { toast(t("noBatteryData")); return; }
        const avg = Math.round(packs.reduce((sum, pct) => sum + pct, 0) / packs.length);
        toast(t("fleetAvgBattery", { avg, count: packs.length }));
      },
    },
  ];

  // Flight actions for the selected drone come from the skill registry, the
  // same list the cockpit's palette and Skill Bar show. Each runs through the
  // shared `activateBound` pipeline (arm resolves to disarm while armed, pause
  // to resume on a paused mission), so confirm tiers, the pre-flight checklist
  // gate, arm requirements and the disabled-reason toast all apply here too.
  const skillActions: CommandAction[] =
    open && selectedDroneId
      ? useSkillRegistry
          .getState()
          .resolveForDrone(selectedDroneId)
          .filter((skill) => skill.category === "flight" || skill.category === "safety")
          .map((skill) => {
            const Icon = resolveSkillIcon(skill.icon);
            return {
              id: `skill-${skill.id}`,
              label: skillDisplayLabel(skill, tRoot),
              category: t("flight"),
              icon: <Icon size={14} />,
              action: () => void activateBound(skill.id, buildSkillContext(selectedDroneId)),
            };
          })
      : [];

  // Build parameter search results from all cached FC params when connected
  const paramActions: CommandAction[] = (() => {
    if (!query || query.length < 2) return [];
    const protocol = useDroneManager.getState().getSelectedProtocol();
    // No FC selected: say why there are no parameter results instead of
    // silently showing none.
    if (!protocol) {
      return [{
        id: "param-no-vehicle",
        label: t("selectVehicleForParams"),
        category: t("parameters"),
        icon: <SlidersHorizontal size={14} />,
        action: () => {},
      }];
    }
    const allNames = protocol.getCachedParameterNames();
    if (allNames.length === 0) return [];
    const parts = query.toLowerCase().split(/\s+/);
    return allNames
      .filter(p => parts.every(part => p.toLowerCase().includes(part)))
      .slice(0, 8)
      .map(p => {
        const meta = paramMeta.get(p);
        const name = meta?.humanName && meta.humanName !== p ? meta.humanName : meta?.description;
        const detail = [name, meta?.units ? `(${meta.units})` : undefined].filter(Boolean).join(" ");
        return {
          id: `param-${p}`,
          label: p,
          detail: detail || undefined,
          category: t("parameters"),
          icon: <SlidersHorizontal size={14} />,
          // The dashboard's Parameters tab, filtered to this one.
          action: () => go("/", () => {
            const ui = useUiStore.getState();
            ui.setPendingParamSearch(p);
            ui.setPendingDetailTab("parameters");
          }),
        };
      });
  })();

  const filteredActions = query
    ? [...actions, ...skillActions].filter((a) => a.label.toLowerCase().includes(query.toLowerCase()))
    : [...actions, ...skillActions];
  // Route-contributed commands (e.g. planner verbs) — providers receive the
  // query + path and return already-relevant commands, so they are not
  // re-filtered here (same contract as the param actions below).
  const registeredActions = getRegisteredCommands({ query, pathname });
  // Param actions are already filtered by query parts — don't double-filter
  const filtered = [...filteredActions, ...registeredActions, ...paramActions];

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        // Opening under another open dialog would sit behind it while that
        // dialog's Escape and focus trap keep running; leave the chord alone.
        if (!open && document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        setOpen((prev) => !prev);
        setQuery("");
        setSelectedIndex(0);
      }
      if (!open) return;
      if (e.key === "Escape") {
        setOpen(false);
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, filtered.length - 1));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      }
      if (e.key === "Enter" && filtered[selectedIndex]) {
        filtered[selectedIndex].action();
        setOpen(false);
      }
    },
    [open, filtered, selectedIndex]
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    const openFromEvent = () => {
      setOpen(true);
      setQuery("");
      setSelectedIndex(0);
    };
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, openFromEvent);
    return () => window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, openFromEvent);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const rthConfirm = (
    <RthAllConfirmDialog open={rthConfirmOpen} onClose={() => setRthConfirmOpen(false)} />
  );

  if (!open) return rthConfirm;

  const categories = [...new Set(filtered.map((a) => a.category))];

  return (
    <>
    {rthConfirm}
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center pt-[20vh] bg-scrim/60"
      onClick={() => setOpen(false)}
    >
      {/* The app's primary command surface had no dialog semantics at all: no
          role, no aria-modal, no accessible name, and the result list was a
          flat run of buttons with no selected-option relationship to the
          input. `CockpitCommandPalette` is the in-repo model. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("title")}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border-default bg-bg-secondary shadow-popover"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border-default">
          <Search size={14} className="text-text-tertiary" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("placeholder")}
            aria-label={t("title")}
            role="combobox"
            aria-expanded={true}
            aria-controls="command-palette-results"
            aria-activedescendant={filtered[selectedIndex] ? `command-palette-${filtered[selectedIndex].id}` : undefined}
            className="flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-tertiary outline-none"
          />
          <kbd className="text-2xs text-text-tertiary border border-border-default px-1 py-0.5 font-mono">ESC</kbd>
        </div>
        <div id="command-palette-results" role="listbox" aria-label={t("title")} className="max-h-80 overflow-auto p-1">
          {categories.map((cat) => (
            <div key={cat} role="group" aria-label={cat}>
              <div className="px-3 py-1 text-2xs text-text-tertiary" aria-hidden="true">
                {cat}
              </div>
              {filtered
                .filter((a) => a.category === cat)
                .map((action) => {
                  const idx = filtered.indexOf(action);
                  return (
                    <div
                      key={action.id}
                      id={`command-palette-${action.id}`}
                      role="option"
                      aria-selected={idx === selectedIndex}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-ui",
                        idx === selectedIndex ? "bg-bg-tertiary text-text-primary" : "text-text-secondary"
                      )}
                      onClick={() => {
                        action.action();
                        setOpen(false);
                      }}
                      onMouseEnter={() => setSelectedIndex(idx)}
                    >
                      {action.icon}
                      {action.detail ? (
                        <span className="flex min-w-0 flex-col">
                          <span>{action.label}</span>
                          <span className="truncate text-2xs text-text-tertiary">{action.detail}</span>
                        </span>
                      ) : (
                        action.label
                      )}
                    </div>
                  );
                })}
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="px-3 py-4 text-xs text-text-tertiary text-center">{t("noResults")}</div>
          )}
        </div>
      </div>
    </div>
    </>
  );
}
