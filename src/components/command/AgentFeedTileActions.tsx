"use client";

import { useTranslations } from "next-intl";
import { Expand, Minimize2, Pause, Pin, PinOff, Play, RefreshCw, type LucideIcon } from "lucide-react";

/** Icon actions over a tile's picture: shown on hover and keyboard focus,
 * always on touch and on the enlarged tile. The video pair appears only on a
 * node that can carry a picture. */
export function TileActions({
  pinned,
  paused,
  enlarged,
  showVideoControls,
  onOpen,
  onShrink,
  onTogglePin,
  onTogglePause,
  onRetry,
}: {
  pinned: boolean;
  paused: boolean;
  enlarged: boolean;
  showVideoControls: boolean;
  onOpen: () => void;
  onShrink: () => void;
  onTogglePin: () => void;
  onTogglePause: () => void;
  onRetry: () => void;
}) {
  const t = useTranslations("commandFleet");
  return (
    <div
      data-shown={enlarged || undefined}
      className="flex gap-1 transition-opacity duration-press ease-out data-[shown]:opacity-100 pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100 pointer-fine:data-[shown]:opacity-100"
    >
      {enlarged && <TileAction label={t("shrink")} icon={Minimize2} onClick={onShrink} />}
      <TileAction label={pinned ? t("unpin") : t("pin")} icon={pinned ? PinOff : Pin} onClick={onTogglePin} />
      {showVideoControls && (
        <>
          <TileAction label={paused ? t("resume") : t("pause")} icon={paused ? Play : Pause} onClick={onTogglePause} />
          <TileAction label={t("retry")} icon={RefreshCw} onClick={onRetry} />
        </>
      )}
      <TileAction label={t("open")} icon={Expand} onClick={onOpen} />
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
      className="flex size-6 items-center justify-center rounded-md bg-scrim/70 text-on-media/80 transition-transform duration-press ease-out hover:text-on-media active:scale-95 focus-ring"
    >
      <Icon size={13} aria-hidden />
    </button>
  );
}
