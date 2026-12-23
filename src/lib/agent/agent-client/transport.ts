/**
 * @module agent/agent-client/transport
 * @description Shared fetch wrapper for the agent REST surface. Adds
 * the X-ADOS-Key header, applies an optional Zod schema with a
 * dev-mode-only fallback when the agent's response shape drifts ahead
 * of the client.
 * @license GPL-3.0-only
 */

import type { z } from "zod";
import { nodeFetchInit } from "@/lib/nodes/target-reach";
import { AGENT_FETCH_TIMEOUT_MS, withTimeoutSignal } from "./timeout";

export interface RequestContext {
  baseUrl: string;
  apiKey: string | null;
  /** True when `baseUrl` is a ground station's relay-proxy prefix rather than
   *  the agent's own origin. Callers that port-swap or assume a bare origin
   *  must branch on it — only `:8080/api/...` traverses the radio relay. */
  relay?: boolean;
  /** Overrides `AGENT_FETCH_TIMEOUT_MS` for every request on this client.
   *  A per-request `timeoutMs` still wins. */
  defaultTimeoutMs?: number;
}

export interface RequestOptions<T> extends Omit<RequestInit, "body"> {
  body?: BodyInit | null;
  schema?: z.ZodType<T>;
  allowSchemaFallback?: boolean;
  /** Per-request deadline. Defaults to `AGENT_FETCH_TIMEOUT_MS`. Pass a
   * larger value for slow writes/commands; a caller-supplied `signal`
   * is honoured alongside the timeout. */
  timeoutMs?: number;
}

/**
 * A non-2xx answer FROM the agent, as distinct from never reaching it.
 *
 * The message is the reason the agent gave, so a screen that prints it never
 * shows a raw body; an answer without one reads `Agent API <status>: <body>`.
 * `status` lets a caller tell "this agent does not have this endpoint" (404/501 — durable) from "the request never landed"
 * (abort, DNS, refused connection — transient). Caching those two the same
 * way is how a single bring-up glitch pinned an agent's capability set to
 * empty for five minutes.
 */
export class AgentHttpError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    const refusal = agentRefusal(body);
    super(
      serviceAbsent(status, refusal)
        ? "This needs a service that is not running on this node."
        : (refusal && refusalSentence(refusal)) ?? `Agent API ${status}: ${body}`,
    );
    this.name = "AgentHttpError";
    this.status = status;
    this.body = body;
  }
}

type JsonObject = Record<string, unknown>;

function objectOf(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : null;
}

