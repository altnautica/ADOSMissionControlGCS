type Catalog = Record<string, unknown>;
type Groups = Record<string, readonly string[]>;

/** The messages of every group: `{ [group]: catalog }`. */
export function splitCatalog(catalog: Catalog, groups: Groups): Record<string, Catalog>;
/** Write every language's groups under `src/generated/locales/`. */
export function splitLocales(): void;
/** Split now and again whenever a catalog changes. For the dev server. */
export function watchLocales(): void;
