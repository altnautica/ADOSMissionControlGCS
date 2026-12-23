"use client";

/**
 * @module plugins/parameters/drawings/position-drawings
 * @description Where the vehicle flies and what its camera sees: from above
 * around a subject, from the side, and the camera's own angles.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Label } from "@/components/fc/visuals/VisualFrame";

import { arcPath, bearing, distanceTo, DrawingFrame, Handle, LiveMark, nearestTurn, polar, wedgePath, type Point } from "./handle";
import { drawnRole, type BoundDrawingProps } from "./roles";

const CENTRE: Point = { x: 200, y: 130 };
const REACH = 112;

/** Units from the subject for a distance. Near distances get more room than
 * far ones, so 4 m and 6 m can be told apart; the rings carry their metres. */
export function orbitUnits(distance: number, max: number): number {
  return REACH * Math.sqrt(Math.max(0, Math.min(1, distance / Math.max(max, 1e-6))));
}

/** Up to three round distances below the farthest one. */
function ringsOf(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => max / s <= 6) ?? max;
  return [step, step * 2, step * 4].filter((r) => r < max * 0.85);
}

/** A multirotor from above, nose up. */
function Vehicle() {
  return (
    <g className="stroke-accent-primary" strokeWidth={2.5}>
      <path d="M-7 -7L7 7M7 -7L-7 7" />
      {[[-8, -8], [8, -8], [-8, 8], [8, 8]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r={4} className="fill-bg-secondary" />
      ))}
      <circle r={3} className="fill-accent-primary" />
    </g>
  );
}

/** From above: the subject, the way it moves, and the vehicle's place. */
export function OrbitDrawing(props: BoundDrawingProps) {
  const { panel, visual } = props;
  const t = useTranslations("plugins.drawings");
  const mode = visual.bind.mode ? panel.values[visual.bind.mode] : undefined;
  const distance = drawnRole(props, "distance", [0, 30]);
  const radius = drawnRole(props, "radius", [0, 30]);
  const angle = drawnRole(props, "angle", [0, 360]);
  const direction = visual.bind.direction ? panel.values[visual.bind.direction] : undefined;
  const rate = drawnRole(props, "rate");
  // A circle when the mode says so, or when a circle is all there is.
  const circling = radius !== null && (mode === "orbit" || distance === null);
  const reach = circling ? radius : distance;
  const metres = reach?.value ?? reach?.min ?? 0;
  const far = reach?.max ?? 1;
  const units = orbitUnits(metres, far);
  const degrees = circling ? 90 : (angle?.value ?? 180);
  const at = polar(CENTRE, units, degrees);
  const reverse = direction === "ccw" || direction === "counterclockwise";
  const reachText = reach?.text ?? "—";
  return (
    <DrawingFrame interactive height={260} label={circling ? t("orbitCircle", { radius: reachText }) : t("orbitFollow", { distance: reachText, angle: angle?.text ?? "" })}>
      {reach && [...ringsOf(far), far].map((ring) => {
        const text = polar(CENTRE, orbitUnits(ring, far), 45);
        return (
          <g key={ring}>
            <circle cx={CENTRE.x} cy={CENTRE.y} r={orbitUnits(ring, far)} className="fill-none stroke-border-strong" strokeOpacity={0.6} />
            <Label x={text.x + 3} y={text.y - 5} anchor="start" size={9}>{panel.text(reach.key, ring)}</Label>
          </g>
        );
      })}
      {circling ? (
        <g className="fill-none stroke-accent-primary" strokeWidth={2.5}>
          <circle cx={CENTRE.x} cy={CENTRE.y} r={units} strokeOpacity={0.45} />
          <path d={arcPath(CENTRE, units, reverse ? 60 : 300, reverse ? 330 : 390)} />
          {(() => {
            const tip = polar(CENTRE, units, 30 * (reverse ? -1 : 1));
            return <path transform={`translate(${tip.x} ${tip.y}) rotate(${(reverse ? 180 : 0) + 30 * (reverse ? -1 : 1)})`} d="M-6 -6L2 0L-6 6" strokeLinejoin="round" />;
          })()}
        </g>
      ) : (
        <>
          <line x1={CENTRE.x} y1={CENTRE.y - 14} x2={CENTRE.x} y2={CENTRE.y - 52} className="stroke-text-tertiary" strokeWidth={2} strokeDasharray="4 4" />
          <path d={`M${CENTRE.x - 5} ${CENTRE.y - 50}l5 -8l5 8z`} className="fill-text-tertiary" />
          <Label x={CENTRE.x - 8} y={CENTRE.y - 48} anchor="end" size={10}>{t("travel")}</Label>
          <line x1={CENTRE.x} y1={CENTRE.y} x2={at.x} y2={at.y} className="stroke-accent-primary" strokeWidth={2} strokeDasharray="2 4" />
        </>
      )}
      <circle cx={CENTRE.x} cy={CENTRE.y} r={8} className="fill-text-primary" />
      {circling ? (
        rate?.value !== undefined && rate.value > 0 && (
          <Label x={CENTRE.x} y={CENTRE.y + 24} size={11}>{t("lap", { seconds: Math.round(360 / rate.value) })}</Label>
        )
      ) : (
        reach && <Label x={at.x + 16} y={at.y + 12} anchor="start" tone="ink" size={12} bold>{reachText}</Label>
      )}
      {circling && reach && <Label x={at.x + 16} y={at.y + 12} anchor="start" tone="ink" size={12} bold>{reachText}</Label>}
      {reach?.live !== undefined && <LiveMark at={polar(CENTRE, orbitUnits(reach.live, far), degrees)} text={reach.liveText} />}
      {reach && (
        <Handle
          at={at}
          label={reach.label}
          text={circling || !angle ? reachText : `${reachText}, ${angle.text}`}
          value={reach.value}
          min={reach.min}
          max={reach.max}
          disabled={!reach.movable}
          onMove={(p) => {
            panel.stage(reach.key, (distanceTo(CENTRE, p) / REACH) ** 2 * far);
            if (!circling && angle?.movable) panel.stage(angle.key, bearing(CENTRE, p));
          }}
          onStep={({ x, y }) => {
            if (y) panel.nudge(reach.key, y);
            if (x && !circling && angle?.movable) panel.nudge(angle.key, x);
          }}
          onRelease={() => {
            panel.release(reach.key);
            if (!circling && angle) panel.release(angle.key);
          }}
        >
          <Vehicle />
        </Handle>
      )}
    </DrawingFrame>
  );
}

