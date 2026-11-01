/**
 * Milestone 25.2 — Cancellation Reconciliation Domain Model & Validator
 *
 * Defines the canonical schema, status enumerations, and validation rules
 * for eventCancellationReconciliations/{eventId} documents.
 */

export const RECONCILIATION_STATUS = Object.freeze({
  PENDING: "pending",
  IN_PROGRESS: "in_progress",
  AUDITING: "auditing",
  COMPLETED: "completed",
  SUPERSEDED: "superseded",
  FAILED_INTEGRITY: "failed_integrity",
});

export const CANCELLATION_RECONCILIATION_STATUSES = Object.freeze([
  RECONCILIATION_STATUS.PENDING,
  RECONCILIATION_STATUS.IN_PROGRESS,
  RECONCILIATION_STATUS.AUDITING,
  RECONCILIATION_STATUS.COMPLETED,
  RECONCILIATION_STATUS.SUPERSEDED,
  RECONCILIATION_STATUS.FAILED_INTEGRITY,
]);

export const RECONCILIATION_SERVER_OWNED_STATUSES = Object.freeze([
  RECONCILIATION_STATUS.IN_PROGRESS,
  RECONCILIATION_STATUS.AUDITING,
  RECONCILIATION_STATUS.COMPLETED,
  RECONCILIATION_STATUS.FAILED_INTEGRITY,
]);

export const CANCELLATION_LIFECYCLE_MODES = Object.freeze({
  PRE_KICKOFF: "pre_kickoff",
  POST_KICKOFF: "post_kickoff",
});

export const CANCELLATION_LIFECYCLE_MODE_VALUES = Object.freeze([
  CANCELLATION_LIFECYCLE_MODES.PRE_KICKOFF,
  CANCELLATION_LIFECYCLE_MODES.POST_KICKOFF,
]);

export const EVENT_CANCELLATION_RECONCILIATION_FIELDS = Object.freeze([
  "id",
  "eventId",
  "campusId",
  "communityId",
  "actorId",
  "cycleId",
  "status",
  "lifecycleMode",
  "initialOfferedCount",
  "requeuedCount",
  "expiredPostKickoffCount",
  "noticesStagedCount",
  "auditCursorSeq",
  "auditedNoticesCount",
  "failureReason",
  "completedAt",
  "createdAt",
  "updatedAt",
]);

const ALLOWED_RECONCILIATION_FIELDS = new Set(EVENT_CANCELLATION_RECONCILIATION_FIELDS);

export const RECONCILIATION_FAILURE_REASONS = Object.freeze([
  "missing_outbox_record",
  "conservation_mismatch",
  "audit_count_mismatch",
  "cycle_mismatch",
  "missing_delivery_ledger",
  "unresolvable_cycle_conflict",
  "unresolvable_lifecycle_mode",
]);

const CANONICAL_CYCLE_ID_REGEX = /^[a-zA-Z0-9_-]{10,64}$/;

/**
 * Generic Firestore Timestamp Structural and Consistency Validator.
 *
 * @param {unknown} val
 * @returns {boolean} True if val matches SDK timestamp structure
 */
