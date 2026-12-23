/**
 * MAVLink adapter — parameter protocol methods.
 *
 * getAllParameters, getParameter, setParameter, getCachedParameterNames,
 * and the parameter download state machine helpers.
 *
 * @module protocol/mavlink-adapter-params
 */

import type { Transport, ParameterValue, CommandResult, FirmwareHandler, ParameterCallback } from '../types'
import { encodeParamRequestList, encodeParamRequestRead, encodeParamSet } from '../encoders'
import { MAV_PARAM_TYPE, sameParamValue, usesBytewiseParamValues } from '../param-value-codec'
import { commandRefusal } from '../command-refusal'
import { formatParamNumber } from '../param-display'
import type { ParameterReadOptions } from '../types/protocol'

/**
 * A cached parameter read. Stores the full MAV_PARAM shape so a cache-served
 * read returns the param's real type/index/count rather than a hardcoded
 * REAL32/-1/-1. index/count are -1 when the entry was written from a targeted
 * read whose source frame did not carry them.
 */
export interface ParamCacheEntry {
  value: number
  timestamp: number
  type: number
  index: number
  count: number
}

/**
 * Rejected by getParameter when the full parameter list has been downloaded and
 * the requested name is not in it — i.e. this board does not have the param.
 * Distinct from a timeout so callers can treat it as "absent" (skip retries,
 * don't surface as an error) rather than a transient failure worth retrying.
 */
export class ParamAbsentError extends Error {
  readonly code = 'param_absent' as const
  constructor(name: string) {
    super(`Parameter not present on this board: ${name}`)
    this.name = 'ParamAbsentError'
  }
}

/**
 * Rejected by getAllParameters when the download ended (retries stopped
 * converging, or the hard timeout fired) before every index arrived. Carries
 * the partial list so a caller can still show it, but never as a complete one.
 */
export class ParamDownloadIncompleteError extends Error {
  readonly code = 'param_download_incomplete' as const
  constructor(
    readonly received: number,
    readonly total: number,
    readonly params: ParameterValue[],
  ) {
    super(`Parameter download incomplete: ${received} of ${total} received`)
    this.name = 'ParamDownloadIncompleteError'
  }
}

interface ParamWaiter {
  resolve: (params: ParameterValue[]) => void
  reject: (err: Error) => void
}

export interface ParamDownloadState {
  params: Map<number, ParameterValue>
  total: number
  /**
   * One entry per caller awaiting this download. `getAllParameters` piggybacks
   * a second concurrent call onto the SAME in-flight download instead of
   * starting a competing one (see the re-entrancy guard there) — every
   * resolver fires with the identical final list when it finishes.
   */
  resolvers: ParamWaiter[]
  hardTimer: ReturnType<typeof setTimeout>
  /** Give the download its full time again, after it gained a parameter. */
  extend: () => void
  /** It went on from the parameters an earlier attempt received, and no answer has confirmed their count yet. */
  resumed: boolean
  inactivityTimer: ReturnType<typeof setTimeout> | null
  retryCount: number
  /** Missing-index count as of the last retry round, so a round that makes no
   * progress can be told apart from one that is still genuinely converging. */
  lastMissingCount: number
  /** Consecutive retry rounds that made no progress. Distinct from
   * `retryCount` (which just counts rounds) — this is what decides when to
   * give up, so a lossy link that is slowly-but-really converging keeps
   * getting retried instead of stopping at an arbitrary round count. */
  noProgressRounds: number
  resetInactivityTimer: () => void
}

export interface ParamContext {
  transport: Transport | null
  firmwareHandler: FirmwareHandler | null
  targetSysId: number
  targetCompId: number
  sysId: number
  compId: number
  paramCache: Map<string, ParamCacheEntry>
  PARAM_CACHE_TTL_MS: number
  parameterDownload: ParamDownloadState | null
  /**
   * The authoritative set of parameter names this board reported in the last
   * COMPLETE full download (null until one completes; cleared on disconnect).
   * Used to fast-fail a read for a param the board does not have. Not mutated
   * by setParameter, so it stays a stable "which params exist" oracle.
   */
  downloadedParamNames: Set<string> | null
  onParameter: (cb: ParameterCallback) => () => void
}

