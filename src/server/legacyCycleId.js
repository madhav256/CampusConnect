/**
 * Milestone 25.2 — Legacy Cycle ID Derivation
 *
 * Derives a deterministic, canonical legacy cycle ID for pre-M23 historical cancellations.
 * Computes a 31-character identifier by prefixing 'legacy_' to the first 24 hexadecimal characters
 * of the SHA-256 digest of the eventId.
 */

import crypto from "node:crypto";

/**
 * Derives a deterministic legacy cancellation cycle ID.
 *
 * @param {string} eventId - Unique event identifier.
 * @returns {string} Exactly 31-character canonical cycle ID matching ^[a-zA-Z0-9_-]{10,64}$.
 */
export function deriveLegacyCycleId(eventId) {
  if (!eventId || typeof eventId !== "string") {
    throw new TypeError("deriveLegacyCycleId requires a non-empty string eventId");
  }
  const hash = crypto.createHash("sha256").update(eventId).digest("hex").slice(0, 24);
  return `legacy_${hash}`;
}
