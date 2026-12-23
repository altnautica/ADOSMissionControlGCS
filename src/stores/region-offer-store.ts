/**
 * @module stores/region-offer-store
 * @description The node that was just paired, while Mission Control may still
 * offer to set the operator's region on its radio. Held outside the pairing
 * card because the page showing that card can close as the node connects.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

interface PairedNode {
  deviceId: string;
  name: string;
}

interface RegionOfferState {
  node: PairedNode | null;
  offerFor: (node: PairedNode) => void;
  clear: () => void;
}

export const useRegionOfferStore = create<RegionOfferState>((set) => ({
  node: null,
  offerFor: (node) => set({ node }),
  clear: () => set({ node: null }),
}));
