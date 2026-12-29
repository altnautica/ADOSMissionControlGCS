"use client";

/**
 * @module fc/inav/MixerPage
 * @description iNav's motor and servo mixer, for the profile picked in the title row.
 * The firmware ends each table at the first empty rule, so an empty one cannot
 * be saved in the middle.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumberCell, RemoveButton, SelectCell, TABLE, removeAt, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { inavMixerFields } from "@/components/fc/pages/inav-table-fields";
import { NO_SETTINGS, heldChanges, readHeld, useHeldFields, type HeldSettings } from "@/components/fc/msp/held-fields";
import { INavMixerProfile } from "@/components/fc/workbench/ProfilePicker";
import { countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { MixerVisual } from "@/components/fc/visuals/MixerVisual";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavMixer, INavServoMixerRule, MotorMixerRule } from "@/lib/protocol/types/inav";


interface MixerTables {
  motors: MotorMixerRule[];
  servos: INavServoMixerRule[];
  mixer: INavMixer | null;
  held: HeldSettings;
}

const EMPTY: MixerTables = { motors: [], servos: [], mixer: null, held: NO_SETTINGS };
const NEW_MOTOR: MotorMixerRule = { throttle: 1, roll: 0, pitch: 0, yaw: 0 };
const NEW_SERVO: INavServoMixerRule = { targetChannel: 0, inputSource: 0, rate: 100, speed: 0, conditionId: -1 };

/** `inputSource_e`. */
const channels = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `Channel ${from + i}`);
const INPUTS: readonly string[] = [
  "Stabilized roll", "Stabilized pitch", "Stabilized yaw", "Stabilized throttle", "RC roll", "RC pitch", "RC yaw", "RC throttle",
  ...channels(5, 8), "Gimbal pitch", "Gimbal roll", "Flaps", ...channels(9, 16),
  "Stabilized roll +", "Stabilized roll -", "Stabilized pitch +", "Stabilized pitch -", "Stabilized yaw +", "Stabilized yaw -", "Maximum",
  ...Array.from({ length: 8 }, (_, i) => `Global variable ${i}`), "Mixer transition",
  "Head tracker pan", "Head tracker tilt", "Head tracker roll", ...channels(17, 34), "Mixer switch helper",
];
const INPUT_OPTIONS = INPUTS.map((label, code) => ({ value: String(code), label }));
const inputName = (source: number) => INPUTS[source] ?? `Input ${source}`;
/** iNav MAX_LOGIC_CONDITIONS. */
const CONDITIONS = 64;
const SERVO_CHANNELS = 18;

const read = async (protocol: DroneProtocol): Promise<MixerTables> => {
  const inav = inavOf(protocol);
  const [motors, servos, mixer] = await Promise.all([inav.downloadMotorMixer(), inav.downloadServoMixer(), inav.getMixerConfig()]);
  return { motors, servos, mixer, held: await readHeld(protocol, inavMixerFields) };
};

const count = (draft: MixerTables, saved: MixerTables) =>
  countRows(draft.motors, saved.motors) + countRows(draft.servos, saved.servos) + heldChanges(draft.held, saved.held);

