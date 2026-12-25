"use client";

/**
 * @module command/swarm-view/SwarmStopControl
 * @description Stop swarm: one press, no selection, no arming and no dialog.
 *
 * It is never disabled, whatever is selected and whichever nodes answer. The
 * press opens the result: one line per slot that reads stopped only once that
 * drone is shown to have stopped, and otherwise says it is not confirmed and
 * why. The list stays open until the operator closes it, and a press sends
 * everything again.
 *
 * On the dashboard it shows while the fleet has a slot; in a cockpit, while
 * the drone being flown holds one, or a stop went to it: the ground station
 * that lists the slots may go silent before the drones are confirmed.
 *
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { ListChecks, OctagonPause } from "lucide-react";

import { useAnchoredPosition } from "@/components/ui/use-anchored-position";
import { Button } from "@/components/ui/button";
import { isSwarmMember } from "@/lib/swarm/swarm-members";
import { cn } from "@/lib/utils";
import { SwarmStopPanel } from "./SwarmStopPanel";
import { useSwarmStop } from "./use-swarm-stop";

const PANEL_WIDTH_PX = 340;
const PANEL_MAX_HEIGHT_PX = 480;

export type SwarmStopControlProps =
  | {
      surface: "dashboard";
      /** Offer it before any slot is known, on the swarm board itself. */
      always?: boolean;
    }
  | { surface: "cockpit"; droneId: string; compact: boolean };

export function SwarmStopControl(props: SwarmStopControlProps) {
  const t = useTranslations("swarmView.stop");
  const view = useSwarmStop();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const cockpit = props.surface === "cockpit";
  const { style, compute } = useAnchoredPosition(anchor, open, {
    align: cockpit ? "right" : "left",
    maxHeight: PANEL_MAX_HEIGHT_PX,
    estimatedWidth: PANEL_WIDTH_PX,
  });

  const shown = cockpit
    ? isSwarmMember([...view.members, ...(view.run?.members ?? [])], props.droneId)
    : props.always === true || view.members.length > 0 || view.run !== null;
  if (!shown) return null;

  const show = () => {
    compute();
    setOpen(true);
  };
  const press = () => {
    view.stop();
    show();
  };
  const label = t("button");
  const iconOnly = cockpit && props.compact;
  const details = view.run !== null || view.latched;

  return (
    <div ref={anchor} className={cn("flex shrink-0 items-center", cockpit ? "gap-1.5" : "gap-1")}>
      {cockpit ? (
        <button
          type="button"
          className={cn("fs-btn fs-hit", iconOnly && "fs-icon-btn")}
          data-testid="swarm-stop"
          aria-label={label}
          title={t("hint")}
          onClick={press}
        >
          <OctagonPause className="fs-ico" aria-hidden="true" />
          {!iconOnly && <span>{label}</span>}
        </button>
      ) : (
        <Button
          variant="danger"
          size="sm"
          icon={<OctagonPause size={14} aria-hidden="true" />}
          data-testid="swarm-stop"
          title={t("hint")}
          className="whitespace-nowrap"
          onClick={press}
        >
          {label}
        </Button>
      )}
      {details && (
        <button
          type="button"
          className={
            cockpit
              ? "fs-btn fs-hit fs-icon-btn"
              : "flex size-7 items-center justify-center rounded-md text-text-secondary hover:bg-bg-tertiary hover:text-text-primary focus-ring"
          }
          data-testid="swarm-stop-details"
          aria-expanded={open}
          aria-label={t("details")}
          title={t("details")}
          onClick={() => (open ? setOpen(false) : show())}
        >
          <ListChecks className={cockpit ? "fs-ico" : "size-4"} aria-hidden="true" />
        </button>
      )}
      {open &&
        createPortal(
          <div
            style={{ ...style, width: PANEL_WIDTH_PX }}
            className="z-[1500] max-w-[calc(100vw-16px)] overflow-y-auto rounded-md border border-border-default bg-bg-secondary shadow-popover"
          >
            <SwarmStopPanel view={view} onClose={() => setOpen(false)} />
          </div>,
          document.body,
        )}
    </div>
  );
}
