/**
 * Static defaults for the persisted settings store.
 *
 * Lives apart from the store itself so the migration module and the test
 * suite can pull them in without having to import every action and reactive
 * hook from settings-store.ts.
 *
 * @license GPL-3.0-only
 */

import type { ParamColumnVisibility } from "@/stores/settings-store-types";

export const DEFAULT_PARAM_COLUMNS: ParamColumnVisibility = {
  index: true,
  name: true,
  description: false,
  value: true,
  range: true,
  units: true,
  type: false,
  options: true,
};