/** What a download that ended short had received, for the next one to go on from. */
const unfinished = new WeakMap<ParamContext, { params: Map<number, ParameterValue>; total: number; at: number }>()
/** Older than this, the vehicle is read from the start. */
const RESUME_WITHIN_MS = 300_000

/**
 * Settle the in-flight download. With `failure` every waiter is rejected with
 * it. Otherwise the list resolves only when every index arrived; a short list
 * rejects with ParamDownloadIncompleteError.
 */
export function finishParamDownload(ctx: ParamContext, failure?: Error): void {
  if (!ctx.parameterDownload) return
  const dl = ctx.parameterDownload
  clearTimeout(dl.hardTimer)
  clearTimeout(dl.inactivityTimer ?? undefined)
  ctx.parameterDownload = null
  const params = Array.from(dl.params.values()).sort((a, b) => a.index - b.index)
  const complete = dl.total > 0 && dl.params.size >= dl.total
  if (failure || complete || dl.total <= 0) unfinished.delete(ctx)
  else unfinished.set(ctx, { params: dl.params, total: dl.total, at: Date.now() })
  const err = failure ?? (complete ? null : new ParamDownloadIncompleteError(dl.params.size, dl.total, params))
  for (const waiter of dl.resolvers) {
    if (err) waiter.reject(err)
    else waiter.resolve(params)
  }
}

/** The parameters to go on from, with what was written or read since; null when a new list is the better start. */
function takeUnfinished(ctx: ParamContext): { params: Map<number, ParameterValue>; total: number } | null {
  const left = unfinished.get(ctx)
  unfinished.delete(ctx)
  if (!left || Date.now() - left.at > RESUME_WITHIN_MS || left.params.size * 2 < left.total) return null
  const params = new Map([...left.params].map(([index, param]) => [index, { ...param, value: ctx.paramCache.get(param.name)?.value ?? param.value }]))
  return { params, total: left.total }
}

/** Without a new parameter for this long, a download ends with what it has. */
const DOWNLOAD_LIMIT_MS = 120_000

/** Silence before the list request is repeated, while no parameter arrived yet. */
const FIRST_FRAME_WAIT_MS = 5000
/** Silence before missing indices are requested, once the total is known. */
const MISSING_INDEX_RETRY_MS = 1000

/** Rounds in a row that gained nothing before the download ends incomplete. */
const MAX_SILENT_ROUNDS = 20

/** Send one frame for the download; a throwing link fails the download. */
function sendForDownload(ctx: ParamContext, frame: Uint8Array): boolean {
  try {
    ctx.transport!.send(frame)
    return true
  } catch (err) {
    finishParamDownload(ctx, err instanceof Error ? err : new Error(String(err)))
    return false
  }
}

export function retryMissingParams(ctx: ParamContext): void {
  if (!ctx.parameterDownload || !ctx.transport?.isConnected) return
  const dl = ctx.parameterDownload

  if (dl.total <= 0) {
    dl.retryCount++
    if (dl.retryCount % 2 === 0) {
      if (!sendForDownload(ctx, encodeParamRequestList(ctx.targetSysId, ctx.targetCompId, ctx.sysId, ctx.compId))) return
    }
    dl.resetInactivityTimer()
    return
  }

  const missing: number[] = []
  for (let i = 0; i < dl.total; i++) {
    if (!dl.params.has(i)) missing.push(i)
  }

  if (missing.length === 0) {
    finishParamDownload(ctx)
    return
  }

  // Keep retrying as long as each round is genuinely converging (fewer
  // missing than the round before); only give up once a round in a row
  // gains nothing. A fixed retry-round cap gave up on a lossy link that was
  // still slowly closing the gap.
  if (missing.length >= dl.lastMissingCount) {
    dl.noProgressRounds++
  } else {
    dl.noProgressRounds = 0
  }
  dl.lastMissingCount = missing.length
  dl.retryCount++
  if (dl.noProgressRounds >= MAX_SILENT_ROUNDS) {
    finishParamDownload(ctx)
    return
  }

  const batch = missing.slice(0, 50)
  for (const idx of batch) {
    const frame = encodeParamRequestRead(ctx.targetSysId, ctx.targetCompId, '', idx, ctx.sysId, ctx.compId)
    if (!sendForDownload(ctx, frame)) return
  }
  dl.resetInactivityTimer()
}

