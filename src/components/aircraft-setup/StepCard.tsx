"use client";

/**
 * @module aircraft-setup/StepCard
 * @description One flight-controller setup step, drawn generically from the
 * agent's step schema: title and body (spec text keys with the step's args),
 * the pose / motor-order picture, a progress ring, the motor or surface
 * question, operator inputs, the parameters the step will write (each with
 * what it is for), live values, blockers, the result, and the action
 * buttons with their confirm tier (tap, 1.5 s hold, or a hold that reads
 * "Propellers are removed"). The closing `ados_intro` step is the same data in
 * the "Meet ADOS Pilot" layout.
 * @license GPL-3.0-only
 */

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2, CircleDashed, Gamepad2, Loader2, MinusCircle, Navigation, ShieldCheck, TriangleAlert, XCircle } from "lucide-react";

import { HoldButton } from "@/components/cockpit/v2/HoldButton";
import { isCancelled, resultRows } from "@/lib/fc-setup/overview";
import { inputArgs, liveRows, outputQuestion } from "@/lib/fc-setup/parse";
import { motorOrderMarkup, setupImageUrl, setupRefusalText, setupText } from "@/lib/fc-setup/strings";
import { HOLD_CONFIRM_MS, type ActionStyle, type SetupAction, type SetupStep, type SetupValue, type StepInput } from "@/lib/fc-setup/types";
import { cn } from "@/lib/utils";

import { InputField } from "./StepInputs";
import { ParamTable, ValueTable } from "./StepValues";
import { useSvgText } from "./use-svg-text";

/** The step id whose actions render as the "Meet ADOS Pilot" screen. */
export const ADOS_INTRO_STEP = "ados_intro";
/** The intro's choice to fly ADOS Pilot with no RC transmitter; the engine
 *  makes it the primary action when it saw no RC receiver (`rc_present`). */
export const USE_ADOS_NO_RC = "use_ados_no_rc";

const STYLE_CLASS: Record<ActionStyle, string> = {
  primary: "bg-accent-primary text-accent-foreground hover:bg-accent-primary-hover",
  secondary: "border border-border-default text-text-primary hover:bg-bg-tertiary",
  danger: "bg-status-error text-white hover:bg-status-error/90",
};

const BUTTON_SHAPE = "inline-flex items-center justify-center gap-2 rounded-md disabled:opacity-50";
/** `large` is the one main action of a guided step; `compact` matches the buttons of the configuration pages. */
const BUTTON_SIZE = {
  large: "min-h-14 px-6 text-base font-semibold",
  normal: "min-h-12 px-4 text-sm font-semibold",
  compact: "min-h-8 px-3 text-xs font-medium",
};
/** The shape every Aircraft setup button shares. */
export const BUTTON = cn(BUTTON_SHAPE, BUTTON_SIZE.normal);

/** The step-state icon, coloured by state. An operator-cancelled step reads
 *  as cancelled, neutral, not failed. */
export function StepStateIcon({ step }: { step: SetupStep }) {
  const cls = "h-4 w-4 shrink-0";
  if (isCancelled(step)) return <MinusCircle className={cn(cls, "text-text-tertiary")} aria-hidden />;
  switch (step.state) {
    case "done":
      return <CheckCircle2 className={cn(cls, "text-status-success")} aria-hidden />;
    case "failed":
      return <XCircle className={cn(cls, "text-status-error")} aria-hidden />;
    case "running":
      return <Loader2 className={cn(cls, "animate-spin text-accent-primary")} aria-hidden />;
    case "waiting_user":
      return <AlertTriangle className={cn(cls, "text-status-warning")} aria-hidden />;
    case "skipped":
      return <MinusCircle className={cn(cls, "text-text-tertiary")} aria-hidden />;
    default:
      return <CircleDashed className={cn(cls, "text-text-tertiary")} aria-hidden />;
  }
}

