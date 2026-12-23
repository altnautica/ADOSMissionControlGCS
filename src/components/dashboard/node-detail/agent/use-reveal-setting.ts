/**
 * @module node-detail/agent/use-reveal-setting
 * @description Brings the row of one config key into view and focuses its
 * control. The page that holds the row may still be loading, so the row is
 * waited for, for a few seconds.
 * @license GPL-3.0-only
 */

import { useEffect, type RefObject } from "react";
import type { SettingFocus } from "@/components/command/settings/settings-nav";
import { revealInScroller } from "@/lib/reveal";

const WAIT_MS = 4000;

export function useRevealSetting(panel: RefObject<HTMLElement | null>, focus: SettingFocus | null): void {
  useEffect(() => {
    const root = panel.current;
    if (!root || focus === null) return;
    let shown = false;
    const reveal = () => {
      const row = root.querySelector<HTMLElement>(`[data-config-key="${CSS.escape(focus.key)}"]`);
      if (!row) return false;
      // Not any button: the row's help button is there before its control.
      const control = row.querySelector<HTMLElement>("input, [role=switch], [role=combobox]");
      // A placeholder has no control yet, and a read-only row never gets one.
      if (!shown || control) revealInScroller(row);
      shown = true;
      control?.focus({ preventScroll: true });
      return control !== null;
    };
    if (reveal()) return;
    const observer = new MutationObserver(() => {
      if (reveal()) observer.disconnect();
    });
    observer.observe(root, { childList: true, subtree: true });
    const timer = setTimeout(() => observer.disconnect(), WAIT_MS);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [panel, focus]);
}
