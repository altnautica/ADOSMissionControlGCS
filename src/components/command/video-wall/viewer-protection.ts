/**
 * @module video-wall/viewer-protection
 * @description Keeps the wall watchable on a computer that cannot decode all of
 * it. It learns how many pictures this browser can play: while more than 5% of
 * frames are dropped for ten seconds it lowers that number by one, and after
 * thirty clean seconds it tries one more. Pictures beyond the number are held
 * back, lowest priority first. Pure: the caller supplies the clock and the
 * readings.
 *
 * A number, not a list of paused tiles, so turning a page or changing the order
 * keeps what was learned and applies it to whatever is on screen.
 * @license GPL-3.0-only
 */

import type { PlaybackStats } from "@/lib/video/playback-stats";

const DROPPED_LIMIT_PCT = 5;
const OVERLOAD_MS = 10_000;
const CLEAN_MS = 30_000;
/** Overload this soon after a picture came back means it was one too many. */
const RELAPSE_MS = 60_000;
const CLEAN_MAX_MS = 5 * 60_000;
/** Samples further apart than this say nothing about the time between them: the
 * page was hidden or the computer slept. */
const GAP_MS = 5_000;

export interface ProtectionState {
  /** How many pictures may play; null while nothing suggests a limit. */
  limit: number | null;
  overloadedSince: number | null;
  cleanSince: number | null;
  /** Clean time asked for before the next try; doubles after a relapse. */
  cleanMs: number;
  /** When the last picture came back, until that has proven itself. */
  resumedAt: number | null;
  sampledAt: number | null;
}

export const UNPROTECTED: ProtectionState = Object.freeze({
  limit: null,
  overloadedSince: null,
  cleanSince: null,
  cleanMs: CLEAN_MS,
  resumedAt: null,
  sampledAt: null,
});

export interface ProtectionSample {
  now: number;
  /** Share of frames dropped across every picture; null when nothing plays. */
  droppedPct: number | null;
  /** Pictures that would play without a limit. */
  wanted: number;
  /** Pictures that are never held back. */
  floor: number;
}

export function stepProtection(prev: ProtectionState, sample: ProtectionSample): ProtectionState {
  const { now, droppedPct, wanted, floor } = sample;
  const next: ProtectionState = { ...prev, sampledAt: now };
  if (prev.sampledAt === null || now - prev.sampledAt > GAP_MS) {
    next.overloadedSince = null;
    next.cleanSince = null;
  }

  if (droppedPct !== null && droppedPct > DROPPED_LIMIT_PCT) {
    next.cleanSince = null;
    next.overloadedSince ??= now;
    if (now - next.overloadedSince < OVERLOAD_MS) return next;
    // The next one waits its own ten seconds: this one must show its effect.
    next.overloadedSince = now;
    const playing = Math.min(prev.limit ?? wanted, wanted);
    if (playing > floor) next.limit = playing - 1;
    if (prev.resumedAt !== null) {
      next.cleanMs = Math.min(prev.cleanMs * 2, CLEAN_MAX_MS);
      next.resumedAt = null;
    }
    return next;
  }

  next.overloadedSince = null;
  if (next.resumedAt !== null && now - next.resumedAt >= RELAPSE_MS) {
    next.resumedAt = null;
    next.cleanMs = CLEAN_MS;
  }
  // Nothing is held back: a clean picture proves nothing about a larger number.
  if (next.limit === null || wanted <= next.limit) {
    next.cleanSince = null;
    return next;
  }
  next.cleanSince ??= now;
  if (now - next.cleanSince >= next.cleanMs) {
    next.limit = next.limit + 1 >= wanted ? null : next.limit + 1;
    next.cleanSince = now;
    next.resumedAt = now;
  }
  return next;
}

/** The pictures over the limit. `wanted` is in priority order, the ones never
 * held back first. */
export function heldBack(wanted: readonly string[], limit: number | null, floor: number): string[] {
  return limit === null ? [] : wanted.slice(Math.max(limit, floor));
}

/** Frames dropped across every picture, each weighted by its frame rate. */
export function combinedDroppedPct(stats: Iterable<PlaybackStats>): number | null {
  let weight = 0;
  let sum = 0;
  for (const { droppedPct, fps } of stats) {
    if (droppedPct === null) continue;
    // A picture that decodes nothing while it drops frames still counts.
    const w = Math.max(fps ?? 0, 1);
    weight += w;
    sum += droppedPct * w;
  }
  return weight === 0 ? null : sum / weight;
}

/** What decodes the pictures that play: one kind, both, or not known. */
export function combinedDecoder(stats: Iterable<PlaybackStats>): "hardware" | "software" | "mixed" | null {
  let found: "hardware" | "software" | null = null;
  for (const { decoder } of stats) {
    if (decoder === "unknown") continue;
    if (found !== null && found !== decoder) return "mixed";
    found = decoder;
  }
  return found;
}
