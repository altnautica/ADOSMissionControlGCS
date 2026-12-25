/**
 * @module designate-target.test
 * @description Locking a picked target: it is sent as it stands when it is
 * sent, a pick that would take a running follow off its subject asks first, a
 * stop is written whatever this window last heard, and over a ground station's
 * radio relay a stop works before a start is offered.
 * @license GPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { followState } from "@/components/cockpit/__tests__/follow-fixtures";
import { specString } from "@/lib/cockpit/spec-strings";
import { refusalText } from "@/lib/hud/refusal";
import {
  CHANGE_TARGET_POLICY,
  RELAY_FOLLOW_REPORT_MS,
  canDesignate,
  designateTarget,
} from "@/lib/skills/designate-target";
import { releaseTarget, stopFollowing } from "@/lib/skills/follow-stop";
import { PLUGIN_CONFIRM_POLICY } from "@/lib/skills/plugin-skills";
import { buildPluginTargetAction, type DroneTargetActionContribution } from "@/lib/skills/target-actions";
import type { SkillContext } from "@/lib/skills/types";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useNavStreamStore } from "@/stores/nav-stream-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useSelectedTargetStore, type SelectedTarget } from "@/stores/selected-target-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useSkillConfirmStore } from "@/stores/skill-confirm-store";
import { streamKey, useVisionDetectionsStore } from "@/stores/vision-detections-store";

const DRONE = "node:d1";
const FOLLOW: DroneTargetActionContribution = {
  installId: "i1",
  pluginId: "com.altnautica.follow-me",
  localId: "follow",
  label: "Follow",
  designate: true,
  configKey: "active",
  configValue: true,
  confirm: true,
};

const box = (x: number) => ({ x, y: 100, width: 40, height: 80 });

function target(trackId: number | null, x = 100): SelectedTarget {
  return { droneId: DRONE, cameraId: "main", trackId, bbox: box(x), classLabel: "person", confidence: 0.9, pickedAt: Date.now() };
}

/** What the camera sees now: `[track id, x]` pairs. */
function see(...people: Array<[number, number]>) {
  const batch = {
    modelId: "m",
    cameraId: "main",
    frameId: 1,
    tsMs: 1,
    frameWidth: 1280,
    frameHeight: 720,
    receivedAt: Date.now(),
    detections: people.map(([trackId, x]) => ({ bbox: box(x), classLabel: "person", confidence: 0.9, trackId })),
  };
  useVisionDetectionsStore.setState({ streams: { [DRONE]: { [streamKey("m", "main")]: batch } } });
}

const node = (deviceId: string, hostname: string) =>
  ({ deviceId, hostname, apiKey: `key-${deviceId}` }) as never;

/** Pair only the ground station the drone is behind. */
function overRelay() {
  useLocalNodesStore.setState({ nodes: [node("gs1", "http://192.168.1.60:8080")] });
  useNodeRegistryStore.setState({
    nodes: { [DRONE]: { nodeId: DRONE, presence: { reachedVia: "node:gs1" } } as never },
  });
}

const notify = vi.fn();
let fetchMock: ReturnType<typeof vi.fn>;

