/**
 * @module fc/scripts/starter-scripts
 * @description Small ArduPilot Lua scripts to add, run and adapt. One that
 * reads a scripting user parameter names it, so adding the script can set it.
 * They use the stable part of ArduPilot's scripting API (`gcs:send_text`,
 * `battery:*`, `rc:*`, `arming:*`).
 * @license GPL-3.0-only
 */

export interface StarterScript {
  /** `fcScripts.starter.*` key of its name, what it does and what its parameter means. */
  id: "hello" | "battery" | "channel" | "arming";
  /** Name it gets in the vehicle's scripts folder. */
  filename: string;
  body: string;
  /** The parameter the script reads, and the value it starts with. */
  param?: { name: string; value: number };
}

const HELLO = `-- ADOS starter script: prints a heartbeat line once a second.
-- Upload smoke test — confirms the scripting VM is running.
function update()
  gcs:send_text(6, "ADOS: scripting is alive")
  return update, 1000
end

return update, 1000
`;

const BATTERY = `-- ADOS starter script: announces pack voltage, warns below SCR_USER1 volts.
local WARN_V = param:get('SCR_USER1') or 14.0

function update()
  local v = battery:voltage(0)
  if v then
    if v < WARN_V then
      gcs:send_text(4, string.format("ADOS: LOW BATTERY %.2fV", v))
    else
      gcs:send_text(6, string.format("ADOS: battery %.2fV", v))
    end
  end
  return update, 5000
end

return update, 5000
`;

const RC_WATCH = `-- ADOS starter script: reports when the watched RC channel (SCR_USER2) goes high.
local CH = math.floor(param:get('SCR_USER2') or 7)
local last = false

function update()
  local pwm = rc:get_pwm(CH)
  if pwm then
    local high = pwm > 1700
    if high ~= last then
      last = high
      gcs:send_text(6, string.format("ADOS: RC%d %s", CH, high and "HIGH" or "low"))
    end
  end
  return update, 200
end

return update, 200
`;

const ARM_GREETER = `-- ADOS starter script: announces when the vehicle arms or disarms.
local was_armed = false

function update()
  local now = arming:is_armed()
  if now ~= was_armed then
    was_armed = now
    gcs:send_text(6, now and "ADOS: armed" or "ADOS: disarmed")
  end
  return update, 500
end

return update, 500
`;

export const STARTER_SCRIPTS: readonly StarterScript[] = [
  { id: "hello", filename: "ados_hello_world.lua", body: HELLO },
  { id: "battery", filename: "ados_battery_announce.lua", body: BATTERY, param: { name: "SCR_USER1", value: 14 } },
  { id: "channel", filename: "ados_rc_watch.lua", body: RC_WATCH, param: { name: "SCR_USER2", value: 7 } },
  { id: "arming", filename: "ados_arm_greeter.lua", body: ARM_GREETER },
];
