# AGENTS.md - ADOS Mission Control

Agent instructions for ADOS Mission Control, the open-source browser and
desktop ground control station. Keep changes typed, demo-compatible and
focused on the operator workflow being touched.

## Stack and Commands

- Next.js 16 App Router, React 19, TypeScript strict, Tailwind v4, Zustand 5,
  Electron 44. License GPL-3.0-only. No backend: all data is local to the
  browser or the desktop app. Port `4000` for dev, demo and production.
- Protocol: custom MAVLink v2 binary parser and encoder behind the
  `DroneProtocol` abstraction, plus an MSPv1/MSPv2 codec with iNav decoders and
  a name-based settings client. Firmware: ArduPilot, PX4, Betaflight, iNav.

```bash
npm run dev
npm run demo                       # UI work, unless the task needs real hardware
npm run build                      # routing, dynamic imports, generated types, production-only behavior
npm run lint
npm run typecheck
npm test -- --run [path/to/test]
npx eslint path/to/file.ts path/to/file.tsx
npm run desktop:dev
npm run electron:compile           # Electron-only changes
```

Use the focused commands first when they cover the touched surface.

## Architecture

Source map: `CONTRIBUTING.md` § Project Structure; recipes for a new FC panel,
MAVLink decoder, store, indicator, board profile, pattern generator or file
format: `CONTRIBUTING.md` § Recipes. Fixed points:

- Protocol abstraction `src/lib/protocol/types/core.ts`; connection lifecycle
  `src/stores/drone-manager.ts` (`ManagedDrone`, `bridgeTelemetry()`); dialling,
  redialling and ending every vehicle link `src/lib/fc/session/`; demo mode
  `src/mock/`.
- Local-first data: paired nodes (`src/stores/local-nodes-store.ts`), flight
  history, logs, signing keys and settings persist in browser storage; file
  backup in `src/lib/backup/`.
- Node reach: `src/lib/nodes/target-reach.ts` decides how a node base URL is
  reached (direct, the `/api/lan-pair/*` proxy on http pages, or refused on
  https pages). Remote reach is the operator's Tailscale network at
  `https://<node>.<tailnet>.ts.net`; the Remote access page is
  `src/components/command/settings/remote-access/`.

## Coding Rules

- Avoid `any`; use domain types or `unknown` with narrowing at boundaries.
  Interactive App Router components need `"use client"`.
- Flight-controller operations go through `DroneProtocol`; components never
  call MAVLink or MSP helpers directly.
- A configuration page is a specification in `src/components/fc/pages/`, listed
  in `pages/index.ts` and drawn by `src/components/fc/workbench/`, which owns
  reading, range checks, the armed lock, the save bar and the leave guard. Save to RAM and commit to
  flash through `useParamPanelActions` (`src/hooks/use-param-panel-actions.ts`).
  An ESLint `no-restricted-syntax` rule under `src/components/fc/**` rejects a
  raw `await saveAllToRam()` or `await commitToFlash()`; only
  `CompassPreflightChecks.tsx`, `useCalibrationEngine.ts` and
  `use-flight-mode-params.ts` are exempt.
- Telemetry time series use bounded ring buffers (`RingBuffer<T>`), never
  unbounded arrays. Subscribe to Zustand with selectors, never a broad
  `useStore()`.
- `src/lib/agent/agent-api.generated.ts` is emitted by the agent's
  `ados-capabilities-codegen` from `ADOSDroneAgent/schemas/api/*.schema.json`
  (the agent serves no OpenAPI): change the schema and rerun the codegen.
- ArduPilot writes `PARAM_SET` straight to EEPROM. `commitParamsToFlash()`
  fires `MAV_CMD_PREFLIGHT_STORAGE` as a belt-and-braces step and is
  fire-and-forget; never block on its ACK.
- Real hardware is the primary test target; demo mode is for UI development.
  Keep demo mode working: add mock params, mock telemetry or protocol stubs
  when the changed UI needs them.
- Persisted Zustand stores wrapped in `persist({ name, version, ... })` export a
  `migrate(persisted, version)` handler. Bump `version` and add a branch the
  moment the persisted shape changes.
- Extension installs verify the archive signature against the first-party keys
  plus the signer keys enrolled on the paired node. Unsigned archives install
  only with Developer mode on (Settings > Extensions, persisted
  `pluginDeveloperMode`, default off).
