/**
 * Recording at arming or on connect, sending the theme to nodes, and spoken
 * prompts can each be switched from Settings.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";
import messages from "../../../../locales/en.json";
import { NotificationsSection } from "../NotificationsSection";
import { RecordingCard } from "../RecordingCard";
import { ThemeSection } from "../ThemeSection";
import { useCockpitPrefsStore } from "@/stores/cockpit-prefs-store";
import { useSettingsStore } from "@/stores/settings-store";

const flip = (name: string) => fireEvent.click(screen.getByRole("switch", { name }));

afterEach(cleanup);

describe("settings switches", () => {
  it("record at arming off, record on connect on", () => {
    useSettingsStore.setState({ autoRecordOnArm: true, autoRecordOnConnect: false });
    renderWithIntl(<RecordingCard />);
    flip(messages.data.recording.onArm);
    flip(messages.data.recording.onConnect);
    expect(useSettingsStore.getState()).toMatchObject({ autoRecordOnArm: false, autoRecordOnConnect: true });
  });

  it("sending the theme to nodes off", () => {
    useSettingsStore.setState({ pushThemeToAgents: true });
    renderWithIntl(<ThemeSection />);
    flip(messages.settings.theme.pushToNodes);
    expect(useSettingsStore.getState().pushThemeToAgents).toBe(false);
  });

  it("spoken prompts, only while alert sounds are on", () => {
    useSettingsStore.setState({ audioEnabled: false });
    useCockpitPrefsStore.setState({ voicePrompts: true });
    renderWithIntl(<NotificationsSection />);
    flip(messages.notifications.voicePrompts);
    expect(useCockpitPrefsStore.getState().voicePrompts).toBe(true);
    flip(messages.notifications.enableAudio);
    flip(messages.notifications.voicePrompts);
    expect(useCockpitPrefsStore.getState().voicePrompts).toBe(false);
  });
});