function sent(): Array<{ url: string; body: Record<string, unknown> }> {
  return fetchMock.mock.calls.map(([url, init]) => ({
    url: String(url),
    body: JSON.parse(String((init as RequestInit).body)) as Record<string, unknown>,
  }));
}

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  useSettingsStore.setState({ demoMode: false });
  useLocalNodesStore.setState({ nodes: [node("d1", "http://192.168.1.50:8080")] });
  useNodeRegistryStore.setState({ nodes: {} });
  useNavStreamStore.getState().clear(DRONE);
  useVisionDetectionsStore.getState().clear();
  useSelectedTargetStore.getState().reset();
  notify.mockClear();
  fetchMock = vi.fn(async () => reply({ designated: true, track_id: 4 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  useSkillConfirmStore.getState().resolvePending(false);
  vi.unstubAllGlobals();
});

describe("designateTarget", () => {
  it("sends the picked track where it stands now", async () => {
    see([4, 300], [9, 100]);
    expect(await designateTarget(target(4), notify)).toBe(true);
    expect(sent()).toEqual([
      {
        url: "http://192.168.1.50:8080/api/vision/designate",
        body: { camera_id: "main", bbox: box(300), track_id: 4, class_label: "person", confidence: 0.9 },
      },
    ]);
    expect(useSelectedTargetStore.getState().designated?.trackId).toBe(4);
  });

  it("asks before it takes a running follow to another subject, and sends nothing when told to keep following", async () => {
    useNavStreamStore.getState().setFollow(DRONE, followState({ trackId: 12 }));
    see([4, 100]);
    const kept = designateTarget(target(4), notify);
    expect(useSkillConfirmStore.getState().pending?.policy).toBe(CHANGE_TARGET_POLICY);
    useSkillConfirmStore.getState().resolvePending(false);
    expect(await kept).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    const changed = designateTarget(target(4), notify);
    useSkillConfirmStore.getState().resolvePending(true);
    expect(await changed).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not ask for the subject it follows, nor while the follow waits for a pick", async () => {
    see([4, 100]);
    useNavStreamStore.getState().setFollow(DRONE, followState({ trackId: 4 }));
    expect(await designateTarget(target(4), notify)).toBe(true);
    useNavStreamStore.getState().setFollow(DRONE, followState({ phase: "holding-await-operator", trackId: 12 }));
    expect(await designateTarget(target(4), notify)).toBe(true);
    expect(useSkillConfirmStore.getState().pending).toBeNull();
  });

  it("words the engine's refusals", async () => {
    see([4, 100]);
    for (const code of ["track_gone", "tracker_off"]) {
      fetchMock.mockImplementation(async () => reply({ detail: code }, 409));
      expect(await designateTarget(target(4), notify)).toBe(false);
      expect(notify).toHaveBeenLastCalledWith(refusalText(code), "warning");
    }
    expect(useSelectedTargetStore.getState().designated).toBeNull();
  });
});

describe("a follow action on a target", () => {
  function run(during: () => void, calibrated: boolean | null = true) {
    const confirm = vi.fn(async () => {
      during();
      return true;
    });
    const write = vi.fn(async () => {});
    const action = buildPluginTargetAction(
      FOLLOW,
      DRONE,
      write,
      () => ({ armState: "armed", confirm, notify }) as unknown as SkillContext,
      async () => calibrated,
    );
    return { confirm, write, done: Promise.resolve(action.activate({ target: target(4), notify })) };
  }

  it("asks again when the target left during the confirm hold, whoever stands there now", async () => {
    see([4, 100]);
    const { write, done } = run(() => see([9, 100]));
    await done;
    expect(notify).toHaveBeenCalledWith("Target moved, pick again", "warning");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("confirms once: the change of target in place of the plain start", async () => {
    see([4, 100]);
    const plain = run(() => {});
    await plain.done;
    expect(plain.confirm.mock.calls).toEqual([[PLUGIN_CONFIRM_POLICY]]);
    useNavStreamStore.getState().setFollow(DRONE, followState({ trackId: 12 }));
    const change = run(() => {});
    await change.done;
    expect(change.confirm.mock.calls).toEqual([[CHANGE_TARGET_POLICY]]);
    expect(change.write).toHaveBeenCalledOnce();
  });

  it("does not start from a camera that is not calibrated", async () => {
    see([4, 100]);
    const { write, done } = run(() => {}, false);
    await done;
    expect(notify).toHaveBeenCalledWith(refusalText("camera_uncalibrated"), "warning");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});

describe("stop and release", () => {
  const STOP = { key: "active", value: false };

  it("writes the stop when nothing has been heard of the follow yet", async () => {
    expect(await stopFollowing(DRONE, notify)).toBe(true);
    expect(sent()[0]).toMatchObject({ url: expect.stringContaining("/api/plugins/com.altnautica.follow-me/config"), body: STOP });
  });

  it("releases with a stop, and keeps the target shown while the drone did not take it", async () => {
    useNavStreamStore.getState().setFollow(DRONE, followState({ trackId: 4 }));
    useSelectedTargetStore.getState().setDesignated(target(4));
    fetchMock.mockImplementation(async () => Promise.reject(new Error("link down")));
    await releaseTarget(DRONE, notify);
    expect(useSelectedTargetStore.getState().designated).not.toBeNull();
    expect(notify).toHaveBeenCalledWith(specString("follow.stop_failed", { reason: "link down" }), "error");

    fetchMock.mockImplementation(async () => reply({ ok: true }));
    await releaseTarget(DRONE, notify);
    expect(sent().at(-1)?.body).toMatchObject(STOP);
    expect(useSelectedTargetStore.getState().designated).toBeNull();
  });
});

describe("over a ground station's radio relay", () => {
  const RELAY = "http://192.168.1.60:8080/api/v1/ground-station/relay-proxy/d1";

  it("can stop before the follow's state arrives, and lock only once it does", async () => {
    overRelay();
    see([4, 100]);
    expect(canDesignate(target(4))).toBe(false);
    expect(await designateTarget(target(4), notify)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    expect(await stopFollowing(DRONE, notify)).toBe(true);
    expect(sent()[0].url).toBe(`${RELAY}/api/plugins/com.altnautica.follow-me/config`);

    useNavStreamStore.getState().setFollow(DRONE, followState({ active: false, phase: "idle", trackId: null }));
    expect(await designateTarget(target(4), notify)).toBe(true);
    expect(sent()[1].url).toBe(`${RELAY}/api/vision/designate`);
  });

  it("stops offering a lock when the state stops arriving", () => {
    overRelay();
    useNavStreamStore.getState().setFollow(DRONE, followState({ phase: "idle" }), Date.now() - RELAY_FOLLOW_REPORT_MS - 1);
    expect(canDesignate(target(4))).toBe(false);
  });
});
