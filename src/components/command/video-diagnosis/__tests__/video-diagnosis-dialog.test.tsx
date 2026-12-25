/**
 * @license GPL-3.0-only
 *
 * The diagnose-video dialog says something different for each way a check can
 * end, and follows a relayed drone's video into the station that receives it.
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** What each base URL answers, by reader. */
const agents = vi.hoisted(() => new Map<string, { video: () => Promise<unknown>; history: () => Promise<unknown> }>());
vi.mock("@/lib/agent/client", () => ({
  AgentClient: class {
    constructor(private baseUrl: string) {}
    getVideoDiagnostics = () => agents.get(this.baseUrl)!.video();
    getLinkHistory = () => agents.get(this.baseUrl)!.history();
  },
}));

import messages from "../../../../../locales/en.json";
import { AgentClient } from "@/lib/agent/client";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import type { StageVerdict, VideoReport } from "@/lib/agent/video-diagnosis";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useFleetSlotsStore } from "@/stores/ground-station/fleet-slots-store";
import type { FleetSlotRow } from "@/lib/api/ground-station/types";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { VideoDiagnosisDialog } from "../VideoDiagnosisDialog";

const m = messages.command.videoDiagnosis;
const DRONE = "drone-1";
const GROUND = "ground-1";
const DRONE_URL = "http://192.0.2.10:8080";
const GROUND_URL = "http://192.0.2.60:8080";
const RELAY_URL = `${GROUND_URL}/api/v1/ground-station/relay-proxy/${DRONE}`;

const connection = useAgentConnectionStore.getState();
const nodes = useLocalNodesStore.getState().nodes;

function report(profile: string, verdicts: Record<string, StageVerdict>, detail: string | null = null): VideoReport {
  return {
    profile,
    diesAt: Object.keys(verdicts).find((name) => verdicts[name] === "stalled" || verdicts[name] === "unknown") ?? null,
    stages: Object.entries(verdicts).map(([name, verdict]) => ({
      name,
      label: name,
      verdict,
      metric: `${name} measured`,
      method: "counter",
      detail,
    })),
  };
}

function answer(url: string, video: () => Promise<unknown>, history: () => Promise<unknown> = async () => []) {
  agents.set(url, { video, history });
}

function attachDirect() {
  useAgentConnectionStore.setState({ nodeDeviceId: DRONE, agentUrl: DRONE_URL, client: new AgentClient(DRONE_URL) });
}

/** A drone known only through a ground station's radio. */
function relayDrone({ paired = true, hero = true } = {}) {
  const now = Date.now();
  useNodeRegistryStore.getState().upsertPresence(
    `node:${DRONE}`,
    { deviceId: DRONE, profile: "drone", reachedVia: `node:${GROUND}`, lastHeartbeat: now },
    "relayed",
  );
  if (paired) {
    useLocalNodesStore.setState({
      nodes: [{ deviceId: GROUND, hostname: GROUND_URL, apiKey: "k", name: "Station" }] as never,
    });
  }
  useFleetSlotsStore.setState({
    byGround: {
      [GROUND]: { slots: [{ device_id: DRONE, video_hero: hero } as FleetSlotRow], fetchedAt: now, stale: false },
    },
  });
}

async function open() {
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <VideoDiagnosisDialog deviceId={DRONE} onClose={() => {}} />
    </NextIntlClientProvider>,
  );
  await act(async () => {});
}

beforeEach(() => {
  agents.clear();
  useAgentConnectionStore.setState({ nodeDeviceId: null, agentUrl: null, client: null });
});
afterEach(() => {
  useAgentConnectionStore.setState(connection, true);
  useLocalNodesStore.setState({ nodes });
  useNodeRegistryStore.setState({ nodes: {} });
  useFleetSlotsStore.setState({ byGround: {} });
});