function textOf(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** The schema messages of a refused value, flattened to one line. */
function messagesOf(value: unknown): string | null {
  const lines = (v: unknown): string[] => {
    const text = textOf(v);
    if (text) return [text];
    return typeof v === "object" && v !== null ? Object.values(v).flatMap(lines) : [];
  };
  return lines(value).join("; ") || null;
}

/** What the agent said when it refused a call. */
export interface AgentRefusal {
  /** The machine code (`E_ARMED`, `bad_state`), when the body names one. */
  code: string | null;
  /** The agent's own reason, when the body carries one. */
  message: string | null;
  /** The config key a refused value belongs to. */
  field?: string;
  /** The join was refused only because the node's access point holds the Wi-Fi
   * radio; the same request with body `force` takes the radio over. */
  needsForce: boolean;
}

/**
 * Read a refusal body (JSON text, or the parsed value), or null when it carries
 * no reason. The agent writes three forms, each read here and nowhere else:
 *
 * - flat: `{"error":"E_ARMED","message"}`, `{"error":"E_INVALID","field",
 *   "message"}`, `{"error":"Key not found: x"}` or `{"detail":"reason","code"}`;
 * - a flat object under `detail`: `{"detail":{"error":"E_ARMED","message"}}`;
 * - coded: `{"detail":{"error":{"code","message"|"messages","key"}}}`.
 */
export function agentRefusal(body: unknown): AgentRefusal | null {
  let parsed = body;
  if (typeof body === "string") {
    try {
      parsed = JSON.parse(body);
    } catch {
      return null;
    }
  }
  const root = objectOf(parsed);
  if (!root) return null;
  const detail = objectOf(root.detail);
  const coded = objectOf(detail?.error) ?? objectOf(root.error);
  const layers = [coded, detail, root].filter((layer) => layer !== null);
  const first = (key: string) => layers.map((layer) => textOf(layer[key])).find((text) => text !== null) ?? null;

  // A string `error` is either the code or, on the config write, the reason.
  const error = textOf(detail?.error) ?? textOf(root.error);
  const errorIsCode = error !== null && /^E_[A-Z0-9_]+$/.test(error);
  const code = (errorIsCode ? error : null) ?? first("code");
  const message =
    textOf(root.detail) ??
    first("message") ??
    messagesOf(coded?.messages ?? root.messages) ??
    (errorIsCode ? null : error);
  const needsForce = root.needs_force === true || detail?.needs_force === true;
  if (!code && !message && !needsForce) return null;
  const field = first("field") ?? (code === "E_VALIDATION" ? first("key") : null);
  return { code, message, ...(field ? { field } : {}), needsForce };
}

/** A route whose service does not run on the node answers 501 with a bare
 * "Not Found", which names no reason. */
export function serviceAbsent(status: number, refusal: AgentRefusal | null): boolean {
  return status === 501 && refusal?.message === "Not Found";
}

/** The refusal as one sentence, led by the key it is about; null when the agent
 * gave only a code. */
export function refusalSentence({ field, message }: AgentRefusal): string | null {
  return field && message ? `${field}: ${message}` : message;
}

/**
 * The agent refused a flight-affecting action because the vehicle is armed
 * (HTTP 409, `{"error":"E_ARMED","override":"force"}`). The same request
 * carrying the override (`"force": true` in a JSON body, `?force=1` on a
 * bodiless call or a Wi-Fi join) is accepted; `useArmedOverrideConfirm` asks
 * the operator before sending it.
 */
export class AgentArmedRefusal extends AgentHttpError {
  constructor(body: string) {
    super(409, body);
    this.name = "AgentArmedRefusal";
  }
}

/** An answer the agent gave with a success status, or a write it could not
 * store: the change did not land. `message` is the reason, ready to show. */
export class AgentWriteRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentWriteRefusal";
  }
}

/** An armed refusal when a non-2xx answer is a 409 naming `E_ARMED`, else
 * null. Shared by every transport that reaches the agent. */
export function armedRefusalFrom(status: number, body: string): AgentArmedRefusal | null {
  return status === 409 && agentRefusal(body)?.code === "E_ARMED" ? new AgentArmedRefusal(body) : null;
}

/** The agent's own reason on an armed refusal ("Vehicle is armed"), so a
 * declined prompt reports it rather than the raw HTTP body. */
export function armedRefusalReason(err: AgentArmedRefusal): string {
  return agentRefusal(err.body)?.message ?? err.message;
}

/** Looks up the operator sentence for an agent `E_*` code (a next-intl
 * translator scoped to `agentErrors`). */
export interface AgentErrorText {
  (code: string): string;
  has(code: string): boolean;
}

/** Whether a call ended without any answer: the connection failed, or the
 * deadline passed. Browsers word the first one differently. */
function neverAnswered(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === "TimeoutError" || (err instanceof TypeError && /fetch|network|load failed/i.test(err.message));
}

/**
 * The sentence an operator sees for a failed agent call. A known `E_*` code
 * reads as its localized text, otherwise the agent's own reason, otherwise
 * `fallback`. A call the node never answered says so; an answer with no
 * readable reason gets `fallback`.
 */
