/**
 * Renders a node settings page inside the form that owns its config, drafts and
 * writes, the way the Agent page does.
 *
 * @license GPL-3.0-only
 */

import type { ReactElement } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { SettingsForm } from "@/components/command/settings/SettingsForm";
import type { SetConfigValue } from "@/components/command/settings/use-node-config";
import { renderWithIntl } from "./intl-wrapper";

interface FormOptions {
  config?: Record<string, unknown> | null;
  readOnly?: boolean;
  loading?: boolean;
  setValue?: (key: string, value: string) => Promise<unknown>;
}

export function inSettingsForm(
  page: ReactElement,
  { config = null, readOnly = false, loading = false, setValue = async () => true }: FormOptions = {},
): ReactElement {
  return (
    <SettingsForm
      panelId="test-page"
      config={config}
      loading={loading}
      readOnly={readOnly}
      setValue={setValue as SetConfigValue}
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
