/**
 * Milestone 25.2 — Bounded Cancellation Reconciler Module
 *
 * Implements bounded reconciliation of active waitlist offers on cancelled events:
 * - R-01: B=5 pre-kickoff FIFO re-queue preserving queue precedence (INV-RQ1).
 * - R-03: B=5 post-kickoff terminal expiry under Proposal P-01 (SG-1).
 * - R-02: Paginated outbox audit and completion verification contract.
 * - attestActiveCycleDeliveryCompletion: Admin SDK attestation of attendee cancellation deliveries.
 * - ensureCappedEventCancelledReconciled: Idempotent recovery callable and background worker.
 */

import crypto from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { isValidCycleId } from "./cycleValidation.js";
import { deriveLegacyCycleId } from "./legacyCycleId.js";
import { RECONCILIATION_STATUS } from "../data/eventCancellationReconciliations.js";

const EMPTY_COHORT_PROOF_DIGEST = "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945";

/**
 * Computes deterministic cohort proof digest for a list of recipient IDs.
 *
 * @param {string[]} recipientIds
 * @returns {string} 64-character hex string
 */
export function computeCohortProofDigest(recipientIds = []) {
  if (!recipientIds || recipientIds.length === 0) {
    return EMPTY_COHORT_PROOF_DIGEST;
  }
  const canonical = JSON.stringify([...recipientIds].sort());
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

/**
 * Reconciles active waitlist offers on a cancelled event.
 *
 * @param {string} eventId - Unique event identifier
 * @param {object} options - Options { adminDb, expectedCycleId, batchLimit }
 * @returns {Promise<object>} Outcome object
 */
export async function reconcileCancelledEvent(eventId, options = {}) {
  const db = (options && (options.runTransaction || options.collection))
    ? options
    : (options && options.adminDb)
    ? options.adminDb
    : null;
  if (!db) {
    throw new Error("reconcileCancelledEvent requires adminDb option");
  }

  if (!eventId || typeof eventId !== "string") {
    return { status: "invalid_argument", message: "Invalid eventId" };
  }

  const eventRef = db.collection("events").doc(eventId);
  const capRef = db.collection("eventCapacities").doc(eventId);
  const reconRef = db.collection("eventCancellationReconciliations").doc(eventId);
  const contRef = db.collection("eventWaitlistContinuations").doc(`continuation_${eventId}`);

  const [eventSnap, capSnap, reconSnap] = await Promise.all([
    eventRef.get(),
    capRef.get(),
    reconRef.get(),
  ]);

  if (!eventSnap.exists) {
    return { status: "not_found", message: "Event not found" };
  }

  const eventData = eventSnap.data() || {};
  if (eventData.status !== "cancelled") {
    return { status: "not_cancelled", message: "Event is not cancelled" };
  }

  if (!reconSnap.exists) {
    return { status: "missing_reconciliation", message: "Reconciliation document not found" };
  }

  const reconData = reconSnap.data() || {};
  const expectedCycleId = options.expectedCycleId || reconData.cycleId;
  if (!isValidCycleId(expectedCycleId) || reconData.cycleId !== expectedCycleId) {
    return { status: "cycle_mismatch_rejected", message: "Cycle ID mismatch or invalid" };
  }

  if (reconData.status === RECONCILIATION_STATUS.COMPLETED || reconData.status === RECONCILIATION_STATUS.SUPERSEDED) {
    return { status: "already_completed", cycleId: reconData.cycleId };
  }
  if (reconData.status === RECONCILIATION_STATUS.FAILED_INTEGRITY) {
    return { status: "already_failed_integrity", cycleId: reconData.cycleId, failureReason: reconData.failureReason };
  }

  const capData = capSnap.exists ? capSnap.data() : null;
  const offeredCount = capData && Number.isInteger(capData.offeredCount) ? capData.offeredCount : 0;
  const isPostKickoff = reconData.lifecycleMode === "post_kickoff";

  // Branch 1: Direct Zero-Offer Fast Path
  if (reconData.initialOfferedCount === 0 && offeredCount === 0) {
    await contRef.set(
      {
        id: `continuation_${eventId}`,
        eventId,
        status: "completed",
        vacanciesRemaining: 0,
        normalizationRequired: false,
        generation: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await reconRef.update({
      status: RECONCILIATION_STATUS.COMPLETED,
      completedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return {
      status: "completed",
      cycleId: expectedCycleId,
      requeuedCount: 0,
      expiredPostKickoffCount: 0,
      noticesStagedCount: 0,
      auditedNoticesCount: 0,
    };
  }

  // Branch 2: Active Offers Require Resolution (R-01 or R-03)
  while (true) {
    const slotsQuery = await db
      .collection("eventWaitlistSlots")
      .where("eventId", "==", eventId)
      .where("status", "==", "offered")
      .orderBy("sequenceNumber", "desc")
      .limit(5)
      .get();

    if (slotsQuery.empty) {
      break;
    }

    const batchSlots = slotsQuery.docs.map((d) => d.data());
    const k = batchSlots.length;
    const minSeqInBatch = Math.min(...batchSlots.map((s) => s.sequenceNumber));

    await db.runTransaction(async (transaction) => {
      const liveCapSnap = await transaction.get(capRef);
      const liveCap = liveCapSnap.exists ? liveCapSnap.data() : {};

      const currentOffered = liveCap.offeredCount || 0;
      const newOffered = Math.max(0, currentOffered - k);

      for (const slot of batchSlots) {
        const slotRef = db.collection("eventWaitlistSlots").doc(`${eventId}_${slot.sequenceNumber}`);
        const memberRef = db.collection("eventWaitlistMembers").doc(`${eventId}_${slot.userId}`);
        const activeOutboxRef = db
          .collection("eventWaitlistOutbox")
          .doc(`${eventId}_${slot.sequenceNumber}_a${slot.offerAttempt || 1}`);
        const suspendOutboxRef = db
          .collection("eventWaitlistOutbox")
          .doc(`${eventId}_${slot.sequenceNumber}_suspend_${expectedCycleId}`);

        if (isPostKickoff) {
          // R-03: Post-kickoff terminal expiry under Proposal P-01
          transaction.update(slotRef, {
            status: "expired",
            resolvedAt: FieldValue.serverTimestamp(),
            cancellationCycleId: expectedCycleId,
          });
          transaction.delete(memberRef);
          transaction.set(
            suspendOutboxRef,
            {
              id: `outbox_${eventId}_${slot.sequenceNumber}_suspend_${expectedCycleId}`,
              eventId,
              candidateSequence: slot.sequenceNumber,
              recipientId: slot.userId,
              type: "event_waitlist_offer_suspended",
              status: "pending",
              cycleId: expectedCycleId,
              mode: "post_kickoff",
              offerAttempt: slot.offerAttempt || 1,
              causalOrder: {
                offerAttempt: slot.offerAttempt || 1,
                stageOrder: 1,
              },
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        } else {
          // R-01: Pre-kickoff FIFO re-queue
          transaction.update(slotRef, {
            status: "waiting",
            offeredAt: null,
            offerExpiresAt: null,
            cancellationCycleId: expectedCycleId,
          });
          transaction.update(memberRef, {
            status: "waiting",
            updatedAt: FieldValue.serverTimestamp(),
          });
          transaction.set(
            suspendOutboxRef,
            {
              id: `outbox_${eventId}_${slot.sequenceNumber}_suspend_${expectedCycleId}`,
              eventId,
              candidateSequence: slot.sequenceNumber,
              recipientId: slot.userId,
              type: "event_waitlist_offer_suspended",
              status: "pending",
              cycleId: expectedCycleId,
              mode: "requeue",
              offerAttempt: slot.offerAttempt || 1,
              causalOrder: {
                offerAttempt: slot.offerAttempt || 1,
                stageOrder: 1,
              },
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        transaction.set(
          activeOutboxRef,
          {
            status: "abandoned_stale",
            lockedUntil: null,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      // Coordinator adjustments
      if (isPostKickoff) {
        transaction.update(capRef, {
          offeredCount: newOffered,
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.update(reconRef, {
          expiredPostKickoffCount: FieldValue.increment(k),
          noticesStagedCount: FieldValue.increment(k),
          status: newOffered === 0 ? RECONCILIATION_STATUS.AUDITING : RECONCILIATION_STATUS.IN_PROGRESS,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        const currentHead = liveCap.headSequence || 1;
        const newHead = Math.min(currentHead, minSeqInBatch);
        transaction.update(capRef, {
          offeredCount: newOffered,
          waitlistCount: FieldValue.increment(k),
          headSequence: newHead,
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.update(reconRef, {
          requeuedCount: FieldValue.increment(k),
          noticesStagedCount: FieldValue.increment(k),
          status: newOffered === 0 ? RECONCILIATION_STATUS.AUDITING : RECONCILIATION_STATUS.IN_PROGRESS,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      // Fence continuation
      transaction.set(
        contRef,
        {
          id: `continuation_${eventId}`,
          eventId,
          status: "completed",
          vacanciesRemaining: 0,
          normalizationRequired: false,
          generation: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });
  }

  // Branch 3: Audit & Terminal Proof (R-02)
  const freshReconSnap = await reconRef.get();
  const freshRecon = freshReconSnap.data() || {};

  // Validate Conservation Invariants
  const resolvedTotal = (freshRecon.requeuedCount || 0) + (freshRecon.expiredPostKickoffCount || 0);
  const initialOffered = freshRecon.initialOfferedCount || 0;
  const noticesStaged = freshRecon.noticesStagedCount || 0;

  if (resolvedTotal !== initialOffered || noticesStaged !== initialOffered) {
    await reconRef.update({
      status: RECONCILIATION_STATUS.FAILED_INTEGRITY,
      failureReason: "conservation_mismatch",
      completedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { status: "failed_integrity", failureReason: "conservation_mismatch" };
  }

  if (isPostKickoff && freshRecon.requeuedCount !== 0) {
    await reconRef.update({
      status: RECONCILIATION_STATUS.FAILED_INTEGRITY,
      failureReason: "conservation_mismatch",
      completedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { status: "failed_integrity", failureReason: "conservation_mismatch" };
  }

  if (!isPostKickoff && freshRecon.expiredPostKickoffCount !== 0) {
    await reconRef.update({
      status: RECONCILIATION_STATUS.FAILED_INTEGRITY,
      failureReason: "conservation_mismatch",
      completedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { status: "failed_integrity", failureReason: "conservation_mismatch" };
  }

  // Paginated Audit of suspension outbox documents
  const outboxDocs = await db
    .collection("eventWaitlistOutbox")
    .where("eventId", "==", eventId)
    .where("cycleId", "==", expectedCycleId)
    .where("type", "==", "event_waitlist_offer_suspended")
    .get();

  const auditedCount = outboxDocs.size;
  if (auditedCount !== noticesStaged) {
    await reconRef.update({
      status: RECONCILIATION_STATUS.FAILED_INTEGRITY,
      failureReason: "audit_count_mismatch",
      completedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { status: "failed_integrity", failureReason: "audit_count_mismatch" };
  }

  // Terminal completion verification
  await reconRef.update({
    status: RECONCILIATION_STATUS.COMPLETED,
    auditedNoticesCount: auditedCount,
    auditCursorSeq: 0,
    failureReason: null,
    completedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    status: "completed",
    cycleId: expectedCycleId,
    requeuedCount: freshRecon.requeuedCount || 0,
    expiredPostKickoffCount: freshRecon.expiredPostKickoffCount || 0,
    noticesStagedCount: noticesStaged,
    auditedNoticesCount: auditedCount,
  };
}

/**
 * Attests active-cycle cancellation notification delivery completion via Admin SDK.
 *
 * @param {string} eventId
 * @param {string} cycleId
 * @param {object} options
 * @returns {Promise<object>}
 */
export async function attestActiveCycleDeliveryCompletion(eventId, cycleId, options = {}) {
  const db = options.adminDb;
  if (!db) {
    throw new Error("attestActiveCycleDeliveryCompletion requires adminDb");
  }

  if (!isValidCycleId(cycleId)) {
    throw new Error("Invalid cycleId parameter");
  }

  const deliveryRef = db.collection("eventNotificationDeliveries").doc(eventId);
  const deliverySnap = await deliveryRef.get();
  if (!deliverySnap.exists) {
    throw new Error("Delivery ledger does not exist");
  }

  const delivery = deliverySnap.data();
  if (delivery.status !== "completed") {
    throw new Error("Cannot attest delivery: delivery ledger status is not completed");
  }

  if (delivery.cycleId && delivery.cycleId !== cycleId) {
    throw new Error(
      `Cannot attest delivery: delivery ledger cycleId (${delivery.cycleId}) does not match expected cycleId (${cycleId})`
    );
  }

  if (delivery.cohortAttestedCycleId === cycleId) {
    return {
      success: true,
      alreadyAttested: true,
      cohortAttestedCycleId: cycleId,
      attestedRecipientCount: delivery.attestedRecipientCount,
      cohortProofDigest: delivery.cohortProofDigest,
    };
  }

  const rsvpsSnap = await db
    .collection("eventRsvps")
    .where("eventId", "==", eventId)
    .get();

  const recipientIds = [];
  for (const doc of rsvpsSnap.docs) {
    recipientIds.push(doc.id);
  }

  const cohortProof = computeCohortProofDigest(recipientIds);
  const processedCount = delivery.processedCount || recipientIds.length;

  await deliveryRef.update({
    cohortAttestedCycleId: cycleId,
    attestedRecipientCount: processedCount,
    cohortProofDigest: cohortProof,
    lastChunkChainHash: cohortProof,
    completedAt: delivery.completedAt || FieldValue.serverTimestamp(),
    cohortAttestedAt: FieldValue.serverTimestamp(),
  });

  return {
    success: true,
    cohortAttestedCycleId: cycleId,
    attestedRecipientCount: processedCount,
    cohortProofDigest: cohortProof,
  };
}

/**
 * Idempotent recovery callable and background helper ensuring capped event is reconciled.
 *
 * @param {object} data - { eventId }
 * @param {object} context - Invocation context
 * @param {object} db - Firestore DB
 * @returns {Promise<object>}
 */
export async function ensureCappedEventCancelledReconciled(data, context, db) {
  const { eventId } = data || {};
  if (!eventId || typeof eventId !== "string") {
    throw new HttpsError("INVALID_ARGUMENT", "Invalid eventId parameter");
  }

  const firestore = db || context?.firestore;
  if (!firestore) {
    throw new HttpsError("INTERNAL", "Database reference not available");
  }

  const eventRef = firestore.collection("events").doc(eventId);
  const eventSnap = await eventRef.get();
  if (!eventSnap.exists) {
    throw new HttpsError("NOT_FOUND", "Event not found");
  }

  const eventData = eventSnap.data();
  if (eventData.status !== "cancelled") {
    throw new HttpsError("FAILED_PRECONDITION", "Event is not cancelled");
  }

  const reconRef = firestore.collection("eventCancellationReconciliations").doc(eventId);
  const reconSnap = await reconRef.get();

  // Fail-closed barrier on unproven legacy events
  if (!reconSnap.exists && !eventData.cancellationCycleId) {
    return {
      status: "ambiguous_legacy_provenance_rejected",
      message: "Unproven legacy cancelled event lacking reconciliation provenance",
      reconciled: false,
    };
  }

  const cycleId = eventData.cancellationCycleId || reconSnap.data()?.cycleId || deriveLegacyCycleId(eventId);
  const reconResult = await reconcileCancelledEvent(eventId, { adminDb: firestore, expectedCycleId: cycleId });

  // If delivery ledger exists and completed, perform attestation if needed
  const deliveryRef = firestore.collection("eventNotificationDeliveries").doc(eventId);
  const deliverySnap = await deliveryRef.get();
  if (
    deliverySnap.exists &&
    deliverySnap.data().status === "completed" &&
    (!deliverySnap.data().cycleId || deliverySnap.data().cycleId === cycleId) &&
    !deliverySnap.data().cohortAttestedCycleId
  ) {
    await attestActiveCycleDeliveryCompletion(eventId, cycleId, { adminDb: firestore });
  }

  return {
    success: true,
    status: reconResult.status,
    reconciliation: reconResult,
  };
}

/**
 * Milestone 25.2 Fix: Document written trigger handler for eventNotificationDeliveries/{eventId}.
 * When a delivery ledger transitions to "completed" for an active cancellation cycle
 * on a capped event, triggers authoritative waitlist reconciliation and delivery cohort attestation.
 *
 * @param {object} event - CloudEvent / Change event with { params: { eventId }, data: { before, after } }
 * @param {FirebaseFirestore.Firestore} db - Admin Firestore instance
 * @returns {Promise<object|null>} Outcome descriptor or null if ignored
 */
export async function handleDeliveryCompletedAttestCohort(event, db) {
  const eventId = event?.params?.eventId;
  if (!eventId || typeof eventId !== "string") {
    return null;
  }

  const afterSnap = event?.data?.after;
  if (!afterSnap || !afterSnap.exists) {
    return null;
  }

  const afterData = afterSnap.data() || {};
  if (afterData.status !== "completed") {
    return null;
  }

  // Prevent infinite trigger loop: If cohortAttestedCycleId is already present on this document,
  // attestation has already been recorded. Do not re-attest or loop!
  if (afterData.cohortAttestedCycleId) {
    return null;
  }

  const beforeSnap = event?.data?.before;
  const beforeData = beforeSnap?.exists ? beforeSnap.data() : null;
  if (beforeData?.cohortAttestedCycleId) {
    return null;
  }

  const firestore = db || (event?.context && event.context.firestore);
  if (!firestore) {
    throw new Error("handleDeliveryCompletedAttestCohort requires Firestore db");
  }

  // Authoritative re-read: Never rely solely on event payload
  const deliveryRef = firestore.collection("eventNotificationDeliveries").doc(eventId);
  const liveDeliverySnap = await deliveryRef.get();
  if (!liveDeliverySnap.exists) {
    return null;
  }

  const liveDelivery = liveDeliverySnap.data() || {};
  if (liveDelivery.status !== "completed") {
    return null;
  }

  if (liveDelivery.cohortAttestedCycleId) {
    return {
      status: "already_attested",
      cycleId: liveDelivery.cohortAttestedCycleId,
    };
  }

  const deliveryCycleId = liveDelivery.cycleId;
  if (!isValidCycleId(deliveryCycleId)) {
    console.warn(`[onDeliveryCompletedAttestCohort] Invalid cycleId "${deliveryCycleId}" on event ${eventId}`);
    return { status: "invalid_delivery_cycle", cycleId: deliveryCycleId };
  }

  // Authoritative check on parent event
  const eventRef = firestore.collection("events").doc(eventId);
  const liveEventSnap = await eventRef.get();
  if (!liveEventSnap.exists) {
    console.warn(`[onDeliveryCompletedAttestCohort] Parent event ${eventId} not found`);
    return { status: "event_not_found" };
  }

  const liveEvent = liveEventSnap.data() || {};
  if (liveEvent.status !== "cancelled") {
    console.warn(`[onDeliveryCompletedAttestCohort] Parent event ${eventId} is ${liveEvent.status}; skipping attestation.`);
    return { status: "event_not_cancelled", eventStatus: liveEvent.status };
  }

  // Check if event is capped or has an active cancellation cycle
  const capRef = firestore.collection("eventCapacities").doc(eventId);
  const capSnap = await capRef.get();
  const isCapped = Boolean(
    capSnap.exists ||
    liveEvent.cancellationCycleId ||
    liveEvent.capacity != null ||
    liveEvent.registrationType === "capped"
  );

  if (!isCapped && !liveEvent.cancellationCycleId) {
    return { status: "uncapped_event_skipped" };
  }

  // Stale cycle protection: Delivery cycle must match active cancellation cycle
  const activeCycleId = liveEvent.cancellationCycleId;
  if (activeCycleId && deliveryCycleId !== activeCycleId) {
    console.warn(
      `[onDeliveryCompletedAttestCohort] Stale delivery cycle "${deliveryCycleId}" does not match active cancellation cycle "${activeCycleId}" on event ${eventId}`
    );
    return {
      status: "stale_cycle_rejected",
      deliveryCycleId,
      activeCycleId,
    };
  }

  // Reconcile and attest through authoritative implementation
  const reconResult = await ensureCappedEventCancelledReconciled(
    { eventId },
    null,
    firestore
  );

  return {
    status: "attestation_completed",
    eventId,
    cycleId: activeCycleId || deliveryCycleId,
    reconciliation: reconResult,
  };
}
