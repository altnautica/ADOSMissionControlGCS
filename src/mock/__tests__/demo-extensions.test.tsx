/**
 * The demo's first-party extensions mirror their manifests: a published one's
 * catalog row carries the release manifest and signed asset; installs, tabs,
 * parameters, skills, target actions and assistant tools come from the same
 * manifest; and the demo parameter panel shows the extension's own words.
 *
 * @license GPL-3.0-only
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePluginConfigCache } from "@/lib/plugins/config-cache";
import { parseManifestYaml } from "@/lib/plugins/manifest/manifest-parse";
import {
  CAPTURE,
  FOLLOW_ME,
  GIMBAL,
  SIYI_POD,
  NAVIGATION,
  RECONSTRUCT,
  THERMAL,
  type DemoExtensionManifest,
  type DemoExtensionRelease,
} from "@/mock/extension-manifests";
import { DEMO_REGISTRY_ENTRIES } from "@/mock/first-party-registry";
import { getDemoMcpPlugins } from "@/mock/mock-mcp-plugins";
import { getDemoDroneSkillContributions } from "@/mock/mock-plugin-skills";
import {
  getDemoDronePluginContributions,
  getDemoDronePluginInstalls,
  getDemoDroneTargetActions,
} from "@/mock/mock-plugins";
import { useSettingsStore } from "@/stores/settings-store";

vi.mock("@/components/vision/ModelPicker", () => ({ ModelPicker: () => null }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { PluginParametersPanel } from "@/components/plugins/parameters/PluginParametersPanel";
import enMessages from "../../../locales/en.json";

/** Released and installed on the demo drones. */
const RELEASES: DemoExtensionRelease[] = [SIYI_POD, FOLLOW_ME, GIMBAL, THERMAL, NAVIGATION];
/** Every release the demo catalog lists. */
const CATALOG: DemoExtensionRelease[] = [...RELEASES, CAPTURE, RECONSTRUCT];
const DRONES = ["alpha-1", "charlie-3", "delta-4"];
const parsed = (r: DemoExtensionManifest) => parseManifestYaml(r.manifestYaml);
const installsOf = (pluginId: string) =>
  DRONES.flatMap(getDemoDronePluginInstalls).filter((i) => i.pluginId === pluginId);

describe("demo catalog", () => {
  it("lists every first-party extension at its newest published release", () => {
    for (const release of CATALOG) {
      const m = parsed(release);
      const entry = DEMO_REGISTRY_ENTRIES.find((e) => e.row.plugin_id === m.pluginId);
      expect(entry, m.pluginId).toBeTruthy();
      expect(entry!.manifestYaml).toBe(release.manifestYaml);
      expect(entry!.row.latest_version).toBe(m.version);
      expect(entry!.downloadUrl).toBe(release.downloadUrl);
      expect(entry!.archiveSha256).toBe(release.archiveSha256);
      expect(entry!.archiveSizeBytes).toBe(release.archiveSizeBytes);
    }
  });
});

describe("demo installs", () => {
  it("carry each manifest's id, name, version and tab", () => {
    for (const release of RELEASES) {
      const m = parsed(release);
      const installs = installsOf(m.pluginId);
      expect(installs.length, m.pluginId).toBeGreaterThan(0);
      const tab = m.contributesTabs?.[0];
      for (const install of installs) {
        expect(install.name).toBe(m.name);
        expect(install.version).toBe(m.version);
        expect(install.firstParty).toBe(true);
        expect(install.droneDetailTabPanelId).toBe(tab?.panelId);
        expect(install.droneDetailTabTitle).toBe(tab?.title);
        expect(install.droneDetailTabIcon).toBe(tab?.icon);
        expect(install.droneDetailTabOrder).toBe(tab?.order);
        expect(install.parameters ?? []).toEqual(m.contributesParameters ?? []);
      }
    }
  });

  it("offers no extension the catalog does not publish", () => {
    const ids = DRONES.flatMap(getDemoDronePluginInstalls).map((i) => i.pluginId);
    expect(ids).not.toContain("com.flir.thermal");
    expect(ids).not.toContain("com.altnautica.gimbal-v2");
  });

  it("gives every drone-detail tab a body", () => {
    for (const drone of DRONES) {
      for (const tab of getDemoDronePluginContributions(drone)) {
        expect(tab.parameters.length, `${drone} ${tab.panelId}`).toBeGreaterThan(0);
      }
    }
  });
});

