/**
 * Video slice for the persisted settings store. Owns the video transport
 * mode (auto / lan-whep / off).
 *
 * @license GPL-3.0-only
 */

import type { SettingsSliceFactory, SettingsStoreState } from "./types";

export const videoDefaults: Partial<SettingsStoreState> = {
  videoTransportMode: "auto",
};

export const createVideoActions: SettingsSliceFactory<
  Pick<SettingsStoreState, "setVideoTransportMode">
> = (set) => ({
  setVideoTransportMode: (videoTransportMode) => set({ videoTransportMode }),
});
