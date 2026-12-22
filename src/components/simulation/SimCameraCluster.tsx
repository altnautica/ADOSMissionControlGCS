/**
 * @module SimCameraCluster
 * @description On-canvas camera control cluster for the simulation 3D view.
 * Consolidates the camera-mode switch, reset-view, zoom, follow-heading lock,
 * auto-follow toggle, and a navigation-gesture help legend into one bottom-
 * right cluster (previously split between the right panel and the playback bar).
 * @license GPL-3.0-only
 */

"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { CesiumWidget as CesiumViewer } from "@cesium/engine";
import { Plus, Minus, Frame, Lock, Unlock } from "lucide-react";
import { useSimulationStore } from "@/stores/simulation-store";
import { useSettingsStore } from "@/stores/settings-store";
import { Tooltip } from "@/components/ui/tooltip";
import { FloatingPanel } from "@/components/ui/floating-panel";
import { HelpTip } from "@/components/ui/help-tip";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import { CAMERA_MODES } from "./sim-camera-modes";

interface SimCameraClusterProps {
  viewer: CesiumViewer | null;
}

function IconButton({
  active,
  onClick,
  label,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <Tooltip content={label} position="top">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={active}
        className={cn(
          "flex size-8 cursor-pointer items-center justify-center rounded-md transition-colors duration-press focus-ring",
          active
            ? "bg-accent-primary text-accent-foreground"
            : "text-text-secondary hover:text-text-primary hover:bg-bg-tertiary",
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

export function SimCameraCluster({ viewer }: SimCameraClusterProps) {
  const t = useTranslations("simulate");
  const cameraMode = useSimulationStore((s) => s.cameraMode);
  const setCameraMode = useSimulationStore((s) => s.setCameraMode);
  const resetCameraView = useSimulationStore((s) => s.resetCameraView);
  const followHeadingLocked = useSimulationStore((s) => s.followHeadingLocked);
  const toggleFollowHeading = useSimulationStore((s) => s.toggleFollowHeading);
  const autoFollowOnPlay = useSettingsStore((s) => s.autoFollowOnPlay);
  const setAutoFollowOnPlay = useSettingsStore((s) => s.setAutoFollowOnPlay);

  const zoomBy = (dir: 1 | -1) => {
    if (!viewer || viewer.isDestroyed()) return;
    const camera = viewer.camera;
    const height = camera.positionCartographic.height;
    if (dir === 1) {
      // zoomIn bypasses the controller's minimumZoomDistance clamp and terrain
      // collision, so cap the step by the height above the GROUND below the
      // camera (not the ellipsoid) to keep a click 20 m clear of the terrain.
      const ground = viewer.scene.globe.getHeight(camera.positionCartographic) ?? 0;
      const agl = height - ground;
      camera.zoomIn(Math.min(agl * 0.3, Math.max(0, agl - 20)));
    } else {
      camera.zoomOut(height * 0.3);
    }
    // Required under requestRenderMode: an instantaneous camera move otherwise
    // won't paint until the next user gesture.
    viewer.scene.requestRender();
  };

  // Gesture legend rows: [gesture, action].
  const legend: [string, string][] = [
    [t("gestureLeftDrag"), t("cameraOrbit")],
    [t("gestureRightDrag"), t("gestureTilt")],
    [t("gestureScroll"), t("gestureZoom")],
    [t("gestureShiftDrag"), t("gestureLook")],
    [t("gestureCtrlDrag"), t("gestureTilt")],
  ];

  return (
    <FloatingPanel docked padded={false} className="flex w-max flex-col gap-1 p-1.5">
      {/* Camera modes */}
      <div className="flex gap-1">
        {CAMERA_MODES.map((m) => {
          const Icon = m.icon;
          return (
            <IconButton
              key={m.id}
              active={cameraMode === m.id}
              onClick={() => setCameraMode(m.id)}
              label={`${t(m.labelKey)} · ${m.key}`}
            >
              <Icon size={15} />
            </IconButton>
          );
        })}
      </div>

      <div className="flex gap-1">
        <IconButton onClick={() => zoomBy(-1)} label={t("zoomOut")}>
          <Minus size={15} />
        </IconButton>
        <IconButton onClick={() => zoomBy(1)} label={t("zoomIn")}>
          <Plus size={15} />
        </IconButton>
        <IconButton onClick={resetCameraView} label={t("resetView")}>
          <Frame size={15} />
        </IconButton>
        {cameraMode === "follow" && (
          <IconButton
            onClick={toggleFollowHeading}
            active={followHeadingLocked}
            label={followHeadingLocked ? t("unlockCameraHeading") : t("lockCameraHeading")}
          >
            {followHeadingLocked ? <Lock size={14} /> : <Unlock size={14} />}
          </IconButton>
        )}
        <span className="ml-auto flex size-8 items-center justify-center">
          <HelpTip subject={t("navHelp")}>
            <dl className="grid grid-cols-[auto_auto] items-center gap-x-4 gap-y-1">
              {legend.map(([gesture, action]) => (
                <div key={gesture} className="col-span-full grid grid-cols-subgrid items-center">
                  <dt className="text-text-primary">{gesture}</dt>
                  <dd>{action}</dd>
                </div>
              ))}
            </dl>
          </HelpTip>
        </span>
      </div>

      <Toggle
        className="px-1.5 py-1"
        label={t("autoFollowOnPlay")}
        checked={autoFollowOnPlay}
        onChange={setAutoFollowOnPlay}
      />
    </FloatingPanel>
  );
}
