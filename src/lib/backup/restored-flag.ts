/**
 * @module backup/restored-flag
 * @description Carries "a backup was restored" across the reload that follows,
 * so the operator hears about it from the app that runs on the restored data.
 * @license GPL-3.0-only
 */

const KEY = "ados:backup-restored";

/** Restored without errors; call right before the reload. */
export function markBackupRestored(): void {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // Storage refused: the restore stands, only its notice is lost.
  }
}

/** True once after such a reload. */
export function takeBackupRestored(): boolean {
  try {
    const marked = sessionStorage.getItem(KEY) !== null;
    sessionStorage.removeItem(KEY);
    return marked;
  } catch {
    return false;
  }
}
