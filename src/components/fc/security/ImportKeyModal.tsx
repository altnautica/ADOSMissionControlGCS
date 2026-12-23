"use client";

/**
 * @module components/fc/security/ImportKeyModal
 * @description Paste-a-64-char-hex flow for bringing an existing signing
 * key into this browser.
 *
 * Used in two scenarios:
 *   1. The flight controller already has a key enrolled (by another
 *      browser or by a factory-provisioning step) and this browser
 *      needs to start signing with the same key.
 *   2. Operator is restoring a signing key from a backup (clipboard
 *      paste after an ExportKeyModal rotation on another device).
 *
 * The key is stored as raw bytes in this browser's IndexedDB, where script
 * running on the page can read it. No FC enrollment happens here because the key is assumed
 * to already be on the FC. The next signed command to the FC will either
 * succeed (confirming the paste was correct) or be rejected (the FC holds a
 * different key); the FC sends no signal either way.
 *
 * This is the "bring your own key" path for an operator whose key already
 * lives on the FC from another browser.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { importAndStore } from "@/lib/protocol/signing-keystore";
import { allocateLocalLinkId } from "@/lib/protocol/link-id-allocator";
import { useSigningStore } from "@/stores/signing-store";
import { SigningError } from "./signing/SigningError";

interface Props {
  droneId: string;
  open: boolean;
  onClose: () => void;
}

type ImportState = "entry" | "importing" | "done" | "error";

const HEX_RE = /^[0-9a-fA-F]+$/;
const REQUIRED_LEN = 64;
// 3.0 bits/char rejects weak keys (all zeros at 0, 2-symbol alternating
// at 1, 4-symbol patterns at 2) while leaving headroom for real random
// SHA-256-style hex which lands at ~3.9 with natural variance rather
// than exactly 4.0.
const MIN_SHANNON_BITS_PER_CHAR = 3.0;

export function ImportKeyModal({ droneId, open, onClose }: Props) {
  const tr = useTranslations("fcPanels.importKeyModal");
  const [hex, setHex] = useState("");
  const [state, setState] = useState<ImportState>("entry");
  const [errorMsg, setErrorMsg] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const setBrowserKey = useSigningStore((s) => s.setBrowserKey);

  useEffect(() => {
    if (!open) return;
    setHex("");
    setState("entry");
    setErrorMsg("");
  }, [open]);

  // Inline validation. Computed on every keystroke so the Import button
  // only lights up when the paste is actually viable.
  const validation = useMemo(() => validateHex(hex), [hex]);

  async function handleImport() {
    if (!validation.valid) return;
    setState("importing");
    setErrorMsg("");
    try {
      const rawBytes = hexToBytes(hex);
      const linkId = allocateLocalLinkId();
      const record = await importAndStore({
        droneId,
        userId: null,
        keyBytes: rawBytes,
        linkId,
      });
      setBrowserKey(droneId, {
        keyId: record.keyId,
        enrolledAt: record.enrolledAt,
        enrollmentState: "enrolled",
      });
      setState("done");
      setTimeout(onClose, 1200);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setState("error");
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={tr("importSigningKey")} size="sm" initialFocusRef={inputRef} closeBlocked={state === "importing"} disableBackdropClose={state === "importing"}>
      {state === "entry" && (
        <div className="flex flex-col gap-3 text-ui text-text-secondary">
          <p>{tr("pasteA64CharacterHex")}</p>
          <label className="flex flex-col gap-1">
            <span>{tr("signingKeyHex")}</span>
            <textarea
              ref={inputRef}
              value={hex}
              onChange={(e) => setHex(e.target.value.trim())}
              className="min-h-20 w-full resize-none break-all rounded-md border border-border-default bg-bg-tertiary px-3 py-2 font-mono text-xs text-text-primary focus-ring"
              placeholder={tr("n64LowercaseHexChars")}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
            />
          </label>
          {hex.length > 0 && <SigningError message={validation.problem ? tr(`invalid.${validation.problem.key}`, validation.problem.values) : null} />}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>{tr("cancel")}</Button>
            <Button disabled={!validation.valid} onClick={() => void handleImport()}>{tr("import")}</Button>
          </div>
        </div>
      )}

      {state === "importing" && (
        <p role="status" className="flex items-center gap-3 py-4 text-ui text-text-secondary">
          <Loader2 size={16} className="animate-spin" aria-hidden />
          {tr("importingKey")}
        </p>
      )}

      {state === "done" && (
        <p role="status" className="flex items-center gap-2 py-4 text-ui text-status-success">
          <Check size={16} aria-hidden />
          {tr("keyImportedSignedCommandsWill")}
        </p>
      )}

      {state === "error" && (
        <div className="flex flex-col gap-3">
          <SigningError message={errorMsg} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>{tr("close")}</Button>
            <Button variant="secondary" onClick={() => setState("entry")}>{tr("tryAgain")}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ──────────────────────────────────────────────────────────────
// Validation helpers (exported for unit tests)
// ──────────────────────────────────────────────────────────────

export interface ValidationResult {
  valid: boolean;
  /** Under `fcPanels.importKeyModal.invalid`. */
  problem?: { key: "length" | "notHex" | "weak"; values?: Record<string, number> };
}

/**
 * Validate a pasted hex string. Must be 64 lowercase or mixed-case hex
 * chars and must clear a Shannon-entropy floor so trivially-weak keys
 * (all zeros, repeating patterns) are rejected before they hit the FC.
 */
export function validateHex(hex: string): ValidationResult {
  if (hex.length === 0) {
    return { valid: false };
  }
  if (hex.length !== REQUIRED_LEN) {
    return {
      valid: false,
      problem: { key: "length", values: { expected: REQUIRED_LEN, count: hex.length } },
    };
  }
  if (!HEX_RE.test(hex)) {
    return { valid: false, problem: { key: "notHex" } };
  }
  const entropy = shannonBitsPerChar(hex.toLowerCase());
  if (entropy < MIN_SHANNON_BITS_PER_CHAR) {
    return { valid: false, problem: { key: "weak" } };
  }
  return { valid: true };
}

/** Shannon entropy in bits per char over the observed alphabet. */
export function shannonBitsPerChar(s: string): number {
  if (s.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Parse lowercase or mixed-case hex into a Uint8Array. Assumes pre-validated. */
export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}
