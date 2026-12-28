/**
 * @module agent/wifi-passphrase
 * @description The WPA2-PSK passphrase rule the access point enforces.
 * @license GPL-3.0-only
 */

/** WPA2-PSK passphrase rule: 8 to 63 printable ASCII characters, with no space
 * at either end, where nobody can see it. Returns
 * null when valid, else the reason key under `nodeSettings.network`. */
export function wpaPassphraseProblem(passphrase: string): string | null {
  if (passphrase.length < 8 || passphrase.length > 63) {
    return "hotspotPasswordLength";
  }
  if (!/^[\x20-\x7e]+$/.test(passphrase)) return "hotspotPasswordCharset";
  if (passphrase.trim() !== passphrase) return "edgeSpaces";
  return null;
}
