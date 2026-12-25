/**
 * The coarse link-state vocabulary, pinned end to end: every state an agent can
 * report is kept by the normalizer and has a label, a tone and a reach.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect } from "vitest";
import { createTranslator } from "next-intl";

import en from "../../locales/en.json";
import { RadioLinkStateSchema } from "@/lib/agent/agent-api.generated";
import type { z } from "zod";
import { normalizeRadio } from "@/stores/agent-capabilities/normalizer";
import {
  linkStateLabel,
  linkStateTone,
} from "@/components/hardware/radio/labels";
import { linkStateReach } from "@/lib/nodes/radio-reach";
import type { RadioLinkState } from "@/lib/api/ground-station/types";

/** The agent's whole vocabulary, read off its generated contract. */
const ALL_STATES = (RadioLinkStateSchema as unknown as z.ZodEnum<Record<string, RadioLinkState>>)
  .options as readonly RadioLinkState[];

const t = createTranslator({
  locale: "en",
  messages: en,
  namespace: "hardware.radio",
}) as unknown as Parameters<typeof linkStateLabel>[0];

describe("radio link-state vocabulary", () => {
  it("the normalizer keeps every state the radio reports", () => {
    expect(ALL_STATES).toContain("searching");
    for (const state of ALL_STATES) {
      expect(normalizeRadio({ state })!.state, state).toBe(state);
    }
  });

  it("reads only a missing state as absent", () => {
    expect(normalizeRadio({})!.state).toBe("absent");
    expect(normalizeRadio({ state: null })!.state).toBe("absent");
    expect(normalizeRadio({ state: "warp" })!.state).toBe("warp");
  });

  it("every state has a translated label", () => {
    for (const state of ALL_STATES) {
      const label = linkStateLabel(t, state);
      expect(label, state).toBeTruthy();
      expect(label, state).not.toContain("linkState.");
    }
  });

  it("names an unknown state as unknown, with the word the node sent", () => {
    expect(linkStateLabel(t, "warp")).toBe("unknown: warp");
    // A name every object inherits is not a known state.
    expect(linkStateLabel(t, "constructor")).toBe("unknown: constructor");
  });

  it("reads a transmitting-but-unproven link as neither healthy nor dead", () => {
    expect(linkStateTone("rf_unverified")).toBe("warning");
  });

  it("keeps connected the only state that reads as healthy", () => {
    const healthy = [...ALL_STATES, "warp"].filter((s) => linkStateTone(s) === "success");
    expect(healthy).toEqual(["connected"]);
  });
});

describe("link reach classification", () => {
  it("counts only a carrying link as up, and an unproven one as its own answer", () => {
    const states = [...ALL_STATES, "warp"];
    expect(states.filter((s) => linkStateReach(s) === "up").sort()).toEqual(["connected", "degraded"]);
    expect(states.filter((s) => linkStateReach(s) === "unproven")).toEqual(["rf_unverified"]);
  });
});