export function MixerPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const fields = useHeldFields(inavMixerFields);
  const write = useCallback(async (protocol: DroneProtocol, draft: MixerTables, saved: MixerTables) => {
    await fields.write(protocol, draft.held, saved.held);
    const inav = inavOf(protocol);
    if (countRows(draft.motors, saved.motors) > 0) {
      await inav.uploadMotorMixer(draft.motors);
      // The servo rules are loaded as they arrive, the motor ones at start.
      noteRestartNeeded(protocol, t("motorRules"));
    }
    if (countRows(draft.servos, saved.servos) > 0) await inav.uploadServoMixer(draft.servos);
  }, [t, fields]);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<MixerTables>({
    id: "inav-mixer-profile", initial: EMPTY, read, write, count,
    problem: ({ motors, servos, held }, before) => {
      const motor = motors.findIndex((r) => r.throttle === 0);
      if (motor >= 0) return t("motorEmpty", { n: motor + 1 });
      const servo = servos.findIndex((r) => r.rate === 0);
      return servo >= 0 ? t("servoEmpty", { n: servo + 1 }) : fields.problem(held, before.held);
    },
    confirm: (next, before) => (next.held.values.get("platform_type") === before.held.values.get("platform_type") ? null : t("platformAsk")),
  });
  const { motors, servos, mixer } = draft;
  const setMotors = (next: MotorMixerRule[]) => setDraft((d) => ({ ...d, motors: next }));
  const setServos = (next: INavServoMixerRule[]) => setDraft((d) => ({ ...d, servos: next }));
  const conditions = [
    { value: "-1", label: t("always") },
    ...Array.from({ length: CONDITIONS }, (_, i) => ({ value: String(i), label: t("whileCondition", { n: i }) })),
  ];
  const locked = page.loading;
  return (
    <FcPage
      id="inav-mixer-profile"
      title={tPage("mixer")}
      help={tPage("mixerHelp")}
      actions={<INavMixerProfile reload={page.onRefresh} />}
      visual={<MixerVisual motors={motors} servos={servos} inverted={mixer?.motorDirectionInverted ?? false} inputName={inputName} />}
      {...page}
    >
      <div className="flex flex-col gap-3">
        <Card
          title={t("motorRules")}
          help={t("motorRulesHelp")}
          state={hasLoaded ? "ready" : "loading"}
          className="h-auto"
          trailing={mixer && <span className="text-xs text-text-tertiary">{t("used", { used: motors.length, max: mixer.maxSupportedMotors })}</span>}
        >
          {motors.length > 0 && (
            <table className={TABLE}>
              <thead><tr><th className="w-6">#</th><th>{t("throttle")}</th><th>{t("roll")}</th><th>{t("pitch")}</th><th>{t("yaw")}</th><th className="w-8" /></tr></thead>
              <tbody>
                {motors.map((rule, i) => (
                  <tr key={i}>
                    <td className="font-mono text-text-tertiary">{i + 1}</td>
                    {(["throttle", "roll", "pitch", "yaw"] as const).map((term) => (
                      <td key={term}>
                        <NumberCell label={`${t(term)} ${i + 1}`} value={rule[term]} min={-2} max={2} step={0.05} integer={false} disabled={locked}
                          onChange={(v) => setMotors(replaceAt(motors, i, { [term]: v }))} />
                      </td>
                    ))}
                    <td><RemoveButton label={t("removeRule", { n: i + 1 })} disabled={locked} onClick={() => setMotors(removeAt(motors, i))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Button variant="secondary" size="sm" className="mt-2 self-start" icon={<Plus size={13} />}
            disabled={locked || !mixer || motors.length >= mixer.maxSupportedMotors} onClick={() => setMotors([...motors, NEW_MOTOR])}>
            {t("addMotor")}
          </Button>
        </Card>
        <Card
          title={t("servoRules")}
          help={t("servoRulesHelp")}
          state={hasLoaded ? "ready" : "loading"}
          className="h-auto"
          trailing={mixer && <span className="text-xs text-text-tertiary">{t("used", { used: servos.length, max: 2 * mixer.maxSupportedServos })}</span>}
        >
          {servos.length > 0 && (
            <div className="overflow-x-auto">
              <table className={TABLE}>
                <thead><tr><th className="w-16 min-w-16">{t("servo")}</th><th>{t("input")}</th><th className="w-18 min-w-18 whitespace-nowrap">{t("weight")}</th><th className="w-16 min-w-16">{t("speed")}</th><th>{t("condition")}</th><th className="w-8" /></tr></thead>
                <tbody>
                  {servos.map((rule, i) => (
                    <tr key={i}>
                      <td><NumberCell label={`${t("servo")} ${i + 1}`} value={rule.targetChannel} min={0} max={SERVO_CHANNELS - 1} disabled={locked} onChange={(v) => setServos(replaceAt(servos, i, { targetChannel: v }))} /></td>
                      <td><SelectCell className="min-w-28" label={`${t("input")} ${i + 1}`} value={rule.inputSource} options={INPUT_OPTIONS} disabled={locked} onChange={(v) => setServos(replaceAt(servos, i, { inputSource: v }))} /></td>
                      <td><NumberCell label={`${t("weight")} ${i + 1}`} value={rule.rate} min={-1000} max={1000} disabled={locked} onChange={(v) => setServos(replaceAt(servos, i, { rate: v }))} /></td>
                      <td><NumberCell label={`${t("speed")} ${i + 1}`} value={rule.speed} min={0} max={255} disabled={locked} onChange={(v) => setServos(replaceAt(servos, i, { speed: v }))} /></td>
                      <td><SelectCell className="min-w-24" label={`${t("condition")} ${i + 1}`} value={rule.conditionId} options={conditions} disabled={locked} onChange={(v) => setServos(replaceAt(servos, i, { conditionId: v }))} /></td>
                      <td><RemoveButton label={t("removeRule", { n: i + 1 })} disabled={locked} onClick={() => setServos(removeAt(servos, i))} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Button variant="secondary" size="sm" className="mt-2 self-start" icon={<Plus size={13} />}
            disabled={locked || !mixer || servos.length >= 2 * mixer.maxSupportedServos} onClick={() => setServos([...servos, NEW_SERVO])}>
            {t("addServo")}
          </Button>
        </Card>
        {fields.cards(draft.held, saved.held, locked, (next) => setDraft((d) => ({ ...d, held: next(d.held) })))}
      </div>
    </FcPage>
  );
}