const GROUND = 246;
const SUBJECT_X = 340;
/** Height of the drawn subject, metres. */
const SUBJECT_M = 1.8;

/** From the side: height, distance, and where the camera looks. */
export function SideViewDrawing(props: BoundDrawingProps) {
  const { panel } = props;
  const t = useTranslations("plugins.drawings");
  const height = drawnRole(props, "height", [0, 20]);
  const distance = drawnRole(props, "distance", [0, 30]);
  const tilt = drawnRole(props, "tilt", [0, 90]);
  const fov = drawnRole(props, "fov", [30, 160]);
  const metres = height?.value ?? height?.min ?? 5;
  const away = distance?.value ?? distance?.min ?? 6;
  // One scale both ways, so the angle to the subject is the true one. The view
  // closes in on small values; it holds still while the vehicle is dragged.
  const [held, setHeld] = useState<number | null>(null);
  const [wide, tall] = [Math.max(distance?.max ?? 10, 1), Math.max(height?.max ?? 10, 1)];
  const share = [0.4, 0.7].find((k) => away <= wide * k * 0.55 && metres <= tall * k * 0.55) ?? 1;
  const scale = held ?? Math.min(270 / (wide * share), 196 / (tall * share));
  const at: Point = { x: SUBJECT_X - away * scale, y: GROUND - metres * scale };
  const top = GROUND - SUBJECT_M * scale;
  const toSubject = bearing(at, { x: SUBJECT_X, y: top });
  const look = tilt?.value === undefined ? toSubject : 90 + tilt.value;
  const sight = 92;
  // Without a tilt of its own the camera is drawn looking at the subject.
  const tiltEnd = tilt?.value === undefined ? { x: SUBJECT_X, y: top } : polar(at, sight, look);
  return (
    <DrawingFrame interactive height={280} label={t("side", { height: height?.text ?? "—", distance: distance?.text ?? "—" })}>
      <line x1={12} x2={388} y1={GROUND} y2={GROUND} className="stroke-text-tertiary" strokeWidth={2} />
      {fov?.value !== undefined && (
        <path d={wedgePath(at, sight, look - fov.value / 2, look + fov.value / 2)} className="fill-accent-primary/15" />
      )}
      <line x1={at.x} y1={at.y} x2={tiltEnd.x} y2={tiltEnd.y} className="stroke-accent-primary" strokeWidth={1.5} strokeDasharray={tilt?.value === undefined ? "3 5" : undefined} />
      <g className="fill-text-primary">
        <circle cx={SUBJECT_X} cy={top + 4} r={4} />
        <rect x={SUBJECT_X - 4} y={top + 8} width={8} height={Math.max(GROUND - top - 8, 3)} rx={3} />
      </g>
      {height && (
        <g>
          <line x1={at.x} x2={at.x} y1={at.y + 12} y2={GROUND} className="stroke-border-strong" strokeDasharray="2 4" />
          <Label x={at.x - 8} y={(at.y + GROUND) / 2 + 4} anchor="end" tone="ink" size={12} bold>{height.text}</Label>
        </g>
      )}
      {distance && (
        <g>
          <line x1={at.x} x2={SUBJECT_X} y1={GROUND + 13} y2={GROUND + 13} className="stroke-border-strong" />
          <path d={`M${at.x} ${GROUND + 9}v8M${SUBJECT_X} ${GROUND + 9}v8`} className="stroke-border-strong" />
          <Label x={(at.x + SUBJECT_X) / 2} y={GROUND + 24} tone="ink" size={12}>{distance.text}</Label>
        </g>
      )}
      {tilt?.value !== undefined && <Label x={tiltEnd.x} y={tiltEnd.y - 16} size={11}>{tilt.text}</Label>}
      {height?.live !== undefined && <LiveMark at={{ x: at.x, y: GROUND - height.live * scale }} text={height.liveText} />}
      {tilt?.value !== undefined && (
        <Handle
          at={tiltEnd}
          label={tilt.label}
          text={tilt.text}
          value={tilt.value}
          min={tilt.min}
          max={tilt.max}
          disabled={!tilt.movable}
          onMove={(p) => panel.stage(tilt.key, nearestTurn(bearing(at, p) - 90, 45))}
          onStep={({ x, y }) => panel.nudge(tilt.key, x || -y)}
          onRelease={() => panel.release(tilt.key)}
        />
      )}
      {(height ?? distance) && (
        <Handle
          at={at}
          label={[height, distance].flatMap((r) => (r ? [r.label] : [])).join(", ")}
          text={[height, distance].flatMap((r) => (r ? [r.text] : [])).join(", ")}
          value={(height ?? distance)?.value}
          min={(height ?? distance)?.min}
          max={(height ?? distance)?.max}
          disabled={!height?.movable && !distance?.movable}
          onGrab={() => setHeld(scale)}
          onMove={(p) => {
            if (height?.movable) panel.stage(height.key, (GROUND - p.y) / scale);
            if (distance?.movable) panel.stage(distance.key, (SUBJECT_X - p.x) / scale);
          }}
          onStep={({ x, y }) => {
            if (y && height?.movable) panel.nudge(height.key, y);
            if (x && distance?.movable) panel.nudge(distance.key, -x);
          }}
          onRelease={() => {
            setHeld(null);
            if (height) panel.release(height.key);
            if (distance) panel.release(distance.key);
          }}
        >
          <path d="M-13 -5H13M-10 -9H-16M10 -9H16M-13 -9V-5M13 -9V-5" className="stroke-accent-primary" strokeWidth={2.5} strokeLinecap="round" />
          <rect x={-7} y={-6} width={14} height={9} rx={3} className="fill-accent-primary" />
        </Handle>
      )}
    </DrawingFrame>
  );
}