export async function getAllParameters(ctx: ParamContext): Promise<ParameterValue[]> {
  if (!ctx.transport?.isConnected) throw new Error('Not connected')
  const refusal = commandRefusal(ctx.transport)
  if (refusal) throw new Error(refusal)

  // A download is already in flight on this connection — share it instead of
  // starting a second one. Two independent ParamDownloadState objects would
  // both exist, but only the newest one keeps receiving incoming PARAM_VALUE
  // frames (frame routing always reads the live, current download state), so
  // starting a second download silently abandons the first caller's promise
  // until its own now-orphaned 120s hard timer eventually resolves it with a
  // stale, likely-incomplete list. Piggybacking is what actually shares one
  // real download between callers.
  if (ctx.parameterDownload) {
    const dl = ctx.parameterDownload
    return new Promise<ParameterValue[]>((resolve, reject) => {
      dl.resolvers.push({ resolve, reject })
    })
  }

  const left = takeUnfinished(ctx)
  return new Promise<ParameterValue[]>((resolve, reject) => {
    const createHardTimer = () => setTimeout(() => finishParamDownload(ctx), DOWNLOAD_LIMIT_MS)

    const createInactivityTimer = (): ReturnType<typeof setTimeout> => {
      // Until the first frame says how many parameters there are, the vehicle
      // may still be preparing the stream. After that, a pause means the
      // stream ended with holes, so they are asked for again quickly.
      const total = ctx.parameterDownload?.total ?? 0
      return setTimeout(() => {
        retryMissingParams(ctx)
      }, total > 0 ? MISSING_INDEX_RETRY_MS : FIRST_FRAME_WAIT_MS)
    }

    const resetInactivityTimer = () => {
      if (ctx.parameterDownload?.inactivityTimer) {
        clearTimeout(ctx.parameterDownload.inactivityTimer)
      }
      if (ctx.parameterDownload) {
        ctx.parameterDownload.inactivityTimer = createInactivityTimer()
      }
    }

    ctx.parameterDownload = {
      params: left?.params ?? new Map(),
      total: left?.total ?? 0,
      resolvers: [{ resolve, reject }],
      hardTimer: createHardTimer(),
      extend: () => {
        if (!ctx.parameterDownload) return
        clearTimeout(ctx.parameterDownload.hardTimer)
        ctx.parameterDownload.hardTimer = createHardTimer()
      },
      resumed: left !== null,
      inactivityTimer: null,
      retryCount: 0,
      lastMissingCount: Infinity,
      noProgressRounds: 0,
      resetInactivityTimer,
    }

    if (left) {
      retryMissingParams(ctx)
      return
    }
    resetInactivityTimer()
    sendForDownload(ctx, encodeParamRequestList(ctx.targetSysId, ctx.targetCompId, ctx.sysId, ctx.compId))
  })
}

export function getCachedParameterNames(ctx: ParamContext): string[] {
  return Array.from(ctx.paramCache.keys())
}