describe("demo skills and target actions", () => {
  it("serves skills only from a running install of the same extension on that drone", () => {
    for (const drone of DRONES) {
      const running = getDemoDronePluginInstalls(drone).filter((i) => i.status === "running");
      for (const skill of getDemoDroneSkillContributions(drone)) {
        const install = running.find((i) => i.installId === skill.installId);
        expect(install?.pluginId, `${drone} ${skill.localId}`).toBe(skill.pluginId);
      }
    }
    const siyiSkills = getDemoDroneSkillContributions("alpha-1").filter(
      (s) => s.pluginId === "com.altnautica.siyi-pod",
    );
    expect(siyiSkills.length).toBeGreaterThan(0);
  });

  it("serves exactly the skills each manifest declares, with words for labels", () => {
    const skills = DRONES.flatMap(getDemoDroneSkillContributions);
    for (const release of [SIYI_POD, FOLLOW_ME]) {
      const m = parsed(release);
      const ids = skills.filter((s) => s.pluginId === m.pluginId).map((s) => s.localId);
      expect(ids.sort()).toEqual((m.contributesSkills ?? []).map((s) => s.id).sort());
    }
    for (const s of skills) expect(s.label).not.toMatch(/^skill\./);
    const follow = skills.find((s) => s.localId === "follow-me");
    expect(follow?.params ?? []).toEqual([]);
  });

  it("offers the follow-me target actions from its running install", () => {
    const declared = (parsed(FOLLOW_ME).contributesTargetActions ?? []).map((a) => a.id);
    const followInstalls = installsOf("com.altnautica.follow-me").filter((i) => i.status === "running");
    for (const drone of DRONES) {
      const actions = getDemoDroneTargetActions(drone).filter(
        (a) => a.pluginId === "com.altnautica.follow-me",
      );
      const install = followInstalls.find((i) => i.agentId === drone);
      if (!install) {
        expect(actions).toEqual([]);
        continue;
      }
      expect(actions.map((a) => a.localId).sort()).toEqual([...declared].sort());
      for (const a of actions) expect(a.installId).toBe(install.installId);
    }
  });
});

describe("demo assistant tools", () => {
  it("mirror the follow-me release's tools, permissions and version", () => {
    const m = parsed(FOLLOW_ME);
    const view = getDemoMcpPlugins().find((p) => p.pluginId === m.pluginId);
    expect(view?.version).toBe(m.version);
    expect(view?.tools.map((t) => t.name)).toEqual((m.contributesTools ?? []).map((t) => t.name));
    expect(view?.grantedCaps).toEqual(
      m.permissions.filter((p) => p.half === "agent").map((p) => p.id),
    );
    expect(view?.installedOn).toEqual(installsOf(m.pluginId).map((i) => i.agentId));
  });

  it("lists only extensions that declare tools, under their real ids", () => {
    const ids = getDemoMcpPlugins().map((p) => p.pluginId);
    expect(ids).not.toContain("com.altnautica.thermal-cam");
    expect(ids).not.toContain(parsed(THERMAL).pluginId);
    expect(ids).toEqual(expect.arrayContaining([parsed(SIYI_POD).pluginId, parsed(GIMBAL).pluginId]));
  });
});

describe("demo settings panels", () => {
  beforeEach(() => {
    useSettingsStore.setState({ _hasHydrated: true, demoMode: true, units: "metric" });
    usePluginConfigCache.setState({ values: {} });
  });
  afterEach(() => {
    useSettingsStore.setState({ demoMode: false });
  });

  function renderSettings(pluginId: string) {
    const install = installsOf(pluginId)[0];
    return render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PluginParametersPanel
          droneId={install.agentId}
          pluginId={install.pluginId}
          parameters={install.parameters ?? []}
          sections={install.sections}
        />
      </NextIntlClientProvider>,
    );
  }
  const UNREAD = enMessages.plugins.parameters.unreadNote;

  it.each(RELEASES.map((r) => parsed(r).pluginId).filter((id) => (installsOf(id)[0].parameters ?? []).length > 0))(
    "%s shows no locale key",
    async (pluginId) => {
      const { container } = renderSettings(pluginId);
      await waitFor(() => expect(container.querySelector("[data-param]")).toBeTruthy());
      const words = [...container.querySelectorAll("label, span, h4, button")].map((el) => el.textContent ?? "");
      expect(words.filter((w) => /^[a-z_]+(\.[A-Za-z_]+)+$/.test(w))).toEqual([]);
    },
  );

  it("answers with only what somebody stored, so an untouched setting is not its minimum", async () => {
    const { container } = renderSettings("com.altnautica.follow-me");
    expect(await screen.findByText("Follow distance")).toBeTruthy();
    await waitFor(() => expect(container.querySelector('[data-param="max_speed_mps"]')?.textContent).toContain("Default"));
    expect(container.querySelector('[data-param="follow_distance_m"]')?.textContent).not.toContain("Default");
    const fov = container.querySelector('[data-param="camera_hfov_deg"]');
    expect(fov?.textContent).toContain("Use what the camera reports");
    expect(fov?.querySelector("input")?.value).toBe("");
    expect(screen.queryByText(UNREAD)).toBeNull();
  });

  it("shows one drone whose settings could not be read", async () => {
    renderSettings("com.altnautica.thermal-flir-lepton-usb");
    expect(await screen.findByText(UNREAD)).toBeTruthy();
  });

  it("keeps a saved value with the cockpit closed", async () => {
    renderSettings("com.altnautica.follow-me");
    const gimbal = await screen.findByRole("switch", { name: /gimbal/i });
    await waitFor(() => expect((gimbal as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(gimbal);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
    expect(gimbal.getAttribute("aria-checked")).toBe("false");
  });
});
