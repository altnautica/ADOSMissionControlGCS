/**
 * @module client-requests
 * @description The DroneCAN service-request exchange behind the client: send
 * one request, wait for the response with the same transfer id, and send it
 * again when none arrives in time.
 *
 * @license GPL-3.0-only
 */

import { TimeoutError } from "./client-errors";
import type { PendingKey, PendingRegistry } from "./client-pending";
import { typeNameFor, type AnyTransferEvent, type ServiceCallOptions } from "./client-types";
import { DEFAULT_PRIORITY } from "./frame-codec";
import type { OutboundTransfer } from "./transfer-coder";
import type { TransferIdAllocator } from "./transfer-id";

const DEFAULT_TIMEOUT_MS = 2000;
const DEFAULT_RETRIES = 2;

/** What an exchange needs from its client. */
export interface RequestLink {
  selfNodeId: () => number;
  transferIds: TransferIdAllocator;
  pending: PendingRegistry;
  sendTransfer: (descriptor: OutboundTransfer, payload: Uint8Array) => Promise<void>;
  emitAnyTransfer: (evt: AnyTransferEvent) => void;
}

/** One service request, encoded. */
export interface ServiceRequest {
  targetNodeId: number;
  dataTypeId: number;
  signature: bigint;
  payload: Uint8Array;
}

/** Run a request and return the encoded response. Only a timeout is retried. */
export async function callService(
  link: RequestLink,
  request: ServiceRequest,
  opts: ServiceCallOptions,
): Promise<Uint8Array> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  for (let left = opts.retries ?? DEFAULT_RETRIES; ; left--) {
    try {
      return await sendRequestOnce(link, request, timeoutMs);
    } catch (err) {
      if (left <= 0 || !(err instanceof TimeoutError)) throw err;
    }
  }
}

async function sendRequestOnce(
  link: RequestLink,
  { targetNodeId, dataTypeId, signature, payload }: ServiceRequest,
  timeoutMs: number,
): Promise<Uint8Array> {
  const srcNodeId = link.selfNodeId();
  const transferId = link.transferIds.next({ kind: "req", targetNodeId, dataTypeId });
  const key: PendingKey = { srcNodeId: targetNodeId, dstNodeId: srcNodeId, dataTypeId, transferId };
  const response = link.pending.register(key, timeoutMs);
  const startedAt = Date.now();
  try {
    await link.sendTransfer(
      {
        priority: DEFAULT_PRIORITY,
        dataTypeId,
        srcNodeId,
        dstNodeId: targetNodeId,
        isRequest: true,
        transferId,
        signature,
        isService: true,
      },
      payload,
    );
    link.emitAnyTransfer({
      ts: startedAt,
      kind: "request",
      srcNodeId,
      dstNodeId: targetNodeId,
      dataTypeId,
      typeName: typeNameFor(dataTypeId, "service"),
      transferId,
      priority: DEFAULT_PRIORITY,
      payload: new Uint8Array(payload),
    });
    return await response;
  } catch (err) {
    link.pending.discard(key);
    throw err;
  }
}