export function describeAgentError(
  err: unknown,
  fallback: string,
  codeText?: AgentErrorText,
): string {
  if (err instanceof AgentWriteRefusal) return err.message;
  if (neverAnswered(err)) return codeText?.has("no_answer") ? codeText("no_answer") : fallback;
  const refusal = err instanceof AgentHttpError ? agentRefusal(err.body) : null;
  if (!refusal) return fallback;
  if (err instanceof AgentHttpError && serviceAbsent(err.status, refusal)) {
    return codeText?.has("service_absent") ? codeText("service_absent") : fallback;
  }
  const { code } = refusal;
  if (code?.startsWith("E_") && codeText?.has(code)) return codeText(code);
  return refusalSentence(refusal) ?? fallback;
}

/** The armed-override options every flight-affecting client call accepts. */
export interface ArmedOverrideOptions {
  force?: boolean;
}

/** Append `force=1` to a bodiless request's path when the override is set. */
export function withForceQuery(path: string, opts?: ArmedOverrideOptions): string {
  if (!opts?.force) return path;
  return `${path}${path.includes("?") ? "&" : "?"}force=1`;
}

/** The reasons a drone (or the relaying ground station) refuses a relay
 * ticket, as carried in `{"error":"E_RELAY_TICKET","reason":…}`. */
export const RELAY_TICKET_REASONS = [
  "expired",
  "clock_skew",
  "replayed",
  "bad_signature",
  "binding_mismatch",
  "no_secret",
  "secret_conflict",
] as const;
export type RelayTicketReason = (typeof RELAY_TICKET_REASONS)[number];

/** Why a call over a ground station's relay-proxy was refused: the relay
 * ticket itself (`ticket`), or the drone's own API failing behind a working
 * relay (`peerApi`, `{"error":"E_RELAY_PEER_API"}`). */
export type RelayRefusal =
  | { kind: "ticket"; reason: RelayTicketReason | "unknown" }
  | { kind: "peerApi"; detail: string | null };

/** The relay refusal an agent error carries, or null for any other failure. */
export function relayRefusalFrom(err: unknown): RelayRefusal | null {
  if (!(err instanceof AgentHttpError)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(err.body);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || !("error" in parsed)) return null;
  if (parsed.error === "E_RELAY_TICKET") {
    const raw = "reason" in parsed ? parsed.reason : undefined;
    const reason = RELAY_TICKET_REASONS.find((r) => r === raw) ?? "unknown";
    return { kind: "ticket", reason };
  }
  if (parsed.error === "E_RELAY_PEER_API") {
    const detail = "detail" in parsed && typeof parsed.detail === "string" ? parsed.detail : null;
    return { kind: "peerApi", detail };
  }
  return null;
}

export async function agentRequest<T>(
  ctx: RequestContext,
  path: string,
  init?: RequestOptions<T>,
): Promise<T> {
  const {
    schema,
    allowSchemaFallback = false,
    timeoutMs = ctx.defaultTimeoutMs ?? AGENT_FETCH_TIMEOUT_MS,
    signal,
    ...fetchInit
  } = init ?? {};
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(fetchInit?.headers as Record<string, string>),
  };
  if (ctx.apiKey) {
    headers["X-ADOS-Key"] = ctx.apiKey;
  }
  // A half-open socket would otherwise hang this fetch for the browser
  // default (~minutes), which freezes the poll loop and defeats the
  // disconnect watchdog. Bound every request with a deadline.
  const res = await fetch(
    `${ctx.baseUrl}${path}`,
    nodeFetchInit(`${ctx.baseUrl}${path}`, {
      ...fetchInit,
      headers,
      signal: withTimeoutSignal(timeoutMs, signal ?? null),
    }),
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown error");
    throw armedRefusalFrom(res.status, text) ?? new AgentHttpError(res.status, text);
  }
  const json = (await res.json()) as unknown;
  if (schema) {
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      if (allowSchemaFallback && process.env.NODE_ENV !== "production") {
        console.warn(
          `[agent-client] schema mismatch on ${path}:`,
          parsed.error.flatten(),
        );
      }
      if (allowSchemaFallback) {
        return json as T;
      }
      throw new Error(`Agent API schema mismatch on ${path}`);
    }
    return parsed.data as T;
  }
  return json as T;
}