export function isFirestoreTimestamp(val) {
  if (!val || typeof val !== "object" || Array.isArray(val)) return false;

  const hasValidSeconds =
    typeof val.seconds === "number" &&
    Number.isInteger(val.seconds) &&
    val.seconds >= -62135596800 &&
    val.seconds <= 253402300799;

  const hasValidNanos =
    typeof val.nanoseconds === "number" &&
    Number.isInteger(val.nanoseconds) &&
    val.nanoseconds >= 0 &&
    val.nanoseconds <= 999999999;

  if (!hasValidSeconds || !hasValidNanos) {
    return false;
  }

  if ("toMillis" in val) {
    if (typeof val.toMillis !== "function") return false;
    try {
      const ms = val.toMillis();
      if (typeof ms !== "number" || !Number.isFinite(ms)) return false;
      const exactMs = val.seconds * 1000 + val.nanoseconds / 1e6;
      const floorMs = val.seconds * 1000 + Math.floor(val.nanoseconds / 1e6);
      const matchesClientSdk = Math.abs(ms - exactMs) < 1e-6;
      const matchesAdminSdk = Math.abs(ms - floorMs) < 1e-6;
      if (!matchesClientSdk && !matchesAdminSdk) return false;
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Full-resolution Firestore Timestamp comparator.
 *
 * @param {{ seconds: number, nanoseconds: number }} a
 * @param {{ seconds: number, nanoseconds: number }} b
 * @returns {number} -1 if a < b, 1 if a > b, 0 if a == b
 */
export function compareFirestoreTimestamps(a, b) {
  if (a.seconds !== b.seconds) return a.seconds < b.seconds ? -1 : 1;
  if (a.nanoseconds !== b.nanoseconds) return a.nanoseconds < b.nanoseconds ? -1 : 1;
  return 0;
}

/**
 * Domain-specific helper checking if a timestamp is strictly after the Unix epoch.
 *
 * @param {{ seconds: number, nanoseconds: number }} ts
 * @returns {boolean}
 */
export function isStrictlyPostEpochTimestamp(ts) {
  if (!isFirestoreTimestamp(ts)) return false;
  return ts.seconds > 0 || (ts.seconds === 0 && ts.nanoseconds > 0);
}

/**
 * Parses a validated Firestore Timestamp to integer milliseconds.
 *
 * @param {{ seconds: number, nanoseconds: number }} val
 * @returns {number|null}
 */
export function parseTimestampToMs(val) {
  if (!isFirestoreTimestamp(val)) return null;
  return Math.floor(val.seconds * 1000 + val.nanoseconds / 1000000);
}

/**
 * Validates the complete structure and value semantics of a cancellation reconciliation record.
 *
 * @param {unknown} data - Record to validate
 * @returns {boolean}
 */
export function validateCancellationReconciliation(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;

  // 1. Strict unknown field policy (fail-closed schema enforcement)
  const keys = Object.keys(data);
  if (keys.length !== EVENT_CANCELLATION_RECONCILIATION_FIELDS.length) return false;
  if (keys.some((k) => !ALLOWED_RECONCILIATION_FIELDS.has(k))) return false;

  // 2. Identity and routing invariants
  if (typeof data.id !== "string" || !data.id) return false;
  if (typeof data.eventId !== "string" || !data.eventId || data.id !== data.eventId) return false;
  if (typeof data.campusId !== "string" || !data.campusId) return false;
  if (typeof data.communityId !== "string" || !data.communityId) return false;
  if (typeof data.actorId !== "string" || !data.actorId) return false;
  if (typeof data.cycleId !== "string" || !CANONICAL_CYCLE_ID_REGEX.test(data.cycleId)) return false;

  // 3. Status and lifecycle mode enumeration
  if (!CANCELLATION_RECONCILIATION_STATUSES.includes(data.status)) return false;
  if (!CANCELLATION_LIFECYCLE_MODE_VALUES.includes(data.lifecycleMode)) return false;

  // 4. Non-negative integer counter invariants
  if (!Number.isInteger(data.initialOfferedCount) || data.initialOfferedCount < 0) return false;
  if (!Number.isInteger(data.requeuedCount) || data.requeuedCount < 0) return false;
  if (!Number.isInteger(data.expiredPostKickoffCount) || data.expiredPostKickoffCount < 0) return false;
  if (!Number.isInteger(data.noticesStagedCount) || data.noticesStagedCount < 0) return false;
  if (!Number.isInteger(data.auditCursorSeq) || data.auditCursorSeq < 0) return false;
  if (!Number.isInteger(data.auditedNoticesCount) || data.auditedNoticesCount < 0) return false;

  // 5. Strict timestamp validation
  if (!isFirestoreTimestamp(data.createdAt)) return false;
  if (!isFirestoreTimestamp(data.updatedAt)) return false;

  // 6. Status-specific invariants: failureReason
  if (data.status === RECONCILIATION_STATUS.FAILED_INTEGRITY) {
    if (typeof data.failureReason !== "string" || !RECONCILIATION_FAILURE_REASONS.includes(data.failureReason)) {
      return false;
    }
  } else {
    if (data.failureReason !== null) return false;
  }

  // 7. Status-specific invariants: completedAt and conservation equations
  if (data.status === RECONCILIATION_STATUS.COMPLETED || data.status === RECONCILIATION_STATUS.SUPERSEDED) {
    if (!isFirestoreTimestamp(data.completedAt)) return false;
    if (data.initialOfferedCount !== data.requeuedCount + data.expiredPostKickoffCount) return false;
    if (data.noticesStagedCount !== data.initialOfferedCount) return false;
    if (data.auditedNoticesCount !== data.noticesStagedCount) return false;
    if (data.lifecycleMode === "pre_kickoff" && data.expiredPostKickoffCount !== 0) return false;
    if (data.lifecycleMode === "post_kickoff" && data.requeuedCount !== 0) return false;
    if (compareFirestoreTimestamps(data.createdAt, data.completedAt) > 0) return false;
    if (compareFirestoreTimestamps(data.completedAt, data.updatedAt) > 0) return false;
  } else {
    if (data.completedAt !== null) return false;
    if (compareFirestoreTimestamps(data.createdAt, data.updatedAt) > 0) return false;
  }

  return true;
}