describe("a node reached directly", () => {
  it("says it is checking until the agent answers", async () => {
    answer(DRONE_URL, () => new Promise(() => {}), () => new Promise(() => {}));
    attachDirect();
    await open();
    expect(screen.getByText(m.checking)).toBeInTheDocument();
    expect(screen.getByText(m.history.loading)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: m.runAgain })).toBeDisabled();
  });

  it("names the stage that stops the video, with the agent's evidence", async () => {
    answer(DRONE_URL, async () =>
      report("drone", { camera_to_mediamtx: "stalled", mediamtx_to_radio_tx: "no_upstream" }),
    );
    attachDirect();
    await open();
    expect(screen.getByText("Video stops at: Camera and encoder")).toBeInTheDocument();
    expect(screen.getByText(m.stages.camera_to_mediamtx.stalled)).toBeInTheDocument();
    expect(screen.getByText("camera_to_mediamtx measured")).toBeInTheDocument();
    expect(screen.getByText(m.history.empty)).toBeInTheDocument();
  });

  it("does not blame the radio for a picture that never crosses it", async () => {
    answer(DRONE_URL, async () =>
      report("drone", { camera_to_mediamtx: "flowing", mediamtx_to_radio_tx: "unknown" }),
    );
    attachDirect();
    await open();
    expect(screen.getByText("Not confirmed: Radio transmitter")).toBeInTheDocument();
    expect(screen.getByText(m.directRadioNote)).toBeInTheDocument();
  });

  it("reads unreachable, unauthorised, unsupported and empty differently", async () => {
    attachDirect();
    const fail = (err: Error) => () => Promise.reject(err);
    answer(DRONE_URL, fail(new TypeError("Failed to fetch")), fail(new TypeError("Failed to fetch")));
    await open();
    // Both reads failed for the one reason, which is said once.
    expect(screen.getAllByRole("alert").map((e) => e.textContent)).toEqual([m.unreachable]);

    const rerun = async (video: () => Promise<unknown>) => {
      answer(DRONE_URL, video);
      fireEvent.click(screen.getByRole("button", { name: m.runAgain }));
      await act(async () => {});
    };
    await rerun(fail(new AgentHttpError(401, "{}")));
    expect(screen.getByRole("alert")).toHaveTextContent(m.unauthorized);
    await rerun(fail(new AgentHttpError(404, "{}")));
    expect(screen.getByRole("alert")).toHaveTextContent(m.unsupported);
    await rerun(async () => report("drone", {}));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(m.noStages)).toBeInTheDocument();
  });

  it("says when Mission Control holds no connection to the node", async () => {
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(m.noReach);
  });
});

describe("a relayed drone", () => {
  it("follows the video into the ground station and reports the receiver's cause", async () => {
    relayDrone();
    answer(RELAY_URL, async () =>
      report("drone", { camera_to_mediamtx: "flowing", mediamtx_to_radio_tx: "flowing" }),
    );
    answer(GROUND_URL, async () => report("ground-station", { rf_to_decode: "stalled" }, "link_diag=mis_keyed"));
    await open();
    expect(screen.getByText("Video stops at: Radio receiver")).toBeInTheDocument();
    expect(screen.getByText(/The radio reports: Wrong key\./)).toBeInTheDocument();
    expect(screen.getByText(m.history.measuredDown)).toBeInTheDocument();
  });

  it("still names the station's stage when the drone does not answer over the radio", async () => {
    relayDrone();
    const silent = "no response from the linked drone within the bound";
    answer(RELAY_URL, () => Promise.reject(new AgentHttpError(504, JSON.stringify({ detail: silent }))));
    answer(GROUND_URL, async () => report("ground-station", { rf_to_decode: "stalled" }));
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(`${m.unreachableRelayed} ${silent}`);
    expect(screen.getByText("Video stops at: Radio receiver")).toBeInTheDocument();
  });

  it("does not read another drone's reception as this one's", async () => {
    relayDrone({ hero: false });
    answer(RELAY_URL, async () => report("drone", { camera_to_mediamtx: "flowing" }));
    await open();
    expect(screen.getByText(m.otherDrone)).toBeInTheDocument();
    // The drone's part is fine; what comes after it was not checked.
    expect(screen.getByText(m.allFlowing)).toBeInTheDocument();
    expect(screen.queryByText(m.allFlowingHint)).toBeNull();
    expect(screen.getByText(m.history.measuredUp)).toBeInTheDocument();
  });

  it("says the check cannot reach it when its station is not paired here", async () => {
    relayDrone({ paired: false });
    await open();
    await waitFor(() => expect(within(screen.getByRole("dialog")).getAllByRole("alert")[0]).toHaveTextContent(m.noRelay));
  });
});
