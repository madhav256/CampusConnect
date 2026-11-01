/**
 * Milestone 25.2 Fix: Cancellation-Delivery Attestation Trigger Regression Test Suite
 *
 * Verifies that the server-owned Firestore trigger on eventNotificationDeliveries/{eventId}
 * (onDeliveryCompletedAttestCohort) reliably initiates authoritative waitlist reconciliation
 * and cohort attestation upon delivery completion.
 *
 * Covers:
 * - Gate A: Original Sequencing Defect Reproduction & Resolution
 * - Gate B: Trigger Transition Filtering & Infinite Loop Prevention
 * - Gate C: Duplicate & Concurrent Trigger Executions
 * - Gate D: Interrupted, Partial, and Resumed Delivery Flows
 * - Gate E: Stale Cancellation Cycle Protection
 * - Gate F: User-Visible Authorization Consequences (Confirmed RSVP Withdrawal Gate)
 * - Gate G: Lifecycle Policy Preservation (Pre-Kickoff Requeue, Post-Kickoff Expiry, Uncapped Events)
 */

import { describe, it, expect, beforeAll } from "vitest";
import { getAdminDb, FieldValue, Timestamp } from "../../scripts/adminClient.mjs";
import {
  onDeliveryCompletedAttestCohort,
  cancelRsvpWithPromotion,
  ensureCappedEventCancelledReconciled,
} from "../../src/server/index.js";
import { computeCohortProofDigest } from "../../src/server/cancellationReconciler.js";

const APEX_CAMPUS_ID = "apex-university";
const db = getAdminDb();

