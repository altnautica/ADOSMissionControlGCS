"use client";

/**
 * @module ground-station/GsPage
 * @description The frame of a node tab that holds settings: the scrolling
 * page, the change bar at its foot and the banner that says what still waits
 * for a restart. Edits belong to one node, so another node starts without them.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { RestartBanner } from "@/components/command/settings/RestartBanner";
import { SettingsForm, type FormConfig } from "@/components/command/settings/SettingsForm";
import { Page } from "@/components/ui/page";
import { nodeIdForDevice } from "@/lib/agent/node-id";

export function GsPage({ id, nodeDeviceId, node, title, help, actions, children }: {
  /** Names the tab to the unsaved-changes guard. */
  id: string;
  nodeDeviceId: string | null;
  /** The node's config, for a tab that has config fields. */
  node?: FormConfig;
  title: string;
  help?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SettingsForm key={nodeDeviceId} panelId={`node-${id}:${nodeDeviceId ?? ""}`} node={node}>
      <Page variant="wide" title={title} help={help} actions={actions}>
        {node && nodeDeviceId && <RestartBanner nodeId={nodeIdForDevice(nodeDeviceId)} nodeDeviceId={nodeDeviceId} />}
        {children}
      </Page>
    </SettingsForm>
  );
}