- UI: the shared `<Select>`, not native `<select>`; design tokens and dark-theme
  variables, no hardcoded colors; guard flight-affecting actions with disabled
  states, armed-state locks or confirmations matching nearby panels; stable
  dimensions so live telemetry never shifts layout.
- Files near 300 lines (generated files, fixtures, data tables and vendored code
  excepted); mark an exemption with `// Exempt from 300 LOC soft rule: <reason>`.
  Barrels re-exporting per-concern slices: `src/stores/ground-station-store.ts`,
  `src/stores/settings-store.ts`.
- Naming: panels `PascalCase` + `Panel`, indicators `PascalCase` + `Indicator`,
  stores `kebab-case-store.ts` (slices `src/stores/<domain>/`), hooks
  `use-kebab-case` in `src/hooks/`, decoders `decodeX(dv)` dispatched from
  `src/lib/protocol/handlers/` via `mavlink-adapter-frame-handlers.ts`.

## Gotchas

- `getParameter()` returns `{ value, type, index, count }`, not a number.
- All mock params use `type: 9` (`MAV_PARAM_TYPE_REAL32`), matching ArduPilot
  even for integer-valued params.
- `paramNames` must be a stable module-level constant: `usePanelParams`
  memoizes on the array reference, so an inline array re-renders forever.
  `readonly string[]` means `as const` works without spreading.
- `optionalParams` fail silently and set no error state; use them for params
  that exist only on some firmware builds.
- A wrong `CRC_EXTRA` makes every frame for that message fail CRC silently.
- `RingBuffer.toArray()` allocates on every call; memoize it in render paths.
- `isDemoMode()` checks both `NEXT_PUBLIC_DEMO_MODE=true` and `?demo=true`.
  Never import from `src/mock/` in a production code path.
- On an https page only `https:` node addresses (a Tailscale `.ts.net` URL)
  are reachable; http pages and the desktop app reach LAN agents directly.
- WebSerial is Chromium-only; feature-detect `navigator.serial`.
- Zustand `getState()` is synchronous: use it in callbacks and event handlers,
  selectors in components.
- Electron uses `127.0.0.1` everywhere, never `localhost`: macOS can resolve
  `localhost` to `::1` and the standalone server listens on IPv4 only.
- The terrain provider caches by lat/lon rounded to four decimals and falls back
  to elevation 0 offline. Pattern generators are pure functions with no store
  access. The drawing manager is not a React component; it drives the Leaflet
  map directly and is cleaned up on unmount.

## Verification

- UI-only change: focused ESLint on touched files, focused Vitest when behavior
  changed. Store, hook, parser, protocol, terrain or simulation logic: add or
  update focused Vitest coverage. Keep coverage at or above the thresholds in
  `vitest.config.ts`.
- Route, build config, dynamic import or Electron change: `npm run build`
  (plus `npm run electron:compile` for Electron).
- Demo-visible workflow: smoke with `npm run demo`; real browser flows use
  Playwright for the affected route only.
- Before finalizing, run `git diff --check` and report skipped checks.
- Cross-repo: agent API or telemetry shape changes need regenerated types here;
  node settings pages (`src/components/command/settings/`) have counterparts in
  the agent web dashboard and terminal UI; extension host changes preserve
  declared slots, permissions and host contracts for `ADOSExtensions`; setup or
  workflow changes may need the public Documentation updated.

## Working in the Open

This is a public repository: every commit, diff and branch is visible once
pushed and stays in history. Review what a change contains before committing.

- No secrets (keys, tokens, passwords, certificates, `.env` files); generated
  secrets live only in gitignored files, and a committed secret is rotated.
- No real deployment detail (hostnames, IPs, tunnel names, device ids, account
  names); use `example-oem`, `cloud.example.com`, `192.168.1.50`,
  `mycompany-fleet`.
- No other people's data: personal names, emails, customer or employer names,
  real flight logs or GPS traces. Fixtures, mocks, snapshots, sample JSON and
  locale strings are published too.
- Third-party source is vendored with its license intact, never pasted into our
  modules. Keep contributions technical: no commercial, pricing or roadmap
  commentary. Comments, log strings, commit messages and PR titles stay bland
  and factual.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
