"use client";

import { useTranslations } from "next-intl";
import {
  Expand,
  Pause,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import type { CommandAgentSummary } from "@/hooks/use-command-agent-fleet";

/** Icon actions over a tile's picture: shown on hover and focus, always on
 * touch. The video pair appears only on a node that can carry a picture. */
export function TileActions({
  agent,
  pinned,
  paused,
  showVideoControls,
  onOpen,
  onTogglePin,
  onTogglePause,
  onRetry,
}: {
  agent: CommandAgentSummary;
  pinned: boolean;
  paused: boolean;
  showVideoControls: boolean;
  onOpen: (deviceId: string) => void;
  onTogglePin: (deviceId: string) => void;
  onTogglePause: (deviceId: string) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("commandFleet");
  const { deviceId } = agent.identity;
  return (
    <div className="flex gap-1 opacity-100 transition-opacity duration-press ease-out md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
      {showVideoControls && (
        <>
          <TileAction label={pinned ? t("unpin") : t("pin")} icon={pinned ? PinOff : Pin} onClick={() => onTogglePin(deviceId)} />
          <TileAction label={paused ? t("resume") : t("pause")} icon={paused ? Play : Pause} onClick={() => onTogglePause(deviceId)} />
          <TileAction label={t("retry")} icon={RefreshCw} onClick={onRetry} />
        </>
      )}
      <TileAction label={t("open")} icon={Expand} onClick={() => onOpen(deviceId)} />
    </div>
  );
}

function TileAction({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="flex size-6 items-center justify-center rounded-md bg-scrim/55 text-text-secondary hover:text-text-primary focus-ring"
    >
      <Icon size={13} aria-hidden />
    </button>
  );
}