export async function getParameter(ctx: ParamContext, name: string, opts?: ParameterReadOptions): Promise<ParameterValue> {
  if (!ctx.transport?.isConnected) {
    return Promise.reject(new Error('Not connected'))
  }

  // A caller may ask by the generic name; the vehicle, and everything kept
  // about it, goes by its own.
  const firmwareName = ctx.firmwareHandler?.mapParameterName(name) ?? name

  const cached = ctx.paramCache.get(firmwareName)
  if (!opts?.fresh && cached && (Date.now() - cached.timestamp) < ctx.PARAM_CACHE_TTL_MS) {
    return { name, value: cached.value, type: cached.type, index: cached.index, count: cached.count }
  }

  // Fast-fail a param the board doesn't have. Once the full list has been
  // downloaded we know exactly which params exist; a name outside that set can
  // never answer PARAM_REQUEST_READ, so reject immediately instead of waiting
  // out the 5s timeout (× the caller's retries). Before the list completes
  // (downloadedParamNames === null) fall through to a normal live read.
  if (ctx.downloadedParamNames && !ctx.downloadedParamNames.has(firmwareName)) {
    return Promise.reject(new ParamAbsentError(name))
  }

  return new Promise<ParameterValue>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsub()
      reject(new Error(`getParameter timed out: ${name}`))
    }, 5000)

    const unsub = ctx.onParameter((param) => {
      if (param.name === firmwareName) {
        clearTimeout(timer)
        unsub()
        ctx.paramCache.set(firmwareName, { value: param.value, timestamp: Date.now(), type: param.type, index: param.index, count: param.count })
        resolve({ ...param, name })
      }
    })

    ctx.transport!.send(encodeParamRequestRead(
      ctx.targetSysId, ctx.targetCompId,
      firmwareName, -1, ctx.sysId, ctx.compId,
    ))
  })
}

/**
 * Attempts for one PARAM_SET before reporting failure, and the gap between
 * them. MAVLink's parameter protocol puts retransmission on the GCS: the
 * vehicle answers a write with a PARAM_VALUE echo and nothing else, so a
 * dropped write is indistinguishable from a slow one until the GCS resends.
 * Reporting a hard failure on the first miss made a single lost frame look
 * like a rejected write.
 */
const PARAM_SET_ATTEMPTS = 3
const PARAM_SET_ATTEMPT_MS = 1000
/** How long after an answer with the old value the new one may still come. */
const CROSSED_ANSWER_MS = 400

/**
 * Write one parameter. The MAV_PARAM_TYPE sent, and on PX4 how the value is
 * packed, come from the vehicle's last PARAM_VALUE for this name: a PX4
 * integer param must travel as its integer bytes, so on PX4 a param whose type
 * has not been read yet is refused rather than guessed. ArduPilot casts every
 * value to float, so there an unread param is sent as REAL32. A name that is
 * not in the vehicle's complete list is refused at once: nothing would answer.
 */
