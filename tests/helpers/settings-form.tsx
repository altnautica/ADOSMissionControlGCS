/**
 * Renders a node settings page inside the form that owns its config, drafts and
 * writes, the way the Agent page does.
 *
 * @license GPL-3.0-only
 */

import type { ReactElement } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { SettingsForm } from "@/components/command/settings/SettingsForm";
import type { SetConfigValue, SetConfigValues } from "@/components/command/settings/use-node-config";
import { flattenConfigSchema, type ConfigSchema } from "@/lib/agent/config-schema";
import { AgentArmedRefusal } from "@/lib/agent/agent-client/transport";
import demoSchema from "@/mock/agent/config-schema.json";
import { renderWithIntl } from "./intl-wrapper";

/** The schema a real agent serves. */
export const AGENT_SCHEMA: ConfigSchema = flattenConfigSchema(demoSchema);

interface FormOptions {
  config?: Record<string, unknown> | null;
  schema?: ConfigSchema | null;
  readOnly?: boolean;
  loading?: boolean;
  setValue?: (key: string, value: string, opts?: { force?: boolean }) => Promise<unknown>;
  /** Saves the drafts; by default each goes through `setValue`. */
  setValues?: SetConfigValues;
  refresh?: () => Promise<boolean>;
}

export function inSettingsForm(
  page: ReactElement,
  {
    config = null, schema = AGENT_SCHEMA, readOnly = false, loading = false,
    setValue = async () => true, setValues, refresh = async () => true,
  }: FormOptions = {},
): ReactElement {
  const each: SetConfigValues = async (changes, opts) => {
    const landed: string[] = [];
    let readBack = true;
    for (const { key, value } of changes) {
      try {
        const read = await (opts ? setValue(key, value, opts) : setValue(key, value));
        readBack = readBack && read !== false;
        landed.push(key);
      } catch (failure) {
        if (failure instanceof AgentArmedRefusal) throw failure;
        return { landed, failure, notApplied: null, readBack };
      }
    }
    return { landed, failure: null, notApplied: null, readBack };
  };
  return (
    <SettingsForm
      panelId="test-page"
      node={{ config, schema, loading, readOnly, setValue: setValue as SetConfigValue, setValues: setValues ?? each, refresh }}
    >
      {page}
    </SettingsForm>
  );
}

export function renderSettingsPage(page: ReactElement, options?: FormOptions) {
  return renderWithIntl(inSettingsForm(page, options));
}

/** Type into the field named `label` and press the page's Save. */
export function editAndSave(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}