/** The percentage is written inside only where the ring has room for "100%". */
export function ProgressRing({ value, size = 56 }: { value: number | null; size?: number }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const p = value === null ? null : Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="progressbar" aria-valuenow={p === null ? undefined : Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={4} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--color-accent-primary, #3a82ff)"
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray={p === null ? `${c * 0.25} ${c}` : `${c * p} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className={p === null ? "origin-center animate-spin" : undefined}
      />
      {p !== null && size >= 56 && (
        <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="fill-current text-2xs font-semibold tabular-nums">
          {Math.round(p * 100)}%
        </text>
      )}
    </svg>
  );
}

export function SetupActionButton({
  action,
  step,
  disabled,
  onFire,
  size = "normal",
  className,
}: {
  action: SetupAction;
  step: SetupStep;
  disabled: boolean;
  onFire: (id: string) => void;
  size?: keyof typeof BUTTON_SIZE;
  className?: string;
}) {
  const t = useTranslations("aircraftSetup");
  const label = setupText(action.label_key, step.args);
  const look = cn(BUTTON_SHAPE, BUTTON_SIZE[size], STYLE_CLASS[action.style], className);
  if (action.confirm === "none") {
    return (
      <button type="button" disabled={disabled} onClick={() => onFire(action.id)} className={look} data-testid={`setup-action-${action.id}`}>
        {label}
      </button>
    );
  }
  const propsOff = action.confirm === "hold_props_off";
  return (
    <HoldButton
      holdMs={HOLD_CONFIRM_MS}
      onFire={() => onFire(action.id)}
      disabled={disabled}
      title={propsOff ? t("holdTo", { action: label }) : setupText("setup.confirm.hold")}
      className={look}
      data-testid={`setup-action-${action.id}`}
    >
      {propsOff ? setupText("setup.confirm.hold_props_off") : label}
    </HoldButton>
  );
}

export interface StepCardProps {
  step: SetupStep;
  /** A request is in flight: every action waits. */
  busy: boolean;
  error: string | null;
  onAction: (step: SetupStep, actionId: string, args?: Record<string, SetupValue>) => void;
  /** Inside a configuration page: its text and control sizes instead of the guided screen's. */
  compact?: boolean;
  /** Inside a panel that already draws the frame, the title and the state: only the content. */
  bare?: boolean;
  /** Last in the card, under the step's own actions. */
  footer?: ReactNode;
}

/** A step's actions split into the one primary (the first primary-styled
 *  action) and the rest; the outputs step's yes/no answers are both primary. */
function splitActions(step: SetupStep): { primary: SetupAction[]; secondary: SetupAction[] } {
  if (outputQuestion(step)) {
    const answers = step.actions.filter((a) => a.id === "answer_yes" || a.id === "answer_no");
    if (answers.length) return { primary: answers, secondary: step.actions.filter((a) => !answers.includes(a)) };
  }
  const first = step.actions.find((a) => a.style === "primary");
  return { primary: first ? [first] : [], secondary: step.actions.filter((a) => a !== first) };
}

/** The outputs step drives motors: it carries the props-off banner. */
function drivesMotors(step: SetupStep): boolean {
  return step.step === "outputs" && (step.image?.startsWith("motor_order_") === true || step.actions.some((a) => a.confirm === "hold_props_off"));
}

const GUIDED = {
  card: "gap-4 p-4",
  title: "text-xl font-semibold",
  body: "text-base text-text-primary",
  text: "text-sm",
  question: "text-lg font-semibold",
  picture: "max-w-md",
};
const COMPACT: typeof GUIDED = {
  card: "gap-2 p-3",
  title: "text-ui font-medium",
  body: "text-xs text-text-secondary",
  text: "text-xs",
  question: "text-ui font-medium",
  picture: "max-w-xs",
};

/** One setup step as a guided screen: a large picture (the pose, the frame
 *  layout, or the motor-order diagram with the motor under test marked), a
 *  progress ring, one sentence on what to do now, the outputs question, the
 *  inputs, then one primary action with any others smaller beside it. What
 *  the step writes sits in a closed "What this changes" disclosure. */
export function StepCard({ step, busy, error, onAction, compact = false, bare = false, footer }: StepCardProps) {
  const t = useTranslations("aircraftSetup");
  const [edits, setEdits] = useState<Record<string, SetupValue>>({});
  const args = step.inputs.length ? inputArgs(step.inputs, edits) : undefined;
  const fire = (id: string) => onAction(step, id, args);
  const question = outputQuestion(step);
  // The motor-order picture with the motor under test marked; the plain picture shows until it is in.
  const motorKey = question?.kind === "motor" && step.image?.startsWith("motor_order_") ? step.image : null;
  const motorSvg = motorOrderMarkup(useSvgText(setupImageUrl(motorKey)), question?.index ?? 0);

  if (step.step === ADOS_INTRO_STEP) {
    return <MeetAdosPilot step={step} busy={busy} error={error} onFire={fire} />;
  }

  const look = compact ? COMPACT : GUIDED;
  const title = setupText(step.title_key, step.args);
  // A step whose inputs carry pictures (the frame layouts, the wing types):
  // the picture picker is the visual, so the step's own picture is not drawn.
  const pickers = step.inputs.filter((i) => Object.keys(i.images).length > 0);
  const fields = step.inputs.filter((i) => Object.keys(i.images).length === 0);
  const image = motorSvg || pickers.length ? null : setupImageUrl(step.image);
  const live = liveRows(step);
  const showRing = step.progress !== null || step.state === "running";
  const result = resultRows(step.result);
  const { primary, secondary } = splitActions(step);
  const input = (i: StepInput) => (
    <InputField key={i.name} input={i} compact={compact} value={i.name in edits ? edits[i.name] : i.value} onChange={(v) => setEdits((e) => ({ ...e, [i.name]: v }))} />
  );

  // What to do now: the sentence, the question, the fields, then the action.
  const doNow = (
    <div className={cn("flex min-w-0 flex-col", compact ? "gap-3" : "gap-4")}>
      {step.body_key && <p className={cn("whitespace-pre-line", look.body)}>{setupText(step.body_key, step.args)}</p>}

      {question && (
        <p className={cn("rounded-md border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-text-primary", look.question)} data-testid="setup-question">
          {setupText(question.question_key, { ...step.args, n: question.index, index: question.index, kind: question.kind })}
        </p>
      )}

      {fields.length > 0 && (
        // As many across as fit (prop, KV and cells on one row when there is room).
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">{fields.map(input)}</div>
      )}

      {live.length > 0 && <ValueTable title={t("live")} group="live" rows={live} args={step.args} compact={compact} />}

      {/* An operator cancel already reads on the state badge, neutral. */}
      {step.blockers.length > 0 && !isCancelled(step) && (
        <ul className={cn("flex flex-col gap-1 rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-status-error", look.text)}>
          {step.blockers.map((b) => (
            <li key={b} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{setupRefusalText(b, step.args)}</span>
            </li>
          ))}
        </ul>
      )}

      {result.length > 0 && <ValueTable title={t("result")} group="result" rows={result} args={step.args} compact={compact} ok />}

      {error && (
        <p className={cn("text-status-error", look.text)} role="alert">
          {error}
        </p>
      )}

      {drivesMotors(step) && step.actions.length > 0 && (
        <p data-testid="setup-props-off" className={cn("flex items-center gap-2 rounded-md border border-status-error/50 bg-status-error/10 px-3 py-2 font-semibold text-status-error", look.text)}>
          <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden />
          {setupText("setup.overview.props_off")}
        </p>
      )}

      {step.actions.length > 0 && (
        <div className="flex flex-wrap items-center gap-3" data-testid="setup-actions">
          {primary.map((a) => (
            <SetupActionButton key={a.id} action={a} step={step} disabled={busy} onFire={fire} size={compact ? "compact" : "large"} className={compact ? undefined : "min-w-48"} />
          ))}
          {secondary.map((a) => (
            <SetupActionButton key={a.id} action={a} step={step} disabled={busy} onFire={fire} size={compact ? "compact" : "normal"} />
          ))}
        </div>
      )}

      {step.params.length > 0 && <ParamTable step={step.step} rows={step.params} compact={compact} />}
    </div>
  );

  const pictures =
    pickers.length > 0 ? (
      <div className={cn("flex min-w-0 flex-col", compact ? "gap-3" : "gap-4")} data-testid="setup-pickers">
        {pickers.map(input)}
      </div>
    ) : image || motorSvg ? (
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-4">
        {motorSvg ? (
          <div
            role="img"
            aria-label={title}
            data-testid="setup-motor-diagram"
            className={cn("aspect-[8/5] w-full rounded-md bg-black/80 p-2 [&>svg]:h-full [&>svg]:w-full", look.picture)}
            // The spec's own motor-order picture, with one motor recoloured.
            dangerouslySetInnerHTML={{ __html: motorSvg }}
          />
        ) : (
          image && (
            // The spec draws these as light line art for a dark surface, all 320x200.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt={title} className={cn("aspect-[8/5] w-full rounded-md bg-black/80 object-contain p-2", look.picture)} />
          )
        )}
        {showRing && <ProgressRing value={step.progress} size={compact ? 72 : 112} />}
      </div>
    ) : null;

  return (
    <section className={cn("@container flex flex-col", bare ? "gap-3" : cn("rounded-lg border border-border-default bg-bg-secondary", look.card))} data-testid="setup-step-card" data-step={step.step} data-state={step.state}>
      {!bare && (
        <header className="flex items-start justify-between gap-2">
          <h2 className={cn("min-w-0 text-text-primary", look.title)}>{title}</h2>
          <StepStateBadge step={step} />
        </header>
      )}

      {pictures ? (
        <div className={cn("grid grid-cols-1 items-start @min-[640px]:grid-cols-[minmax(0,26rem)_minmax(14rem,1fr)]", compact ? "gap-3" : "gap-5")}>
          {pictures}
          {doNow}
        </div>
      ) : (
        <>
          {showRing && (
            <div className="flex justify-center">
              <ProgressRing value={step.progress} size={72} />
            </div>
          )}
          {doNow}
        </>
      )}
      {footer}
    </section>
  );
}

/** The 1 s confirmation shown over a step that just finished, before the
 *  guided view moves on. */
export function StepDoneBanner({ step }: { step: SetupStep }) {
  return (
    <p role="status" className="flex items-center gap-2 rounded-lg border border-status-success/50 bg-status-success/10 px-4 py-3 text-base font-semibold text-status-success">
      <CheckCircle2 className="h-5 w-5" aria-hidden />
      {setupText("setup.overview.step_done", { title: setupText(step.title_key, step.args) })}
    </p>
  );
}

const INTRO_ICONS = [Navigation, ShieldCheck, Gamepad2];

/** The step's state as an icon and its word, in a card header. */
function StepStateBadge({ step }: { step: SetupStep }) {
  const t = useTranslations("aircraftSetup");
  const cancelled = isCancelled(step);
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs text-text-secondary" data-testid="setup-step-state">
      <StepStateIcon step={step} />
      {cancelled ? setupText("setup.state.cancelled") : t(`stepState.${step.state}`)}
    </span>
  );
}

/** The `ados_intro` step: three lines on what ADOS flies, what the FC still
 *  does and how to take over, then the choice, recommended option first.
 *  When the no-RC choice is offered, its line says what stops the drone
 *  without a transmitter. The same layout and order as the agent's own
 *  wizard. */
function MeetAdosPilot({ step, busy, error, onFire }: { step: SetupStep; busy: boolean; error: string | null; onFire: (id: string) => void }) {
  const lines = step.body_key
    ? setupText(step.body_key, step.args)
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    : [];
  const ordered = [...step.actions].sort((a, b) => Number(b.style === "primary") - Number(a.style === "primary"));
  const noRc = step.actions.some((a) => a.id === USE_ADOS_NO_RC);
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-4 rounded-xl border border-accent-primary/40 bg-bg-secondary p-6" data-testid="setup-step-card" data-step={step.step} data-state={step.state}>
      <header className="flex items-start justify-between gap-2">
        <h2 className="text-2xl font-semibold text-text-primary">{setupText(step.title_key, step.args)}</h2>
        <StepStateBadge step={step} />
      </header>
      <ol className="flex flex-col gap-3">
        {lines.map((line, i) => {
          const Icon = INTRO_ICONS[i % INTRO_ICONS.length];
          return (
            <li key={line} className="flex items-start gap-3 text-base text-text-primary">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-primary/15 text-accent-primary">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="pt-1.5">{line}</span>
            </li>
          );
        })}
      </ol>
      {noRc && (
        <p className="text-sm text-text-secondary" data-testid="setup-ados-intro-no-rc">
          {setupText("setup.ados_intro.body.no_rc", step.args)}
        </p>
      )}
      {error && (
        <p className="text-sm text-status-error" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {ordered.map((a) => (
          <SetupActionButton key={a.id} action={a} step={step} disabled={busy} onFire={onFire} size={a.style === "primary" ? "large" : "normal"} />
        ))}
      </div>
    </section>
  );
}