export async function setParameter(ctx: ParamContext, name: string, value: number): Promise<CommandResult> {
  if (!ctx.transport?.isConnected) return { success: false, resultCode: -1, message: 'Not connected' }

  const firmwareName = ctx.firmwareHandler?.mapParameterName(name) ?? name
  if (ctx.downloadedParamNames && !ctx.downloadedParamNames.has(firmwareName)) {
    return { success: false, resultCode: -1, message: 'not on this vehicle' }
  }
  const bytewise = usesBytewiseParamValues(ctx.firmwareHandler?.firmwareType)
  const cached = ctx.paramCache.get(firmwareName)
  if (bytewise && !cached) {
    return {
      success: false,
      resultCode: -1,
      message: `Parameter ${name} has not been read from the vehicle, so its type is unknown; refresh parameters and retry`,
    }
  }
  const type = cached?.type ?? MAV_PARAM_TYPE.REAL32
  // What the vehicle can hold for this value: integer types store the rounded
  // number (ArduPilot casts, PX4 packs bytewise), REAL32 the nearest float32.
  // The echo is judged against that, not against the typed-in number.
  const isFloat = type === MAV_PARAM_TYPE.REAL32 || type === MAV_PARAM_TYPE.REAL64
  const storable = isFloat ? Math.fround(value) : Math.round(value)
  // Expire the cached value so no read serves the pre-write value, but keep
  // the entry: its type is what a retry or a later write encodes with.
  if (cached) ctx.paramCache.set(firmwareName, { ...cached, timestamp: 0 })

  return new Promise<CommandResult>((resolve) => {
    let attempt = 0
    let timer: ReturnType<typeof setTimeout>
    /** Another value heard for this name while the parameter list streams. */
    let other: ParameterValue | null = null
    /** No write was confirmed; the vehicle was asked what it holds instead. */
    let asking = false
    const matches = (param: ParameterValue) => Math.abs(param.value - storable) <= Math.abs(storable) * 1e-6
    // The one way out with an answer: the subscription ends on every path.
    const settle = (param: ParameterValue) => {
      clearTimeout(timer)
      unsub()
      ctx.paramCache.set(firmwareName, { value: param.value, timestamp: Date.now(), type: param.type, index: param.index, count: param.count })
      if (asking && matches(param)) {
        // ArduPilot takes a value it has no room left to store without saying
        // so: it flies with it and has forgotten it after a restart.
        resolve({
          success: false,
          resultCode: -1,
          message: 'in use now, but the vehicle did not confirm storing it: its parameter storage may be full, and a restart would bring the old value back',
          value: param.value,
        })
        return
      }
      resolve({
        success: matches(param),
        resultCode: 0,
        message: matches(param) ? 'OK' : `the vehicle kept ${formatParamNumber(param.value)}`,
        value: param.value,
      })
    }

    // One subscription for the whole exchange. The timeout path used to
    // resolve without unsubscribing, so each timed-out write left a permanent
    // callback still writing paramCache for that name — one leaked subscriber
    // per failed write, and a bulk panel save on a lossy link leaks one per
    // parameter.
    const unsub = ctx.onParameter((param) => {
      if (param.name !== firmwareName) return
      if (matches(param) || asking) {
        settle(param)
        return
      }
      // The list streams the same names, so the value from before the write may
      // arrive first; it answers the write only when nothing better comes.
      if (ctx.parameterDownload) {
        other = param
        return
      }
      // So may the answer to a read asked for just before the write: the old
      // value is the vehicle's answer only when the new one does not follow.
      if (cached && sameParamValue(param.value, cached.value)) {
        if (other) return
        other = param
        clearTimeout(timer)
        timer = setTimeout(() => settle(param), CROSSED_ANSWER_MS)
        return
      }
      settle(param)
    })

    const send = (frame: Uint8Array): boolean => {
      try {
        ctx.transport!.send(frame)
        return true
      } catch (err) {
        unsub()
        resolve({
          success: false,
          resultCode: -1,
          message: `Param set failed: ${err instanceof Error ? err.message : String(err)}`,
        })
        return false
      }
    }

    const attemptWrite = () => {
      attempt += 1
      if (!send(encodeParamSet(ctx.targetSysId, ctx.targetCompId, firmwareName, value, type, ctx.sysId, ctx.compId, bytewise))) return
      timer = setTimeout(() => {
        if (attempt < PARAM_SET_ATTEMPTS) {
          attemptWrite()
          return
        }
        if (other) {
          settle(other)
          return
        }
        asking = true
        if (!send(encodeParamRequestRead(ctx.targetSysId, ctx.targetCompId, firmwareName, -1, ctx.sysId, ctx.compId))) return
        timer = setTimeout(() => {
          unsub()
          resolve({
            success: false,
            resultCode: -1,
            message: `no answer after ${attempt} attempts`,
          })
        }, PARAM_SET_ATTEMPT_MS)
      }, PARAM_SET_ATTEMPT_MS)
    }

    attemptWrite()
  })
}
