# Contributing to Altnautica Command

Thank you for your interest in contributing to Altnautica Command — an open-source ground control station for ArduPilot and multi-protocol drone fleets.

Altnautica Command is licensed under the [GNU General Public License v3.0](LICENSE). By contributing, you agree that your contributions will be licensed under GPLv3.

---

## Prerequisites

- **Node.js 20+** — [nodejs.org](https://nodejs.org)
- **npm** — bundled with Node.js
- **Git**
- **Chrome 89+** — required for WebSerial (hardware connection). Firefox and Safari do not support WebSerial.

---

## Development Setup

```bash
git clone https://github.com/altnautica/ADOSMissionControlGCS.git
cd ADOSMissionControlGCS
npm install
npm run demo    # Start with 5 simulated drones (recommended for development)
npm run dev     # Start without demo data
npm run build   # Production build
npm run lint    # Run ESLint
```

Open [http://localhost:4000](http://localhost:4000) in Chrome.

**Demo mode** (`npm run demo`) runs a full mock flight engine with 5 simulated drones, telemetry streams, and pre-arm check outputs. Use this for UI development — no hardware required.

---

## Project Structure

- App routes `src/app/`; shared UI `src/components/ui/`; Electron wrapper `electron/`.
- FC configuration pages `src/components/fc/pages/` (one specification each,
  listed in `index.ts`), the shell that draws them
  `src/components/fc/workbench/`, the drawings `src/components/fc/visuals/`,
  param loading `src/hooks/use-panel-params.ts`; node home page
  `src/components/command/home/` (`modules.tsx`, `profiles.ts`);
  indicators `src/components/indicators/*Indicator.tsx`.
- Protocol: abstraction `src/lib/protocol/types/core.ts`, other types
  `src/lib/protocol/types/`, parser `mavlink-parser.ts`, adapter
  `mavlink-adapter.ts`, decoders `src/lib/protocol/messages/`, encoders
  `src/lib/protocol/encoders/` (barrel `index.ts`), firmware behavior
  `src/lib/protocol/firmware/{ardupilot,px4,betaflight,inav}.ts`, firmware
  handlers `src/lib/protocol/firmware/<name>.ts`.
- Stores `src/stores/*-store.ts`, large stores split into domain slices
  (`kebab-case-(slice|store).ts` under `src/stores/<domain>/`); connection
  lifecycle `src/stores/drone-manager.ts` (`ManagedDrone`, `bridgeTelemetry()`),
  its links dialled and redialled by the supervisor in `src/lib/fc/session/`;
  telemetry `src/stores/telemetry-store.ts` with `src/lib/ring-buffer.ts`; agent
  connection `src/stores/agent-connection/` and `src/lib/agent/`; ground
  station `src/stores/ground-station/`; fences and rally points
  `src/stores/geofence-store.ts`, `src/stores/rally-store.ts`.
- Demo mode: `src/mock/engine.ts`, `src/mock/mock-protocol.ts`,
  `src/mock/mock-params.ts`.
- Planning: `src/lib/drawing/`, `src/lib/patterns/*-generator.ts`,
  `src/lib/terrain/terrain-provider.ts`; mission I/O `src/lib/formats/`,
  `src/lib/validation/mission-validator.ts`, `src/lib/transforms/`.
  Simulation: `src/components/simulation/`, `src/app/simulate/`.
- Board profiles and timer groups: `src/lib/board-profiles.ts`,
  `src/components/fc/motors/TimerGroupDiagram.tsx`.
- Pairing, sharing and video: `src/app/pair/page.tsx`,
  `src/components/command/nodes/ShareNodeDialog.tsx`,
  `src/hooks/use-video-transport-cascade.ts`.
- Utilities `src/lib/utils.ts`; drawing, patterns, terrain, formats, validation
  and transforms use `kebab-case` files under `src/lib/<area>/`.
- Decomposition examples: `src/stores/ground-station-store.ts` and
  `src/stores/settings-store.ts` are barrels re-exporting per-concern slices,
  `src/components/command/SystemTab.tsx` composes sub-panels, and
  `src/components/onboarding/WelcomeModal.tsx` composes per-step components.

---

## Code Style and Conventions

### TypeScript
- **Strict mode is on** — no `any` types. Use `unknown` and narrow explicitly.
- Explicit return types on all public APIs and exported functions.
- Prefer `interface` for object shapes, `type` for unions and aliases.

### Styling
- **Tailwind v4** — CSS-first configuration with design tokens.
- No arbitrary values (`w-[347px]`) where a design token exists. Use the token.
- Dark-first — all components must look correct on the dark theme.

### State Management
- **Zustand** for all application state. One store per domain.
- **Ring buffers** for telemetry data (telemetry-store) — fixed-size circular arrays to cap memory usage.
- Never use `useState` for data that needs to be shared across components. Put it in a store.
- Store files live in `src/stores/`. One file per store.

### Protocol Layer
- **`DroneProtocol` interface** is the only entry point for FC communication — never import MAVLink primitives directly from components or stores.
- All panel writes go through `protocol.setParameter()`.
- ArduPilot auto-saves parameters to EEPROM on `PARAM_SET` (confirmed from `GCS_Param.cpp`). You do not need to call `commitParamsToFlash()` for ArduPilot, but the call is retained as a belt-and-suspenders measure for non-ArduPilot firmware.

### FC configuration pages
- A page is an `FcPageSpec`: groups of parameters and a drawing beside them. The workbench reads, checks ranges, saves, and asks before unsaved edits are left.
- Name parameters by their current name; renames per firmware go in `src/lib/fc/param-renames.ts`. `tests/unit/fc-page-params.test.tsx` fails on a name the bundled metadata does not have.
- A value the vehicle has not reported shows as a dash, never 0.
- A tool that does not fit a specification is a component in the page list; it uses `FcPage` and saves through `useParamPanelActions`.
- Wrap write operations in `DisconnectGuard` (prevents writes when connection is lost) and `useArmedLock` (prevents writes when vehicle is armed) where appropriate.

---

## Recipes

**New FC configuration page.** Write a specification in
`src/components/fc/pages/my-page.ts` (`ap-esc.ts` is a short example): an `id`,
`fcPages.*` title and help keys, a `visual`, and `groups` of `fields(...)` or a
`match` pattern. List it in `pages/index.ts` with its section, icon, `fcNav.*`
label and a `when` gate (firmware, capability, vehicle class). Add the strings to
`locales/en.json`, add mock values for new parameters in
`src/mock/mock-params.ts`, run `tests/unit/fc-page-params.test.tsx`, and open the
page in `npm run demo`.

**New node home tab or view.** Register it in
`src/components/command/home/modules.tsx` and place it per profile in
`profiles.ts`.

**New MAVLink decoder.** List the message in the agent's
`crates/ados-protocol/mavlink-wire.toml` and run its codegen (it regenerates
`src/lib/protocol/mavlink-wire.generated.ts` with the `CRC_EXTRA` and payload
length), and add a `decodeX(dv)` in the matching
`src/lib/protocol/messages/*.ts` file. Define the callback type under
`src/lib/protocol/types/`, add `onMyNew()` to `DroneProtocol`, add the handler
in `src/lib/protocol/handlers/`, wire it in
`mavlink-adapter-frame-handlers.ts` with its callback array in
`mavlink-adapter-callbacks.ts`, add a stub in `src/mock/mock-protocol.ts`, add
an encoder when the message is outbound, and bridge telemetry through
`bridgeTelemetry()`.

**New Zustand store.** Create `src/stores/my-new-store.ts`, define state and
action interfaces, use plain `create<State>()` unless middleware is genuinely
needed, use `RingBuffer<T>` with a fixed capacity for telemetry, add `clear()`
for connection reset, wire into `bridgeTelemetry()` if it receives protocol
callbacks, and consume it with selectors.

**New indicator.** Create `src/components/indicators/MyNewIndicator.tsx` with
`"use client"`, subscribe with a selector, use `useTelemetryFreshness()` for
stale-data detection, keep it small and single-concern, and use the
`text-status-{success,warning,error}` tokens.

**New board profile.** Add a `BoardProfile` entry in `src/lib/board-profiles.ts`,
set `boardIds` from the ArduPilot hwdef board config for auto-detection, map
every output to its STM32 timer group in `timerGroups`, set `protocols` per
group (`PWM`, `DShot`, or `Both`), add `outputNotes` for special pads, and
verify the timer-group diagram renders correctly.

**New pattern generator.** Create a pure function in
`src/lib/patterns/my-pattern-generator.ts`, define its config in
`src/lib/patterns/types.ts`, return a `PatternResult`, register it in
`src/lib/patterns/index.ts`, and add controls plus preview rendering in the
planner components.

**New file format.** Add a parser (and exporter) in `src/lib/formats/`, register
detection and export in `src/lib/mission-io.ts`, surface it in the plan
library (`src/components/library/FlightPlanLibrary.tsx` for import,
`PlanContextMenu.tsx` for export), and handle coordinate order: KML is
`lon,lat,alt` while waypoints are `lat,lon`.

---

## Pull Request Guidelines

- Fork the repo and create a feature branch from `main`. Use a descriptive branch name: `feat/rc-trim-panel`, `fix/mavlink-heartbeat-timeout`.
- Keep PRs focused — **one feature or fix per PR**. Large PRs are hard to review and slow to merge.
- Write a clear description: what changed, why it changed, and how to test it.
- **Test with `npm run demo`** to verify your changes work against simulated drone data.
- **Test with real hardware** if your changes touch the protocol layer, calibration flows, or any pre-arm check logic.
- Run `npm run build` — ensure no TypeScript compilation errors.
- Run `npm run lint` — ensure no ESLint errors.
- Do not bump `package.json` version yourself — maintainers handle releases.

---

## Issue Reporting

Use [GitHub Issues](https://github.com/altnautica/ADOSMissionControlGCS/issues) for bugs and feature requests.

**For bug reports, include:**
- Browser and version (must be Chrome 89+ for WebSerial features)
- Operating system
- Firmware type and version (ArduPilot, Betaflight, iNav) if hardware-related
- Steps to reproduce
- Expected vs actual behavior
- Screenshot or screen recording if the issue is visual
- MAVLink Inspector output if the issue is protocol-related

**For feature requests, include:**
- The use case you are trying to solve
- What firmware / hardware you are targeting
- Any reference implementations (QGC, Mission Planner, Betaflight Configurator)

---

## License

By contributing to Altnautica Command, you agree that your contributions will be licensed under the [GNU General Public License v3.0](LICENSE).
