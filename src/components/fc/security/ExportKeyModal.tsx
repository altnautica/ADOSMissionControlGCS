"use client";

/**
 * @module components/fc/security/ExportKeyModal
 * @description Rotate-and-reveal flow for exporting a signing key.
 *
 * "Exporting" means rotating to a fresh key, copying the new bytes to the
 * clipboard, and replacing the stored key with the new one. The stored key
 * is raw bytes in this browser's IndexedDB (MAVLink signing hashes the key
 * itself, so it cannot live in a non-extractable Web Crypto handle), and
 * script on the page can read it. Export still rotates so every copy that
 * leaves the browser is a new key with its own enrollment record, and the
 * previously deployed key stops working on the FC.
 *
 * Security posture vs a "reveal current key" UX:
 *   - Clipboard-only, never rendered on screen. Screen recordings,
 *     webcams, shoulder-surfing, screen-sharing, and accessibility tools
 *     cannot OCR the key.
 *   - Clipboard auto-cleared after 60 seconds. A refused clear is reported
 *     so the operator clears it by hand; the modal never claims it cleared.
 *   - Typed-phrase "EXPORT" confirm so a casual click cannot rotate a key.
 *   - Every export is a rotation, so every export is logged on the agent
 *     side (enroll-fc already logs the new key_id).
 *   - The new key is stored in this browser before the clipboard is touched.
 *     Once the FC may hold it, losing it here locks the operator out, so a
 *     clipboard failure keeps the key and offers the copy again.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Clipboard, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import type { AgentClient } from "@/lib/agent/client";
import { useSigningStore } from "@/stores/signing-store";
import { enrollNewKey } from "./signing/enroll-key";
import { SigningError } from "./signing/SigningError";

interface Props {
  client: AgentClient;
  droneId: string;
  linkId: number;
  open: boolean;
  onClose: () => void;
}

type ExportState =
  | "confirm"      // user typing EXPORT
  | "rotating"     // generating + enrolling + storing new key
  | "copied"       // new key in clipboard, 60s countdown running
  | "copy_failed"  // new key stored, clipboard write refused; retry offered
  | "clearing"     // clipboard wipe in flight
  | "cleared"      // clipboard wiped, modal about to close
  | "clear_failed" // clipboard refused the wipe; operator must clear it
  | "error";

const CLIPBOARD_HOLD_MS = 60_000;

export function ExportKeyModal({ client, droneId, linkId, open, onClose }: Props) {
  const tr = useTranslations("fcPanels.exportKeyModal");
  const tProblem = useTranslations("fcSigning.enrollProblem");
  const [state, setState] = useState<ExportState>("confirm");
  const [phrase, setPhrase] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(CLIPBOARD_HOLD_MS / 1000);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // The one copy of the new key's hex this modal may still hand to the
  // clipboard. Dropped as soon as the copy succeeds or the modal closes.
  const pendingHexRef = useRef<string | null>(null);

  const setBrowserKey = useSigningStore((s) => s.setBrowserKey);

  // Reset state when opened fresh.
  useEffect(() => {
    if (!open) return;
    setState("confirm");
    setPhrase("");
    setErrorMsg("");
    setSecondsLeft(CLIPBOARD_HOLD_MS / 1000);
    return () => {
      clearInterval(countdownRef.current ?? undefined);
      pendingHexRef.current = null;
    };
  }, [open]);

  // Count down while the key sits in the clipboard.
  useEffect(() => {
    if (state !== "copied") return;
    countdownRef.current = setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(countdownRef.current ?? undefined);
  }, [state]);

  // Wipe the clipboard and close only once the wipe is confirmed. Chrome
  // rejects writeText while the document is unfocused, which is exactly when
  // the operator is pasting the key elsewhere.
  const clearClipboard = useCallback(async (closeDelayMs: number) => {
    clearInterval(countdownRef.current ?? undefined);
    setState("clearing");
    try {
      await navigator.clipboard.writeText("");
      setState("cleared");
      setTimeout(onClose, closeDelayMs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setState("clear_failed");
    }
  }, [onClose]);

  useEffect(() => {
    if (state === "copied" && secondsLeft === 0) void clearClipboard(600);
  }, [state, secondsLeft, clearClipboard]);

  async function copyPendingKey() {
    const keyHex = pendingHexRef.current;
    if (keyHex === null) return;
    try {
      await navigator.clipboard.writeText(keyHex);
      pendingHexRef.current = null;
      setErrorMsg("");
      setState("copied");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setState("copy_failed");
    }
  }

  async function handleExport() {
    if (phrase !== "EXPORT") return;
    setState("rotating");
    setErrorMsg("");
    const outcome = await enrollNewKey({ client, droneId, linkId, words: tProblem });
    if (outcome.kind === "failed") {
      setErrorMsg(outcome.error);
      setState("error");
      return;
    }
    // The key is in the keystore now; mirror it before anything else can fail.
    setBrowserKey(droneId, {
      keyId: outcome.keyId,
      enrolledAt: outcome.enrolledAt,
      enrollmentState: outcome.kind === "enrolled" ? "enrolled" : "unconfirmed",
      previousKeyId: outcome.kind === "unconfirmed" ? outcome.previousKeyId : null,
    });
    pendingHexRef.current = outcome.keyHex;
    await copyPendingKey();
  }

  const cancelButton = (label: string) => <Button variant="ghost" onClick={onClose}>{label}</Button>;
  return (
    <Modal open={open} onClose={onClose} title={tr("exportSigningKey")} size="sm" closeBlocked={state === "rotating"} disableBackdropClose={state === "rotating"}>
      {state === "confirm" && (
        <div className="flex flex-col gap-3 text-ui text-text-secondary">
          <p>{tr("exportingRotatesTheKeyA")}</p>
          <p>{tr("theNewKeyNeverAppears")}</p>
          <label className="flex flex-col gap-1">
            <span>{tr.rich("typeToContinue", { word: (c) => <span className="font-mono font-semibold text-text-primary">{c}</span> })}</span>
            <Input type="text" value={phrase} onChange={(e) => setPhrase(e.target.value)} className="font-mono" autoFocus />
          </label>
          <div className="flex justify-end gap-2">
            {cancelButton(tr("cancel"))}
            <Button disabled={phrase !== "EXPORT"} onClick={() => void handleExport()}>{tr("rotateAndCopy")}</Button>
          </div>
        </div>
      )}

      {state === "rotating" && (
        <p role="status" className="flex items-center gap-3 py-4 text-ui text-text-secondary">
          <Loader2 size={16} className="animate-spin" aria-hidden />
          {tr("rotatingKey")}
        </p>
      )}

      {state === "copied" && (
        <div className="flex flex-col gap-3">
          <div className="flex items-start gap-2 text-status-success">
            <Check size={16} className="mt-0.5 shrink-0" aria-hidden />
            <div>
              <p className="text-ui font-medium">{tr("copiedToClipboard")}</p>
              <p className="text-xs text-text-tertiary">{tr("pasteWithin", { seconds: secondsLeft })}</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs tabular-nums text-text-tertiary">
              <Clipboard size={12} className="mr-1 inline" aria-hidden />
              {tr("autoClearsIn", { seconds: secondsLeft })}
            </span>
            <Button variant="secondary" onClick={() => void clearClipboard(400)}>{tr("clearNow")}</Button>
          </div>
        </div>
      )}

      {state === "copy_failed" && (
        <div className="flex flex-col gap-3">
          <SigningError message={tr("copyRefused", { reason: errorMsg })} />
          <div className="flex justify-end gap-2">
            {cancelButton(tr("closeWithoutCopying"))}
            <Button onClick={() => void copyPendingKey()}>{tr("copyAgain")}</Button>
          </div>
        </div>
      )}

      {(state === "clearing" || state === "cleared") && (
        <p role="status" className="flex items-center gap-2 py-4 text-ui text-text-secondary">
          {state === "clearing" ? <Clipboard size={16} aria-hidden /> : <Check size={16} className="text-status-success" aria-hidden />}
          {state === "clearing" ? tr("clearingClipboard") : tr("clipboardCleared")}
        </p>
      )}

      {state === "clear_failed" && (
        <div className="flex flex-col gap-3">
          <SigningError message={tr("clearRefused", { reason: errorMsg })} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => void clearClipboard(400)}>{tr("tryAgain")}</Button>
            <Button variant="secondary" onClick={onClose}>{tr("iClearedIt")}</Button>
          </div>
        </div>
      )}

      {state === "error" && (
        <div className="flex flex-col gap-3">
          <SigningError message={errorMsg} />
          <div className="flex justify-end">{cancelButton(tr("close"))}</div>
        </div>
      )}
    </Modal>
  );
}
