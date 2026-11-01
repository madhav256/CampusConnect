/**
 * Milestone 25.2 — Cycle ID Validation and Generation
 *
 * Provides pure validation and generation for cancellation cycle IDs.
 * Enforces canonical regex ^[a-zA-Z0-9_-]{10,64}$ and provides
 * collision-resistant identifier generation combining millisecond timestamps
 * and 128-bit cryptographic random UUID entropy.
 */

import crypto from "node:crypto";

export const CANONICAL_CYCLE_ID_REGEX = /^[a-zA-Z0-9_-]{10,64}$/;

/**
 * Validates whether an identifier is a canonical cancellation cycle ID.
 *
 * @param {unknown} id - Candidate cycle identifier
 * @returns {boolean} True if id is a non-empty string satisfying canonical bounds
 */
export function isValidCycleId(id) {
  return typeof id === "string" && CANONICAL_CYCLE_ID_REGEX.test(id);
}

/**
 * Generates an authoritative, collision-resistant cancellation cycle ID.
 * Output format: cycle_<timestamp>_<uuid32> (exactly 52 characters).
 *
 * @returns {string} 52-character canonical cycle ID matching ^[a-zA-Z0-9_-]{10,64}$
 */
export function generateCycleId() {
  const rawUuidHex = crypto.randomUUID().replace(/-/g, "");
  return `cycle_${Date.now()}_${rawUuidHex}`;
}