/** The camera's angles: how wide it sees from above, how far down it points
 * from the side. */
export function CameraConeDrawing(props: BoundDrawingProps) {
  const { panel } = props;
  const t = useTranslations("plugins.drawings");
  const fov = drawnRole(props, "fov", [0, 180]);
  const elevation = drawnRole(props, "elevation", [-90, 90]);
  const pitch = drawnRole(props, "pitch", [0, 90]) ?? elevation;
  // Degrees down from level per unit of the setting.
  const down = pitch === elevation ? -1 : 1;
  const above: Point = { x: pitch ? 100 : 200, y: 172 };
  const side: Point = { x: fov ? 240 : 130, y: 66 };
  const reach = 104;
  const half = (fov?.value ?? 0) / 2;
  const edge = polar(above, reach, half);
  const aim = polar(side, reach, 90 + down * (pitch?.value ?? 0));
  return (
    <DrawingFrame interactive height={236} label={t("cone", { fov: fov?.text ?? "—", pitch: pitch?.text ?? "—" })}>
      {fov && (
        <g>
          <Label x={above.x} y={16}>{t("fromAbove")}</Label>
          {fov.value !== undefined ? (
            <path d={wedgePath(above, reach, -half, half)} className="fill-accent-primary/20 stroke-accent-primary" strokeWidth={1.5} strokeLinejoin="round" />
          ) : (
            <path d={wedgePath(above, reach, -40, 40)} className="fill-none stroke-border-strong" strokeDasharray="4 5" />
          )}
          <rect x={above.x - 8} y={above.y - 4} width={16} height={12} rx={3} className="fill-text-primary" />
          <Label x={above.x} y={204} tone="ink" size={14} bold>{fov.text}</Label>
          <Label x={above.x} y={222} size={11}>{fov.label}</Label>
          {fov.value !== undefined && (
            <Handle
              at={edge}
              label={fov.label}
              text={fov.text}
              value={fov.value}
              min={fov.min}
              max={fov.max}
              disabled={!fov.movable}
              onMove={(p) => panel.stage(fov.key, Math.abs(nearestTurn(bearing(above, p), 0)) * 2)}
              onStep={({ x, y }) => panel.nudge(fov.key, x || y)}
              onRelease={() => panel.release(fov.key)}
            />
          )}
        </g>
      )}
      {pitch && (
        <g>
          <Label x={side.x + 60} y={16}>{t("fromSide")}</Label>
          <line x1={side.x} x2={side.x + reach + 18} y1={side.y} y2={side.y} className="stroke-border-strong" strokeDasharray="4 5" />
          <Label x={side.x + reach + 18} y={side.y - 10} anchor="end" size={10}>{t("level")}</Label>
          {pitch.value !== undefined && (
            <>
              <path d={wedgePath(side, 44, 90 + Math.min(0, down * pitch.value), 90 + Math.max(0, down * pitch.value))} className="fill-accent-primary/20" />
              <line x1={side.x} y1={side.y} x2={aim.x} y2={aim.y} className="stroke-accent-primary" strokeWidth={2} />
            </>
          )}
          <circle cx={side.x} cy={side.y} r={7} className="fill-text-primary" />
          {pitch.live !== undefined && <LiveMark at={polar(side, reach, 90 + down * pitch.live)} text={pitch.liveText} />}
          <Label x={side.x + 60} y={204} tone="ink" size={14} bold>{pitch.text}</Label>
          <Label x={side.x + 60} y={222} size={11}>{pitch.label}</Label>
          {pitch.value !== undefined && (
            <Handle
              at={aim}
              label={pitch.label}
              text={pitch.text}
              value={pitch.value}
              min={pitch.min}
              max={pitch.max}
              disabled={!pitch.movable}
              onMove={(p) => panel.stage(pitch.key, nearestTurn(down * (bearing(side, p) - 90), (pitch.min + pitch.max) / 2))}
              onStep={({ x, y }) => panel.nudge(pitch.key, x || -down * y)}
              onRelease={() => panel.release(pitch.key)}
            />
          )}
        </g>
      )}
    </DrawingFrame>
  );
}