describe("Milestone 25.2 Fix: Cancellation Delivery Attestation Server Trigger", () => {
  beforeAll(async () => {
    // Seed standard campus
    await db.collection("campuses").doc(APEX_CAMPUS_ID).set(
      {
        id: APEX_CAMPUS_ID,
        name: "Apex University",
        status: "active",
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  // Helper to construct simulated Cloud Functions v2 change event
  function makeWrittenEvent(eventId, beforeData, afterData) {
    return {
      params: { eventId },
      data: {
        before: beforeData
          ? { exists: true, data: () => beforeData }
          : { exists: false, data: () => ({}) },
        after: afterData
          ? { exists: true, data: () => afterData }
          : { exists: false, data: () => ({}) },
      },
    };
  }

  // ==========================================================================
  // Gate A: Original Sequencing Defect Reproduction & Resolution
  // ==========================================================================

  describe("Gate A: Original Sequencing Defect Reproduction & Resolution", () => {
    it("proves attestation is skipped while delivery is pending, and completes when delivery finishes", async () => {
      const eventId = "evt_gate_a_sequencing_fix";
      const cycleId = "cycle_gate_a_seq_001";
      const user1 = "user_gate_a_attendee_1";
      const user2 = "user_gate_a_attendee_2";

      // 1. Seed cancelled capped event
      await db.collection("events").doc(eventId).set({
        id: eventId,
        title: "Gate A Capped Event",
        campusId: APEX_CAMPUS_ID,
        communityId: "comm_gate_a",
        status: "cancelled",
        capacity: 10,
        registrationType: "capped",
        cancellationCycleId: cycleId,
        startAt: Timestamp.fromMillis(Date.now() + 86400000),
        endAt: Timestamp.fromMillis(Date.now() + 90000000),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      await db.collection("eventCapacities").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        confirmedCount: 2,
        offeredCount: 0,
        waitlistCount: 0,
        headSequence: 1,
        nextSequence: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // 2. Seed 2 confirmed attendees
      await db.collection("eventRsvps").doc(`${eventId}_${user1}`).set({
        id: `${eventId}_${user1}`,
        eventId,
        userId: user1,
        campusId: APEX_CAMPUS_ID,
        createdAt: FieldValue.serverTimestamp(),
      });
      await db.collection("eventRsvps").doc(`${eventId}_${user2}`).set({
        id: `${eventId}_${user2}`,
        eventId,
        userId: user2,
        campusId: APEX_CAMPUS_ID,
        createdAt: FieldValue.serverTimestamp(),
      });

      // 3. Initial delivery ledger created as PENDING (as cancelEvent does)
      const initialLedger = {
        id: eventId,
        eventId,
        cycleId,
        campusId: APEX_CAMPUS_ID,
        status: "pending",
        checkpointVersion: 0,
        lastProcessedRsvpId: null,
        processedCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      await db.collection("eventNotificationDeliveries").doc(eventId).set(initialLedger);

      await db.collection("eventCancellationReconciliations").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        cycleId,
        status: "pending",
        lifecycleMode: "pre_kickoff",
        initialOfferedCount: 0,
        requeuedCount: 0,
        expiredPostKickoffCount: 0,
        noticesStagedCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // 4. Initial reconciliation attempt (simulating cancelEvent's immediate call)
      const initialRecon = await ensureCappedEventCancelledReconciled.run({ data: { eventId } });
      expect(initialRecon.success).toBe(true);

      // Verify: Attestation was NOT performed prematurely because delivery was pending!
      const midDeliverySnap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
      expect(midDeliverySnap.data().status).toBe("pending");
      expect(midDeliverySnap.data().cohortAttestedCycleId).toBeUndefined();

      // 5. Notification fan-out completes: delivery transitions to COMPLETED
      const completedLedger = {
        ...initialLedger,
        status: "completed",
        checkpointVersion: 1,
        lastProcessedRsvpId: `${eventId}_${user2}`,
        processedCount: 2,
        updatedAt: FieldValue.serverTimestamp(),
      };
      await db.collection("eventNotificationDeliveries").doc(eventId).set(completedLedger);

      // 6. Firestore onDocumentWritten trigger fires
      const writtenEvent = makeWrittenEvent(eventId, initialLedger, completedLedger);
      const triggerOutcome = await onDeliveryCompletedAttestCohort.run(writtenEvent);
      expect(triggerOutcome.status).toBe("attestation_completed");
      expect(triggerOutcome.cycleId).toBe(cycleId);

      // 7. Verify Authoritative Attestation Invariants in Firestore
      const finalDeliverySnap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
      const finalData = finalDeliverySnap.data();

      const expectedProof = computeCohortProofDigest([`${eventId}_${user1}`, `${eventId}_${user2}`]);

      expect(finalData.status).toBe("completed");
      expect(finalData.cohortAttestedCycleId).toBe(cycleId);
      expect(finalData.attestedRecipientCount).toBe(2);
      expect(finalData.cohortProofDigest).toBe(expectedProof);
      expect(finalData.lastChunkChainHash).toBe(expectedProof);
      expect(finalData.completedAt).toBeDefined();
      expect(finalData.cohortAttestedAt).toBeDefined();
    });
  });

  // ==========================================================================
  // Gate B: Trigger Transition Filtering & Recursion Loop Prevention
  // ==========================================================================

  describe("Gate B: Trigger Transition Filtering & Infinite Loop Prevention", () => {
    it("executes for in_progress -> completed transition", async () => {
      const eventId = "evt_gate_b_progress_to_completed";
      const cycleId = "cycle_gate_b_001";

      await db.collection("events").doc(eventId).set({
        id: eventId,
        title: "In Progress Transition Event",
        campusId: APEX_CAMPUS_ID,
        status: "cancelled",
        capacity: 5,
        cancellationCycleId: cycleId,
      });

      await db.collection("eventCancellationReconciliations").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        cycleId,
        status: "completed",
        initialOfferedCount: 0,
      });

      await db.collection("eventNotificationDeliveries").doc(eventId).set({
        id: eventId,
        eventId,
        cycleId,
        status: "completed",
        processedCount: 0,
        checkpointVersion: 2,
      });

      const before = { status: "in_progress", cycleId, checkpointVersion: 1 };
      const after = { status: "completed", cycleId, checkpointVersion: 2 };
      const event = makeWrittenEvent(eventId, before, after);

      const res = await onDeliveryCompletedAttestCohort.run(event);
      expect(res.status).toBe("attestation_completed");

      const snap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
      expect(snap.data().cohortAttestedCycleId).toBe(cycleId);
    });

    it("ignores updates that remain in status 'pending'", async () => {
      const eventId = "evt_gate_b_pending_to_pending";
      const before = { status: "pending", checkpointVersion: 0 };
      const after = { status: "pending", checkpointVersion: 0, lastProcessedRsvpId: "cursor" };

      const event = makeWrittenEvent(eventId, before, after);
      const res = await onDeliveryCompletedAttestCohort.run(event);
      expect(res).toBeNull();
    });

    it("prevents infinite trigger loops when attestation writes to the delivery ledger", async () => {
      const eventId = "evt_gate_b_no_loop";
      const cycleId = "cycle_gate_b_loop_check";

      // Document is already attested
      const attestedDoc = {
        status: "completed",
        cycleId,
        cohortAttestedCycleId: cycleId,
        cohortProofDigest: "00".repeat(32),
      };

      const event = makeWrittenEvent(eventId, { status: "completed", cycleId }, attestedDoc);
      const res = await onDeliveryCompletedAttestCohort.run(event);

      // Must cleanly return null without invoking reconciliation or looping
      expect(res).toBeNull();
    });
  });

  // ==========================================================================
  // Gate C: Duplicate & Concurrent Execution
  // ==========================================================================

  describe("Gate C: Duplicate & Concurrent Trigger Executions", () => {
    it("handles duplicate delivery of the same trigger event idempotently", async () => {
      const eventId = "evt_gate_c_duplicate_test";
      const cycleId = "cycle_gate_c_dup_001";

      await db.collection("events").doc(eventId).set({
        id: eventId,
        status: "cancelled",
        capacity: 10,
        cancellationCycleId: cycleId,
      });

      await db.collection("eventCancellationReconciliations").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        cycleId,
        status: "completed",
        initialOfferedCount: 0,
      });

      await db.collection("eventNotificationDeliveries").doc(eventId).set({
        id: eventId,
        eventId,
        cycleId,
        status: "completed",
        processedCount: 0,
      });

      const event = makeWrittenEvent(eventId, { status: "pending" }, { status: "completed", cycleId });

      // First execution attests
      const run1 = await onDeliveryCompletedAttestCohort.run(event);
      expect(run1.status).toBe("attestation_completed");

      // Duplicate second execution identifies document is already attested
      const run2 = await onDeliveryCompletedAttestCohort.run(event);
      expect(run2.status).toBe("already_attested");
      expect(run2.cycleId).toBe(cycleId);
    });

    it("converges consistently under concurrent trigger invocations", async () => {
      const eventId = "evt_gate_c_concurrent_test";
      const cycleId = "cycle_gate_c_conc_001";

      await db.collection("events").doc(eventId).set({
        id: eventId,
        status: "cancelled",
        capacity: 10,
        cancellationCycleId: cycleId,
      });

      await db.collection("eventCancellationReconciliations").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        cycleId,
        status: "completed",
        initialOfferedCount: 0,
      });

      await db.collection("eventNotificationDeliveries").doc(eventId).set({
        id: eventId,
        eventId,
        cycleId,
        status: "completed",
        processedCount: 0,
      });

      const event = makeWrittenEvent(eventId, { status: "in_progress" }, { status: "completed", cycleId });

      // Concurrent invocation
      const [r1, r2] = await Promise.all([
        onDeliveryCompletedAttestCohort.run(event),
        onDeliveryCompletedAttestCohort.run(event),
      ]);

      const outcomes = [r1.status, r2.status];
      expect(outcomes).toContain("attestation_completed");

      const snap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
      expect(snap.data().cohortAttestedCycleId).toBe(cycleId);
    });
  });

  // ==========================================================================
  // Gate D: Interrupted & Resumed Delivery
  // ==========================================================================

  describe("Gate D: Interrupted, Partial, and Resumed Delivery Flows", () => {
    it("does not attest during intermediate in_progress chunk delivery", async () => {
      const eventId = "evt_gate_d_partial_chunk";
      const event = makeWrittenEvent(
        eventId,
        { status: "in_progress", checkpointVersion: 1 },
        { status: "in_progress", checkpointVersion: 2, lastProcessedRsvpId: "chunk_cursor" }
      );

      const res = await onDeliveryCompletedAttestCohort.run(event);
      expect(res).toBeNull();
    });

    it("successfully attests when resumed delivery finally reaches completed", async () => {
      const eventId = "evt_gate_d_resumed_complete";
      const cycleId = "cycle_gate_d_resume_001";

      await db.collection("events").doc(eventId).set({
        id: eventId,
        status: "cancelled",
        capacity: 10,
        cancellationCycleId: cycleId,
      });

      await db.collection("eventCancellationReconciliations").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        cycleId,
        status: "completed",
        initialOfferedCount: 0,
      });

      await db.collection("eventNotificationDeliveries").doc(eventId).set({
        id: eventId,
        eventId,
        cycleId,
        status: "completed",
        checkpointVersion: 3,
        processedCount: 5,
      });

      const event = makeWrittenEvent(
        eventId,
        { status: "in_progress", checkpointVersion: 2 },
        { status: "completed", checkpointVersion: 3, cycleId }
      );

      const res = await onDeliveryCompletedAttestCohort.run(event);
      expect(res.status).toBe("attestation_completed");

      const snap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
      expect(snap.data().cohortAttestedCycleId).toBe(cycleId);
    });
  });

  // ==========================================================================
  // Gate E: Stale Cancellation Cycle Protection
  // ==========================================================================

  describe("Gate E: Stale Cancellation Cycle Protection", () => {
    it("rejects attestation if delivery ledger belongs to an old superseded cycle", async () => {
      const eventId = "evt_gate_e_stale_cycle";
      const oldCycleId = "cycle_old_superseded";
      const newActiveCycleId = "cycle_new_active";

      // Event is currently on new active cycle
      await db.collection("events").doc(eventId).set({
        id: eventId,
        status: "cancelled",
        capacity: 10,
        cancellationCycleId: newActiveCycleId,
      });

      // Delivery ledger is for the old cycle
      await db.collection("eventNotificationDeliveries").doc(eventId).set({
        id: eventId,
        eventId,
        cycleId: oldCycleId,
        status: "completed",
        processedCount: 0,
      });

      const event = makeWrittenEvent(
        eventId,
        { status: "in_progress", cycleId: oldCycleId },
        { status: "completed", cycleId: oldCycleId }
      );

      const res = await onDeliveryCompletedAttestCohort.run(event);
      expect(res.status).toBe("stale_cycle_rejected");
      expect(res.deliveryCycleId).toBe(oldCycleId);
      expect(res.activeCycleId).toBe(newActiveCycleId);

      const snap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
      expect(snap.data().cohortAttestedCycleId).toBeUndefined();
    });
  });

  // ==========================================================================
  // Gate F: User-Visible Authorization Consequences
  // ==========================================================================

  describe("Gate F: User-Visible Authorization Consequences", () => {
    it("blocks confirmed attendee withdrawal before attestation, and allows it after attestation", async () => {
      const eventId = "evt_gate_f_withdrawal_gate";
      const cycleId = "cycle_gate_f_001";
      const attendeeId = "attendee_gate_f_bob";

      // 1. Create cancelled capped event
      await db.collection("events").doc(eventId).set({
        id: eventId,
        title: "Gate F Withdrawal Event",
        campusId: APEX_CAMPUS_ID,
        status: "cancelled",
        capacity: 5,
        cancellationCycleId: cycleId,
      });

      await db.collection("eventCapacities").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        confirmedCount: 1,
        offeredCount: 0,
        waitlistCount: 0,
        headSequence: 1,
        nextSequence: 1,
      });

      await db.collection("eventRsvps").doc(`${eventId}_${attendeeId}`).set({
        id: `${eventId}_${attendeeId}`,
        eventId,
        userId: attendeeId,
        campusId: APEX_CAMPUS_ID,
        createdAt: FieldValue.serverTimestamp(),
      });

      await db.collection("eventCancellationReconciliations").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        cycleId,
        status: "completed",
        initialOfferedCount: 0,
      });

      // 2. Ledger in COMPLETED but NOT YET ATTESTED
      await db.collection("eventNotificationDeliveries").doc(eventId).set({
        id: eventId,
        eventId,
        cycleId,
        status: "completed",
        processedCount: 1,
        checkpointVersion: 1,
      });

      const authContext = {
        uid: attendeeId,
        email: `${attendeeId}@apex.edu`,
        campusId: APEX_CAMPUS_ID,
      };

      // 3. Attempt withdrawal BEFORE attestation -> MUST FAIL with FAILED_PRECONDITION
      await expect(
        cancelRsvpWithPromotion.run({
          data: { eventId },
          auth: authContext,
        })
      ).rejects.toMatchObject({
        code: "failed-precondition",
        message: expect.stringContaining("Cannot withdraw RSVP while event cancellation notifications are still being delivered"),
      });

      // 4. Trigger executes to attest the completed delivery
      const writtenEvent = makeWrittenEvent(
        eventId,
        { status: "in_progress", cycleId },
        { status: "completed", cycleId }
      );
      const triggerRes = await onDeliveryCompletedAttestCohort.run(writtenEvent);
      expect(triggerRes.status).toBe("attestation_completed");

      // 5. Attempt withdrawal AFTER attestation -> MUST SUCCEED
      const withdrawRes = await cancelRsvpWithPromotion.run({
        data: { eventId },
        auth: authContext,
      });
      expect(withdrawRes.success).toBe(true);

      // Verify RSVP deleted
      const rsvpSnap = await db.collection("eventRsvps").doc(`${eventId}_${attendeeId}`).get();
      expect(rsvpSnap.exists).toBe(false);

      // Verify confirmedCount decremented
      const capSnap = await db.collection("eventCapacities").doc(eventId).get();
      expect(capSnap.data().confirmedCount).toBe(0);
    });
  });

  // ==========================================================================
  // Gate G: Lifecycle Policy Preservation
  // ==========================================================================

  describe("Gate G: Lifecycle Policy Preservation", () => {
    it("safely skips uncapped events without requiring waitlist or attestation fields", async () => {
      const eventId = "evt_gate_g_uncapped_event";
      const cycleId = "cycle_gate_g_uncapped";

      // Uncapped event has no capacity and no cancellationCycleId
      await db.collection("events").doc(eventId).set({
        id: eventId,
        title: "Uncapped Cultural Fest",
        campusId: APEX_CAMPUS_ID,
        status: "cancelled",
      });

      await db.collection("eventNotificationDeliveries").doc(eventId).set({
        id: eventId,
        eventId,
        cycleId,
        status: "completed",
        processedCount: 1,
      });

      const event = makeWrittenEvent(
        eventId,
        { status: "in_progress", cycleId },
        { status: "completed", cycleId }
      );

      const res = await onDeliveryCompletedAttestCohort.run(event);
      expect(res.status).toBe("uncapped_event_skipped");

      const snap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
      expect(snap.data().cohortAttestedCycleId).toBeUndefined();
    });
  });

  // ==========================================================================
  // Gate H: Real Emulator Event-Delivery Daemon Integration
  // ==========================================================================

  describe("Gate H: Real Emulator Event-Delivery Daemon Integration", () => {
    it("asynchronously executes trigger via live emulator daemon upon Firestore write", async () => {
      const eventId = "evt_gate_h_daemon_live_attest";
      const cycleId = "cycle_gate_h_live_001";
      const attendeeId = "user_gate_h_live_attendee";

      // 1. Seed cancelled capped event with active cancellationCycleId
      await db.collection("events").doc(eventId).set({
        id: eventId,
        title: "Gate H Live Daemon Integration Event",
        campusId: APEX_CAMPUS_ID,
        communityId: "comm_gate_h",
        status: "cancelled",
        capacity: 15,
        registrationType: "capped",
        cancellationCycleId: cycleId,
        startAt: Timestamp.fromMillis(Date.now() + 86400000),
        endAt: Timestamp.fromMillis(Date.now() + 90000000),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // 2. Seed capacity coordinator
      await db.collection("eventCapacities").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        confirmedCount: 1,
        offeredCount: 0,
        waitlistCount: 0,
        headSequence: 1,
        nextSequence: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // 3. Seed 1 confirmed attendee
      await db.collection("eventRsvps").doc(`${eventId}_${attendeeId}`).set({
        id: `${eventId}_${attendeeId}`,
        eventId,
        userId: attendeeId,
        campusId: APEX_CAMPUS_ID,
        status: "confirmed",
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // 4. Seed reconciliation ledger as completed
      await db.collection("eventCancellationReconciliations").doc(eventId).set({
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        cycleId,
        status: "completed",
        action: "reconcile_cancelled_event",
        startedAt: FieldValue.serverTimestamp(),
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // 5a. Create initial delivery ledger document as PENDING
      const initialLedger = {
        id: eventId,
        eventId,
        cycleId,
        campusId: APEX_CAMPUS_ID,
        communityId: "comm_gate_h",
        status: "pending",
        checkpointVersion: 0,
        lastProcessedRsvpId: null,
        processedCount: 0,
        totalEligibleCount: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      await db.collection("eventNotificationDeliveries").doc(eventId).set(initialLedger);

      // 5b. Read document back and confirm that it is pending and unattested before transition
      const pendingSnap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
      expect(pendingSnap.exists).toBe(true);
      expect(pendingSnap.id).toBe(eventId);
      const pendingData = pendingSnap.data();
      expect(pendingData.status).toBe("pending");
      expect(pendingData.cycleId).toBe(cycleId);
      expect(pendingData.processedCount).toBe(0);
      expect(pendingData.totalEligibleCount).toBe(1);
      expect(pendingData.cohortAttestedCycleId).toBeUndefined();
      expect(pendingData.cohortAttestedAt).toBeUndefined();
      expect(pendingData.attestedRecipientCount).toBeUndefined();
      expect(pendingData.cohortProofDigest).toBeUndefined();
      expect(pendingData.lastChunkChainHash).toBeUndefined();

      // 5c. Update the existing document to COMPLETED (in-place update on same document ID)
      // Notice: Do NOT invoke .run() or any handler directly! We rely entirely on the running Functions daemon.
      await db.collection("eventNotificationDeliveries").doc(eventId).update({
        status: "completed",
        checkpointVersion: 1,
        lastProcessedRsvpId: `${eventId}_${attendeeId}`,
        processedCount: 1,
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // 6. Poll Firestore Emulator document until the background Functions daemon
      // processes the update event and writes the 6 authoritative attestation fields.
      const maxWaitMs = 20000;
      const pollIntervalMs = 250;
      const startTime = Date.now();
      let liveDoc = null;
      let lastObservedState = null;

      while (Date.now() - startTime < maxWaitMs) {
        const snap = await db.collection("eventNotificationDeliveries").doc(eventId).get();
        if (snap.exists) {
          lastObservedState = snap.data();
          if (lastObservedState.cohortAttestedCycleId === cycleId) {
            liveDoc = lastObservedState;
            break;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      }

      if (!liveDoc) {
        throw new Error(
          `Gate H timed out waiting for Functions emulator to attest cohort after transition to completed. ` +
          `Last observed doc state: ${JSON.stringify(lastObservedState)}`
        );
      }

      // 7. Verify all 6 Authoritative Attestation Invariants and Recipient Cohort Matching
      const expectedProof = computeCohortProofDigest([`${eventId}_${attendeeId}`]);

      expect(liveDoc).not.toBeNull();
      expect(liveDoc.id).toBe(eventId);
      expect(liveDoc.status).toBe("completed");
      expect(liveDoc.cohortAttestedCycleId).toBe(cycleId);
      expect(liveDoc.attestedRecipientCount).toBe(1);
      expect(liveDoc.cohortProofDigest).toBe(expectedProof);
      expect(liveDoc.lastChunkChainHash).toBe(expectedProof);
      expect(liveDoc.completedAt).toBeDefined();
      expect(liveDoc.cohortAttestedAt).toBeDefined();
    }, 30000);
  });
});
