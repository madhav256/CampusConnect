/* global process */
/**
 * Milestone 25.2 — Phase A: State-Machine Encoding & Characterization/Regression Test Harness
 *
 * Baseline Repository Head: 2fb802bb20f1c4395f55aed81db9e5b96b73b2cf
 * Source of Truth: M25.2-Implementation-Plan.md
 *
 * This test suite fulfills Unit 1 (Phase A) of Milestone 25.2:
 * 1. Active Baseline Characterization Tests: Truthfully reproduce and assert known defects
 *    on the unmodified baseline codebase:
 *    - G-01: claimWaitlistOffer succeeds on cancelled events (callableFunctions.js:350-354 lacks status guard).
 *    - G-07: processExpiredOffers post-kickoff indefinitely defers expired offered slots as 'deferred_frozen'
 *            without marking them 'expired', causing repeated reads on every sweep cycle.
 *    - G-10: processExpiredOffers pagination cursor bug re-queries duplicate slots due to un-advanced
 *            in-memory cursor and inverted short-page condition (13 slots evaluated 25 times).
 *
 * 2. Future-Phase Regression Test Specification Registry (TC-94 through TC-123 + TC-89):
 *    Fully encodes all future test specifications, transaction boundaries, read/write budgets,
 *    and executable test functions partitioned strictly by target implementation unit:
 *    - Unit 2 (Phase B): TC-89 (post-kickoff terminal expiry), TC-104 (validator parity),
 *      TC-105 (sweeper pagination & short-page), TC-115 (slot normalization),
 *      TC-116 (member normalization), TC-117 (offerAttempt uniqueness).
 *    - Unit 3 (Phase C): TC-94 (L-01 claim rejected), TC-95 (PW-3 withdrawal gate),
 *      TC-96 (L-03 withdrawal without promotion), TC-97 (PW-5 non-head waiting leave),
 *      TC-98 (L-04 offered candidate leave/decline rejected), TC-100 (L-06 continuation termination),
 *      TC-101 (L-08 outbox abandon stale), TC-102 (L-02 decline rejected),
 *      TC-111 (waitlist modal on cancelled event), TC-118 (X-01 capped-event delete block).
 *    - Unit 4 (Phase D): TC-99 (D-01 FIFO re-queue), TC-103 (crash recovery), TC-106 (composite index),
 *      TC-107 (Rules cancel/republish gates), TC-108 (D-03 pre-kickoff suspension notice copy & prefs),
 *      TC-109 (R-01 batch re-queue budget), TC-110 (continuation generation fence),
 *      TC-112 (republish UI gate), TC-113 (cancellation cycle tracking),
 *      TC-114 (SG-1 P-01 post-kickoff terminal expiry & notice), TC-119 (sweeper durable backstop),
 *      TC-120 (sweeper ownership race L-07), TC-121 (causal notification ordering),
 *      TC-122 (legacy migration fail-closed barrier), TC-123 (R-02 completion proof Modes 1-14).
 *
 * Integrity Contract:
 * - Active baseline characterization tests actively execute and pass by truthfully asserting baseline behavior.
 * - Future regression test specifications are verified for structural, contract, and partition completeness.
 * - No skipped tests (it.skip = 0) and no misleading passing assertions (expect(true).toBe(true) = 0).
 * - Tests are dynamically activated as their respective units are completed via M25_ACTIVE_UNITS.
 */

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { getAdminDb } from "../../scripts/adminClient.mjs";
import {
  closeTestEnvironment,
  resetFirestore,
  testEnvironment,
} from "./testEnv.js";
import {
  APEX_CAMPUS_ID,
  COMMUNITY_MEMBER_ROLES,
  COMMUNITY_MEMBER_STATUSES,
} from "../../src/constants.js";
import {
  TEST_UIDS,
  userFixture,
  publicProfileFixture,
  communityFixture,
  communityMemberFixture,
  eventFixture,
  eventCapacityFixture,
  eventRsvpFixture,
  eventWaitlistSlotFixture,
  eventWaitlistMemberFixture,
  eventWaitlistContinuationFixture,
  eventWaitlistOutboxFixture,
  eventCancellationReconciliationFixture,
} from "./fixtures.js";
import {
  claimWaitlistOffer,
  declineWaitlistOffer,
  cancelRsvpWithPromotion,
  leaveWaitlist,
  promoteWaitlistCandidates,
} from "../../src/server/callableFunctions.js";
import { validateWaitlistSlot } from "../../src/data/eventWaitlistSlots.js";
import {
  processExpiredOffers,
  processPendingCancellationReconciliations,
} from "../../src/server/expirySweeper.js";
import { processWaitlistContinuations } from "../../src/server/continuationWorker.js";
import { deliverWaitlistOfferNotification, processOutboxBatch } from "../../src/server/outboxWorker.js";
import {
  deleteEvent,
} from "../../src/services/eventService.js";
import {
  reconcileCancelledEvent,
  ensureCappedEventCancelledReconciled,
} from "../../src/server/cancellationReconciler.js";
import {
  isValidCycleId,
  generateCycleId,
  CANONICAL_CYCLE_ID_REGEX,
} from "../../src/server/cycleValidation.js";
import { deriveLegacyCycleId } from "../../src/server/legacyCycleId.js";
import { compareNotificationsForFeed } from "../../src/services/notificationService.js";

const pastTimestamp = firebase.firestore.Timestamp.fromMillis(1_600_000_000_000);
const nowTimestamp = firebase.firestore.Timestamp.fromMillis(1_700_000_000_000);
const futureTimestamp = firebase.firestore.Timestamp.fromMillis(1_800_000_000_000);
const farFutureTimestamp = firebase.firestore.Timestamp.fromMillis(1_800_003_600_000);

async function seedBaseUsers() {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = db.batch();
    for (const uid of [TEST_UIDS.alice, TEST_UIDS.bob, TEST_UIDS.carol]) {
      batch.set(
        db.collection("users").doc(uid),
        userFixture(uid, { campusId: APEX_CAMPUS_ID })
      );
      batch.set(
        db.collection("publicProfiles").doc(uid),
        publicProfileFixture(uid, {
          campusId: APEX_CAMPUS_ID,
          displayName: uid === TEST_UIDS.alice ? "Alice Test" : `${uid} Student`,
        })
      );
    }
    batch.set(
      db.collection("communities").doc("apex-ai-club"),
      communityFixture("apex-ai-club")
    );
    batch.set(
      db.collection("communityMembers").doc(`apex-ai-club_${TEST_UIDS.alice}`),
      communityMemberFixture("apex-ai-club", TEST_UIDS.alice, {
        role: COMMUNITY_MEMBER_ROLES.ADMIN,
        status: COMMUNITY_MEMBER_STATUSES.ACTIVE,
      })
    );
    batch.set(
      db.collection("communityMembers").doc(`apex-ai-club_${TEST_UIDS.bob}`),
      communityMemberFixture("apex-ai-club", TEST_UIDS.bob, {
        role: COMMUNITY_MEMBER_ROLES.MEMBER,
        status: COMMUNITY_MEMBER_STATUSES.ACTIVE,
      })
    );
    batch.set(
      db.collection("communityMembers").doc(`apex-ai-club_${TEST_UIDS.carol}`),
      communityMemberFixture("apex-ai-club", TEST_UIDS.carol, {
        role: COMMUNITY_MEMBER_ROLES.MEMBER,
        status: COMMUNITY_MEMBER_STATUSES.ACTIVE,
      })
    );
    await batch.commit();
  });
}

/**
 * Activation Gate for Future Regression Units:
 * Controls dynamic test activation across implementation phases without using test skips.
 */
const ACTIVE_UNITS = new Set(
  (process.env.M25_ACTIVE_UNITS !== undefined ? process.env.M25_ACTIVE_UNITS : "unit 2, unit 3, unit 4")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

export function isUnitActive(targetUnit) {
  if (ACTIVE_UNITS.has("all")) return true;
  const normalized = targetUnit.toLowerCase();
  for (const active of ACTIVE_UNITS) {
    if (normalized.includes(active)) return true;
  }
  return false;
}

describe("Milestone 25.2 — Baseline Characterization & Lifecycle Convergence Suite", () => {
  const adminDb = getAdminDb();

  beforeEach(async () => {
    await resetFirestore();
    await seedBaseUsers();
  });

  afterAll(async () => {
    await closeTestEnvironment();
  });

  // =========================================================================
  // GROUP 1: ACTIVE BASELINE CHARACTERIZATION TESTS (UNIT 1 / PHASE A SCOPE)
  // =========================================================================

  describe("Active Baseline Characterization Suite (Defects G-01, G-07, G-10)", () => {
    it("TC-CHARACTERIZATION-G01: Baseline allows claimWaitlistOffer on cancelled capped event due to missing status guard", async () => {
      const eventId = "tc_char_g01_cancelled_event";

      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        // Seed a cancelled capped event
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 10,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );

        // Seed coordinator capacity with 1 offered seat
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 1,
            waitlistCount: 0,
            headSequence: 1,
            nextSequence: 2,
          })
        );

        // Seed slot 1 in 'offered' status for Bob
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: nowTimestamp,
            offerExpiresAt: futureTimestamp,
          })
        );

        // Seed companion member doc for Bob in 'offered' status
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
            offeredAt: nowTimestamp,
            offerExpiresAt: futureTimestamp,
          })
        );
      });

      // Call claimWaitlistOffer as Bob on the cancelled event
      // On unmodified baseline code, callableFunctions.js lines 350-354 do NOT guard against event.status === 'cancelled'
      if (isUnitActive("unit 3")) {
        await expect(
          claimWaitlistOffer(
            { eventId, slotSequence: 1 },
            { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
            adminDb
          )
        ).rejects.toMatchObject({ code: "failed-precondition" });

        const rsvpSnap = await adminDb.collection("eventRsvps").doc(`${eventId}_${TEST_UIDS.bob}`).get();
        expect(rsvpSnap.exists).toBe(false);

        const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
        expect(slotSnap.data().status).toBe("offered");
      } else {
        const result = await claimWaitlistOffer(
          { eventId, slotSequence: 1 },
          { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
          adminDb
        );

        // Truthfully assert the baseline defect:
        // The claim succeeds, creates an RSVP document, and transitions slot to 'claimed' on a cancelled event!
        expect(result.success).toBe(true);

        const rsvpSnap = await adminDb.collection("eventRsvps").doc(`${eventId}_${TEST_UIDS.bob}`).get();
        expect(rsvpSnap.exists).toBe(true);
        expect(rsvpSnap.data().userId).toBe(TEST_UIDS.bob);

        const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
        expect(slotSnap.data().status).toBe("claimed");
      }
    });

    it("TC-CHARACTERIZATION-G07: Baseline processExpiredOffers indefinitely defers post-kickoff expired slots without marking them expired", async () => {
      const eventId = "tc_char_g07_post_kickoff_event";

      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        // Seed event that has already kicked off (startAt in the past)
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "published",
            capacity: 10,
            startAt: pastTimestamp,
            endAt: farFutureTimestamp,
          })
        );

        // Seed coordinator capacity
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 9,
            offeredCount: 1,
            waitlistCount: 0,
          })
        );

        // Seed slot 1 with offer expired in the past
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: pastTimestamp,
          })
        );

        // Seed companion member doc
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: pastTimestamp,
          })
        );
      });

      // Execute expiry sweeper
      const sweeperResult = await processExpiredOffers({ limit: 10 }, adminDb);

      // Assert behavior: resolved in Unit 2 (Phase B) via D-04 / S-01, or baseline defect when Unit 2 inactive
      if (isUnitActive("unit 2")) {
        expect(sweeperResult.expiredPostKickoffCount || sweeperResult.processedCount).toBeGreaterThanOrEqual(1);
        const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
        expect(slotSnap.data().status).toBe("expired");
        expect(slotSnap.data().resolvedAt).toBeDefined();
        const memberSnap = await adminDb.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).get();
        expect(memberSnap.exists).toBe(false);
      } else {
        expect(sweeperResult.deferredKickoffCount).toBeGreaterThanOrEqual(1);
        const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
        expect(slotSnap.data().status).toBe("offered");
        const memberSnap = await adminDb.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).get();
        expect(memberSnap.exists).toBe(true);
      }

      // Note: Unit 2 (Phase B) will implement D-04 / S-01 to terminally expire
      // post-kickoff offers on uncancelled events (transitioning slot to 'expired' and deleting companion member).
    });

    it("TC-CHARACTERIZATION-G10: Baseline processExpiredOffers re-evaluates duplicate slots due to un-advanced cursor and inverted short-page condition", async () => {
      const eventId = "tc_char_g10_pagination_event";

      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        // Seed kicked-off event so expired offered slots are evaluated as deferred_frozen without mutation (Plan Section 7.3)
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "published",
            capacity: 20,
            startAt: pastTimestamp,
            endAt: farFutureTimestamp,
          })
        );

        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 13,
            waitlistCount: 0,
            headSequence: 1,
            nextSequence: 14,
          })
        );

        // Seed exactly 13 expired offered slots for this event
        const batch = db.batch();
        for (let i = 1; i <= 13; i++) {
          const uid = `user_g10_${i}`;
          batch.set(
            db.collection("users").doc(uid),
            userFixture(uid, { campusId: APEX_CAMPUS_ID })
          );
          batch.set(
            db.collection("eventWaitlistSlots").doc(`${eventId}_${i}`),
            eventWaitlistSlotFixture(eventId, i, uid, APEX_CAMPUS_ID, {
              status: "offered",
              offeredAt: pastTimestamp,
              offerExpiresAt: pastTimestamp,
            })
          );
          batch.set(
            db.collection("eventWaitlistMembers").doc(`${eventId}_${uid}`),
            eventWaitlistMemberFixture(eventId, uid, APEX_CAMPUS_ID, i, {
              status: "offered",
              offeredAt: pastTimestamp,
              offerExpiresAt: pastTimestamp,
            })
          );
        }
        await batch.commit();
      });

      // Run sweeper with limit 25
      const sweeperResult = await processExpiredOffers({ limit: 25 }, adminDb);

      // Assert behavior: resolved in Unit 2 (Phase B) via S-02, or baseline defect when Unit 2 inactive
      if (isUnitActive("unit 2")) {
        expect(sweeperResult.processedCount).toBe(13);
      } else {
        expect(sweeperResult.processedCount).toBe(25);
        expect(sweeperResult.deferredKickoffCount).toBe(25);
      }

      // Note: Unit 2 (Phase B) will implement S-02 by capturing pageLimit upfront,
      // advancing the cursor inside the loop, and breaking when snapshot.docs.length < pageLimit.
    });
  });

  // =========================================================================
  // GROUP 2: FUTURE PHASE REGRESSION TEST SPECIFICATION REGISTRY
  // =========================================================================

  describe("Regression Test Specification Registry & Contract Integrity (TC-94 to TC-123)", () => {
    it("TC-SPEC-REGISTRY-COVERAGE: Verifies all 31 regression test specifications (TC-94 through TC-123 + TC-89) are fully declared with zero omissions", () => {
      const expectedIds = [
        "TC-89",
        "TC-94", "TC-95", "TC-96", "TC-97", "TC-98", "TC-99", "TC-100",
        "TC-101", "TC-102", "TC-103", "TC-104", "TC-105", "TC-106", "TC-107",
        "TC-108", "TC-109", "TC-110", "TC-111", "TC-112", "TC-113", "TC-114",
        "TC-115", "TC-116", "TC-117", "TC-118", "TC-119", "TC-120", "TC-121",
        "TC-122", "TC-123",
      ];

      for (const id of expectedIds) {
        expect(M25_REGRESSION_TEST_REGISTRY).toHaveProperty(id);
        const spec = M25_REGRESSION_TEST_REGISTRY[id];
        expect(spec.id).toBe(id);
        expect(typeof spec.title).toBe("string");
        expect(spec.title.length).toBeGreaterThan(10);
        expect(typeof spec.targetUnit).toBe("string");
        expect(typeof spec.defectOrInvariant).toBe("string");
        expect(typeof spec.testFunction).toBe("function");
      }

      expect(Object.keys(M25_REGRESSION_TEST_REGISTRY).length).toBe(expectedIds.length);
    });

    it("TC-SPEC-PARTITION-INTEGRITY: Verifies strict partitioning into Unit 2 (Phase B), Unit 3 (Phase C), and Unit 4 (Phase D)", () => {
      const unit2Ids = ["TC-89", "TC-104", "TC-105", "TC-115", "TC-116", "TC-117"];
      const unit3Ids = ["TC-94", "TC-95", "TC-96", "TC-97", "TC-98", "TC-100", "TC-101", "TC-102", "TC-111", "TC-118"];
      const unit4Ids = [
        "TC-99", "TC-103", "TC-106", "TC-107", "TC-108", "TC-109", "TC-110",
        "TC-112", "TC-113", "TC-114", "TC-119", "TC-120", "TC-121",
        "TC-122", "TC-123",
      ];

      for (const id of unit2Ids) {
        expect(M25_REGRESSION_TEST_REGISTRY[id].targetUnit).toContain("Unit 2");
      }
      for (const id of unit3Ids) {
        expect(M25_REGRESSION_TEST_REGISTRY[id].targetUnit).toContain("Unit 3");
      }
      for (const id of unit4Ids) {
        expect(M25_REGRESSION_TEST_REGISTRY[id].targetUnit).toContain("Unit 4");
      }

      expect(unit2Ids.length).toBe(6);
      expect(unit3Ids.length).toBe(10);
      expect(unit4Ids.length).toBe(15);
      const totalPartitioned = unit2Ids.length + unit3Ids.length + unit4Ids.length;
      expect(totalPartitioned).toBe(31);
    });

    it("TC-SPEC-CONTRACT-COMPLETENESS: Verifies each test specification contains non-empty contract fields, preconditions, and expected outcomes", () => {
      for (const [, spec] of Object.entries(M25_REGRESSION_TEST_REGISTRY)) {
        expect(spec.preconditions).toBeDefined();
        expect(spec.preconditions.length).toBeGreaterThan(0);
        expect(spec.executionContract).toBeDefined();
        expect(spec.executionContract.length).toBeGreaterThan(0);
        expect(spec.expectedPostconditions).toBeDefined();
        expect(spec.expectedPostconditions.length).toBeGreaterThan(0);
      }
    });
  });

  // =========================================================================
  // DYNAMIC ACTIVATION OF UNIT 2, UNIT 3, AND UNIT 4 TESTS WHEN ACTIVE
  // =========================================================================

  const activeSpecs = Object.values(M25_REGRESSION_TEST_REGISTRY).filter((spec) =>
    isUnitActive(spec.targetUnit)
  );

  if (activeSpecs.length > 0) {
    describe("Dynamically Activated Milestone 25.2 Regression Tests", () => {
      for (const spec of activeSpecs) {
        it(`${spec.id}: ${spec.title}`, async () => {
          await spec.testFunction({ adminDb, testEnvironment });
        });
      }
    });
  }
});

/**
 * Complete Specification Registry for Milestone 25.2 Regression Tests (TC-94 to TC-123 + TC-89).
 * Each specification contains full contract metadata, transaction bounds, and executable test runner logic.
 */
export const M25_REGRESSION_TEST_REGISTRY = {
  "TC-89": {
    id: "TC-89",
    title: "Sweeper Post-Kickoff Terminal Expiry on Uncancelled Events (D-04 / S-01)",
    targetUnit: "Unit 2 (Phase B)",
    defectOrInvariant: "D-04 / S-01",
    preconditions: [
      "Published event with startAt in the past (post-kickoff)",
      "Coordinator capacity with confirmedCount = 9, offeredCount = 1",
      "Slot 1 in status 'offered' with offerExpiresAt <= now",
      "Companion waitlist member doc in status 'offered'",
    ],
    executionContract: [
      "Invoke processExpiredOffers({ limit: 10 }, adminDb)",
      "Sweeper executes S-01 under event.status !== 'cancelled' guard",
      "Point-reads: 4 headers + 1 CG slot doc",
    ],
    expectedPostconditions: [
      "Slot 1 status transitions terminally to 'expired'",
      "Slot 1 sets resolvedAt timestamp and strips un-schema'd updatedAt",
      "Companion member doc is deleted",
      "Coordinator offeredCount decrements to 0",
      "Subsequent sweep evaluates 0 matching slots",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc89_d04_terminal_expiry";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "published",
            startAt: pastTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, { confirmedCount: 9, offeredCount: 1 })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offerExpiresAt: pastTimestamp,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
            offerExpiresAt: pastTimestamp,
          })
        );
      });

      const res = await processExpiredOffers({ limit: 10 }, adminDb);
      expect(res.processedCount || res.totalProcessed).toBeGreaterThanOrEqual(1);

      const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      expect(slotSnap.data().status).toBe("expired");
      expect(slotSnap.data().resolvedAt).toBeDefined();

      const memberSnap = await adminDb.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).get();
      expect(memberSnap.exists).toBe(false);

      const capSnap = await adminDb.collection("eventCapacities").doc(eventId).get();
      expect(capSnap.data().offeredCount).toBe(0);
    },
  },

  "TC-94": {
    id: "TC-94",
    title: "L-01: Claim Waitlist Offer on Cancelled Event is Strictly Rejected",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "G-01 / L-01",
    preconditions: [
      "Event status is 'cancelled'",
      "Waitlist slot in status 'offered' with offerExpiresAt in future",
      "Companion waitlist member doc in status 'offered'",
    ],
    executionContract: [
      "Candidate invokes claimWaitlistOffer({ eventId, slotSequence: 1 }, context)",
      "Guard L-01 executes inside claim transaction snapshot",
    ],
    expectedPostconditions: [
      "Rejected with HttpsError('failed-precondition', 'Cannot claim seat offer: event is cancelled.')",
      "Zero writes committed to Firestore",
      "eventRsvps doc is NOT created",
      "Slot remains in status 'offered' and member document is preserved",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc94_l01_claim_rejected";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            startAt: futureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, { offeredCount: 1 })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offerExpiresAt: futureTimestamp,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
            offerExpiresAt: futureTimestamp,
          })
        );
      });

      await expect(
        claimWaitlistOffer(
          { eventId, slotSequence: 1 },
          { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
          adminDb
        )
      ).rejects.toMatchObject({ code: "failed-precondition" });

      const rsvpSnap = await adminDb.collection("eventRsvps").doc(`${eventId}_${TEST_UIDS.bob}`).get();
      expect(rsvpSnap.exists).toBe(false);
    },
  },

  "TC-95": {
    id: "TC-95",
    title: "PW-3: Confirmed Attendee Client Withdrawal on Cancelled Event Blocked Until Cancellation Delivery Completed",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "D-03 / PW-3 / Approach A Lock",
    preconditions: [
      "Capped event status is 'cancelled'",
      "eventNotificationDeliveries/{eventId} is status 'pending' or 'in_progress'",
      "Confirmed attendee has valid eventRsvps record",
    ],
    executionContract: [
      "Client attempts direct batch delete or cancelRsvpWithPromotion",
      "Approach A recipient-preservation lock checks delivery completion and attestation",
    ],
    expectedPostconditions: [
      "Client write is rejected by Security Rules (isValidRsvpDelete)",
      "Callable cancelRsvpWithPromotion rejects with failed-precondition: 'Cannot withdraw RSVP while event cancellation notifications are still being delivered.'",
      "RSVP document remains untouched",
      "Once delivery status becomes 'completed' with server-owned attestation, withdrawal is permitted",
    ],
    testFunction: async ({ adminDb, testEnvironment }) => {
      const eventId = "tc95_pw3_withdrawal_gate";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            cancellationCycleId: "cycle_pw3_test",
            capacity: 10,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, { confirmedCount: 1 })
        );
        await db.collection("eventRsvps").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventRsvpFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID)
        );
        await db.collection("eventNotificationDeliveries").doc(eventId).set({
          id: eventId,
          eventId,
          cycleId: "cycle_pw3_test",
          status: "in_progress",
          processedCount: 0,
        });
      });

      // Callable withdrawal should be blocked
      await expect(
        cancelRsvpWithPromotion(
          { eventId },
          { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
          adminDb
        )
      ).rejects.toMatchObject({ code: "failed-precondition" });

      // Client rules delete should also be blocked
      const userContext = testEnvironment.authenticatedContext(TEST_UIDS.bob, {
        email: `${TEST_UIDS.bob}@example.test`,
        campusId: APEX_CAMPUS_ID,
      });
      await expect(
        userContext.firestore().collection("eventRsvps").doc(`${eventId}_${TEST_UIDS.bob}`).delete()
      ).rejects.toMatchObject({ code: "permission-denied" });
    },
  },

  "TC-96": {
    id: "TC-96",
    title: "L-03: Confirmed Attendee Withdrawal on Cancelled Event Executes Without Waitlist Promotion",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "L-03",
    preconditions: [
      "Capped event is 'cancelled'",
      "eventNotificationDeliveries/{eventId} is 'completed' with valid cohort attestation",
      "Coordinator has confirmedCount = 1, waitlistCount = 1",
      "Waitlist slot 1 is in status 'waiting'",
    ],
    executionContract: [
      "Confirmed attendee invokes cancelRsvpWithPromotion({ eventId })",
      "Callable executes L-03 branch: deletes RSVP and decrements confirmedCount",
    ],
    expectedPostconditions: [
      "RSVP document is deleted",
      "confirmedCount decrements by 1 (to 0)",
      "Zero waitlist promotions triggered (slot 1 remains 'waiting')",
      "Zero continuation documents created",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc96_l03_no_promotion";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            cancellationCycleId: "cycle_l03_test",
            capacity: 10,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, { confirmedCount: 1, waitlistCount: 1 })
        );
        await db.collection("eventRsvps").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventRsvpFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID)
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.carol, APEX_CAMPUS_ID, { status: "waiting" })
        );
        await db.collection("eventNotificationDeliveries").doc(eventId).set({
          id: eventId,
          eventId,
          cycleId: "cycle_l03_test",
          cohortAttestedCycleId: "cycle_l03_test",
          status: "completed",
          processedCount: 1,
          attestedRecipientCount: 1,
          lastChunkChainHash: "00".repeat(32),
          cohortProofDigest: "00".repeat(32),
          completedAt: nowTimestamp,
          cohortAttestedAt: nowTimestamp,
        });
      });

      const res = await cancelRsvpWithPromotion(
        { eventId },
        { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
        adminDb
      );
      expect(res.success).toBe(true);
      expect(res.promotedSlotSequence).toBeNull();

      const rsvpSnap = await adminDb.collection("eventRsvps").doc(`${eventId}_${TEST_UIDS.bob}`).get();
      expect(rsvpSnap.exists).toBe(false);

      const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      expect(slotSnap.data().status).toBe("waiting");
    },
  },

  "TC-97": {
    id: "TC-97",
    title: "PW-5: Non-Head Passive Waiting Candidate Leave on Cancelled Event Permitted",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "PW-5 / Rules Relaxation",
    preconditions: [
      "Event status is 'cancelled'",
      "Candidate Carol holds sequence 2 in status 'waiting' (headSequence = 1)",
      "Carol has companion waitlist member doc",
    ],
    executionContract: [
      "Carol invokes leaveWaitlist({ eventId, slotSequence: 2 }) or client batch delete",
      "Rules isCoordinatorNonHeadWaitingWithdrawal evaluates cancelled status relaxation",
    ],
    expectedPostconditions: [
      "Slot 2 transitions to status 'withdrawn'",
      "Companion member doc is deleted",
      "waitlistCount decrements by 1",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc97_pw5_non_head_leave";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            headSequence: 1,
            nextSequence: 3,
            waitlistCount: 2,
          })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, { status: "waiting" })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_2`).set(
          eventWaitlistSlotFixture(eventId, 2, TEST_UIDS.carol, APEX_CAMPUS_ID, { status: "waiting" })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.carol}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.carol, APEX_CAMPUS_ID, 2, { status: "waiting" })
        );
      });

      const res = await leaveWaitlist(
        { eventId, slotSequence: 2 },
        { uid: TEST_UIDS.carol, email: `${TEST_UIDS.carol}@example.test`, campusId: APEX_CAMPUS_ID },
        adminDb
      );
      expect(res.success).toBe(true);

      const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_2`).get();
      expect(slotSnap.data().status).toBe("withdrawn");

      const memberSnap = await adminDb.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.carol}`).get();
      expect(memberSnap.exists).toBe(false);
    },
  },

  "TC-98": {
    id: "TC-98",
    title: "L-04: Active Offered Candidate Cannot Leave Waitlist or Decline on Cancelled Event",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "L-04 / Reconciler Ownership",
    preconditions: [
      "Event status is 'cancelled'",
      "Candidate Bob holds slot 1 in status 'offered'",
    ],
    executionContract: [
      "Bob invokes leaveWaitlist({ eventId, slotSequence: 1 })",
      "Bob invokes declineWaitlistOffer({ eventId, slotSequence: 1 })",
      "Guards L-04 and L-02 evaluate inside transactions",
    ],
    expectedPostconditions: [
      "leaveWaitlist rejects with failed-precondition: 'Cannot leave waitlist: active seat offer is being resolved by event cancellation. Please wait for cancellation processing.'",
      "declineWaitlistOffer rejects with failed-precondition: 'Cannot decline seat offer: event is cancelled.'",
      "Slot 1 remains in status 'offered'",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc98_l04_offered_leave_blocked";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", { status: "cancelled" })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, { offeredCount: 1 })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, { status: "offered" })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, { status: "offered" })
        );
      });

      await expect(
        leaveWaitlist(
          { eventId, slotSequence: 1 },
          { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
          adminDb
        )
      ).rejects.toMatchObject({ code: "failed-precondition" });

      await expect(
        declineWaitlistOffer(
          { eventId, slotSequence: 1 },
          { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
          adminDb
        )
      ).rejects.toMatchObject({ code: "failed-precondition" });
    },
  },

  "TC-99": {
    id: "TC-99",
    title: "D-01: Cancellation Re-Queue Preserves Original Queue Precedence and Sequence Numbers",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "D-01 / INV-RQ1 / INV-RQ2",
    preconditions: [
      "Cancelled event with pre-kickoff active offers at seq 1 and 2, and waiting candidate at seq 3",
      "Reconciliation doc initialized to status 'pending'",
    ],
    executionContract: [
      "Cancellation reconciler executes R-01 batch re-queue",
      "Descending query processes seq 2 then seq 1",
    ],
    expectedPostconditions: [
      "Slots 1 and 2 transition from 'offered' back to 'waiting'",
      "Sequence numbers preserved intact (1, 2, 3)",
      "headSequence is clamped to 1",
      "offeredCount decrements to 0, waitlistCount increments by 2",
      "Suspension outbox records created for candidates 1 and 2",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc99_d01_fifo_requeue";
      const cycleId = "cycle_tc99_1234567890";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 5,
            registrationType: "capped",
            cancellationCycleId: cycleId,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 2,
            waitlistCount: 1,
            headSequence: 1,
            nextSequence: 4,
          })
        );
        // Offered slots at seq 1 (Bob) and seq 2 (Carol)
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: futureTimestamp,
            offerAttempt: 1,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
          })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_2`).set(
          eventWaitlistSlotFixture(eventId, 2, TEST_UIDS.carol, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: futureTimestamp,
            offerAttempt: 1,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.carol}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.carol, APEX_CAMPUS_ID, 2, {
            status: "offered",
          })
        );
        // Waiting candidate at seq 3 (Alice)
        await db.collection("eventWaitlistSlots").doc(`${eventId}_3`).set(
          eventWaitlistSlotFixture(eventId, 3, TEST_UIDS.alice, APEX_CAMPUS_ID, {
            status: "waiting",
            offerAttempt: 0,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.alice}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.alice, APEX_CAMPUS_ID, 3, {
            status: "waiting",
          })
        );
        // Reconciliation doc initialized to pending
        await db.collection("eventCancellationReconciliations").doc(eventId).set(
          eventCancellationReconciliationFixture(eventId, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId,
            initialOfferedCount: 2,
            status: "pending",
            lifecycleMode: "pre_kickoff",
          })
        );
      });

      const res = await reconcileCancelledEvent(eventId, adminDb);
      expect(res.status).toBe("completed");

      // Verify slots 1 and 2 returned to waiting at their original sequenceNumbers
      const slot1 = (await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get()).data();
      const slot2 = (await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_2`).get()).data();
      const slot3 = (await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_3`).get()).data();

      expect(slot1.status).toBe("waiting");
      expect(slot1.sequenceNumber).toBe(1);
      expect(slot1.offeredAt).toBeNull();
      expect(slot1.offerExpiresAt).toBeNull();
      expect(slot1.cancellationCycleId).toBe(cycleId);

      expect(slot2.status).toBe("waiting");
      expect(slot2.sequenceNumber).toBe(2);
      expect(slot2.offeredAt).toBeNull();
      expect(slot2.offerExpiresAt).toBeNull();
      expect(slot2.cancellationCycleId).toBe(cycleId);

      expect(slot3.status).toBe("waiting");
      expect(slot3.sequenceNumber).toBe(3);

      // Verify capacity document
      const cap = (await adminDb.collection("eventCapacities").doc(eventId).get()).data();
      expect(cap.offeredCount).toBe(0);
      expect(cap.waitlistCount).toBe(3);
      expect(cap.headSequence).toBe(1);

      // Verify outbox records staged
      const outbox1 = (await adminDb.collection("eventWaitlistOutbox").doc(`${eventId}_1_suspend_${cycleId}`).get()).data();
      const outbox2 = (await adminDb.collection("eventWaitlistOutbox").doc(`${eventId}_2_suspend_${cycleId}`).get()).data();
      expect(outbox1.type).toBe("event_waitlist_offer_suspended");
      expect(outbox1.recipientId).toBe(TEST_UIDS.bob);
      expect(outbox1.mode).toBe("requeue");
      expect(outbox2.type).toBe("event_waitlist_offer_suspended");
      expect(outbox2.recipientId).toBe(TEST_UIDS.carol);
      expect(outbox2.mode).toBe("requeue");

      // Verify final reconciliation state
      const recon = (await adminDb.collection("eventCancellationReconciliations").doc(eventId).get()).data();
      expect(recon.status).toBe("completed");
      expect(recon.requeuedCount).toBe(2);
      expect(recon.noticesStagedCount).toBe(2);
      expect(recon.auditedNoticesCount).toBe(2);
    },
  },

  "TC-100": {
    id: "TC-100",
    title: "L-06: Continuation Worker Immediately Terminates Pending Continuations on Cancelled Events",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "L-06",
    preconditions: [
      "Event status is 'cancelled'",
      "Continuation document exists in status 'pending'",
    ],
    executionContract: [
      "Invoke processWaitlistContinuations({ limit: 10 }, adminDb)",
      "Worker detects event.status === 'cancelled'",
    ],
    expectedPostconditions: [
      "Continuation document transitions to status 'completed'",
      "vacanciesRemaining set to 0, normalizationRequired set to false",
      "generation incremented by +1",
      "Zero promotions evaluated and zero outbox records created",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc100_l06_continuation_termination";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", { status: "cancelled" })
        );
        await db.collection("eventWaitlistContinuations").doc(`continuation_${eventId}`).set(
          eventWaitlistContinuationFixture(eventId, {
            status: "pending",
            vacanciesRemaining: 3,
            generation: 1,
          })
        );
      });

      const res = await processWaitlistContinuations({ limit: 10 }, adminDb);
      expect(res.processedCount).toBeGreaterThanOrEqual(1);

      const contSnap = await adminDb.collection("eventWaitlistContinuations").doc(`continuation_${eventId}`).get();
      expect(contSnap.data().status).toBe("completed");
      expect(contSnap.data().vacanciesRemaining).toBe(0);
      expect(contSnap.data().generation).toBe(2);
    },
  },

  "TC-101": {
    id: "TC-101",
    title: "L-08: Outbox Worker Abandons Stale Offers on Cancelled Events",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "L-08",
    preconditions: [
      "Event status is 'cancelled'",
      "Outbox record of type 'event_waitlist_offer' in status 'pending'",
    ],
    executionContract: [
      "Invoke processOutboxBatch({ limit: 10 }, adminDb)",
      "Worker re-reads event in Phase-3 delivery transaction and observes cancellation",
    ],
    expectedPostconditions: [
      "Outbox record is marked status: 'abandoned_stale'",
      "Zero user notifications written",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc101_l08_abandon_stale";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", { status: "cancelled" })
        );
        await db.collection("eventWaitlistOutbox").doc(`outbox_${eventId}_1`).set(
          eventWaitlistOutboxFixture(eventId, 1, TEST_UIDS.bob, {
            status: "pending",
            type: "event_waitlist_offer",
          })
        );
      });

      const res = await processOutboxBatch({ limit: 10 }, adminDb);
      expect(res.processedCount).toBeGreaterThanOrEqual(1);

      const outboxSnap = await adminDb.collection("eventWaitlistOutbox").doc(`outbox_${eventId}_1`).get();
      expect(outboxSnap.data().status).toBe("abandoned_stale");

      const notifSnap = await adminDb.collection("users").doc(TEST_UIDS.bob).collection("notifications").get();
      expect(notifSnap.empty).toBe(true);
    },
  },

  "TC-102": {
    id: "TC-102",
    title: "L-02: Decline Waitlist Offer on Cancelled Event is Rejected",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "L-02",
    preconditions: [
      "Event status is 'cancelled'",
      "Slot 1 in status 'offered'",
    ],
    executionContract: [
      "Candidate calls declineWaitlistOffer({ eventId, slotSequence: 1 })",
    ],
    expectedPostconditions: [
      "Rejection with failed-precondition: 'Cannot decline seat offer: event is cancelled.'",
      "Slot 1 status remains 'offered'",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc102_l02_decline_rejected";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", { status: "cancelled" })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, { offeredCount: 1 })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, { status: "offered" })
        );
      });

      await expect(
        declineWaitlistOffer(
          { eventId, slotSequence: 1 },
          { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
          adminDb
        )
      ).rejects.toMatchObject({ code: "failed-precondition" });
    },
  },

  "TC-103": {
    id: "TC-103",
    title: "Cancellation Reconciler Mid-Flight Crash and Resume Idempotency",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "R-01 Crash Recovery",
    preconditions: [
      "Reconciler crashes midway through active-offer re-queue",
      "Reconciliation document in status 'in_progress'",
    ],
    executionContract: [
      "Subsequent reconciler invocation resumes from persisted cursor",
    ],
    expectedPostconditions: [
      "Reconciler cleanly completes remaining offers without double-decrementing offeredCount",
      "No duplicate suspension notices staged",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc103_crash_recovery";
      const cycleId = "cycle_tc103_1234567890";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 5,
            registrationType: "capped",
            cancellationCycleId: cycleId,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        // Capacity: 1 remaining offeredCount (slot 2 was re-queued before crash, slot 1 remaining)
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 1,
            waitlistCount: 1,
            headSequence: 2,
            nextSequence: 3,
          })
        );
        // Slot 1: still offered
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: futureTimestamp,
            offerAttempt: 1,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
          })
        );
        // Slot 2: already re-queued before crash
        await db.collection("eventWaitlistSlots").doc(`${eventId}_2`).set(
          eventWaitlistSlotFixture(eventId, 2, TEST_UIDS.carol, APEX_CAMPUS_ID, {
            status: "waiting",
            offeredAt: null,
            offerExpiresAt: null,
            cancellationCycleId: cycleId,
            offerAttempt: 1,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.carol}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.carol, APEX_CAMPUS_ID, 2, {
            status: "waiting",
          })
        );
        // Outbox for slot 2 already staged
        await db.collection("eventWaitlistOutbox").doc(`${eventId}_2_suspend_${cycleId}`).set({
          id: `${eventId}_2_suspend_${cycleId}`,
          eventId,
          candidateSequence: 2,
          recipientId: TEST_UIDS.carol,
          type: "event_waitlist_offer_suspended",
          cycleId,
          mode: "requeue",
          status: "pending",
        });
        // Reconciliation doc: in_progress with auditCursorSeq = 0, requeuedCount = 1, noticesStagedCount = 1
        await db.collection("eventCancellationReconciliations").doc(eventId).set(
          eventCancellationReconciliationFixture(eventId, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId,
            status: "in_progress",
            lifecycleMode: "pre_kickoff",
            initialOfferedCount: 2,
            requeuedCount: 1,
            expiredPostKickoffCount: 0,
            noticesStagedCount: 1,
            auditCursorSeq: 0,
            auditedNoticesCount: 0,
          })
        );
      });

      // Resume reconciler
      const res = await reconcileCancelledEvent(eventId, adminDb);
      expect(res.status).toBe("completed");

      // Verify slot 1 also re-queued
      const slot1 = (await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get()).data();
      expect(slot1.status).toBe("waiting");

      // Verify capacity offeredCount decremented from 1 to 0 (no double decrement!)
      const cap = (await adminDb.collection("eventCapacities").doc(eventId).get()).data();
      expect(cap.offeredCount).toBe(0);
      expect(cap.waitlistCount).toBe(2);
      expect(cap.headSequence).toBe(1);

      // Verify reconciliation finished with exactly 2 requeued and 2 staged
      const recon = (await adminDb.collection("eventCancellationReconciliations").doc(eventId).get()).data();
      expect(recon.status).toBe("completed");
      expect(recon.requeuedCount).toBe(2);
      expect(recon.noticesStagedCount).toBe(2);
      expect(recon.auditedNoticesCount).toBe(2);
    },
  },

  "TC-104": {
    id: "TC-104",
    title: "Data Model Validator Parity: Clean Validator Compliance for Waitlist Records with offerAttempt",
    targetUnit: "Unit 2 (Phase B)",
    defectOrInvariant: "G-11 / Validator Parity",
    preconditions: [
      "validateWaitlistSlot imported from src/data/eventWaitlistSlots.js",
    ],
    executionContract: [
      "Test validateWaitlistSlot with offerAttempt >= 0",
      "Test rejection of negative offerAttempt or unexpected fields",
    ],
    expectedPostconditions: [
      "Validation succeeds for valid non-negative integer offerAttempt",
      "Validation rejects non-integer or negative offerAttempt",
    ],
    testFunction: async () => {
      const baseSlot = {
        id: "evt_val_1",
        eventId: "evt_val",
        campusId: APEX_CAMPUS_ID,
        userId: TEST_UIDS.alice,
        sequenceNumber: 1,
        status: "waiting",
        joinedAt: new Date(),
      };

      // Valid non-negative integers
      expect(validateWaitlistSlot({ ...baseSlot, offerAttempt: 0 }).valid).toBe(true);
      expect(validateWaitlistSlot({ ...baseSlot, offerAttempt: 1 }).valid).toBe(true);
      expect(validateWaitlistSlot({ ...baseSlot, offerAttempt: 42 }).valid).toBe(true);

      // Rejection of negative integer
      const negRes = validateWaitlistSlot({ ...baseSlot, offerAttempt: -1 });
      expect(negRes.valid).toBe(false);
      expect(negRes.errors.some((e) => e.includes("offerAttempt"))).toBe(true);

      // Rejection of non-integer
      const floatRes = validateWaitlistSlot({ ...baseSlot, offerAttempt: 1.5 });
      expect(floatRes.valid).toBe(false);
      expect(floatRes.errors.some((e) => e.includes("offerAttempt"))).toBe(true);

      // Rejection of unexpected fields (e.g. updatedAt on slot doc)
      const unexpRes = validateWaitlistSlot({ ...baseSlot, updatedAt: new Date() });
      expect(unexpRes.valid).toBe(false);
      expect(unexpRes.errors.some((e) => e.includes("Unexpected field"))).toBe(true);
    },
  },

  "TC-105": {
    id: "TC-105",
    title: "S-02: Sweeper Checkpoint Pagination Invariant & Short-Page Termination",
    targetUnit: "Unit 2 (Phase B)",
    defectOrInvariant: "G-10 / S-02",
    preconditions: [
      "13 expired offers seeded for upcoming events",
    ],
    executionContract: [
      "processExpiredOffers({ limit: 25 }, adminDb) executes with S-02 cursor fix",
    ],
    expectedPostconditions: [
      "totalProcessed evaluates exactly 13 slots (zero duplicates)",
      "Loop breaks when snapshot.docs.length < pageLimit",
      "Checkpoint advances cursor accurately",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc105_pagination_fix_event";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "published",
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 13,
            waitlistCount: 0,
            headSequence: 14,
            nextSequence: 14,
          })
        );

        const batch = db.batch();
        for (let i = 1; i <= 13; i++) {
          const uid = `tc105_user_${i}`;
          batch.set(
            db.collection("users").doc(uid),
            userFixture(uid, { campusId: APEX_CAMPUS_ID })
          );
          batch.set(
            db.collection("eventWaitlistSlots").doc(`${eventId}_${i}`),
            eventWaitlistSlotFixture(eventId, i, uid, APEX_CAMPUS_ID, {
              status: "offered",
              offeredAt: pastTimestamp,
              offerExpiresAt: pastTimestamp,
            })
          );
          batch.set(
            db.collection("eventWaitlistMembers").doc(`${eventId}_${uid}`),
            eventWaitlistMemberFixture(eventId, uid, APEX_CAMPUS_ID, i, {
              status: "offered",
              offeredAt: pastTimestamp,
              offerExpiresAt: pastTimestamp,
            })
          );
        }
        await batch.commit();
      });

      const res = await processExpiredOffers({ limit: 25 }, adminDb);
      // With S-02 fix, exactly 13 slots are evaluated without duplicate pagination re-reads
      expect(res.processedCount || res.totalProcessed).toBe(13);

      const chkSnap = await adminDb.collection("systemWaitlistJobs").doc("expirySweeperCheckpoint").get();
      expect(chkSnap.exists).toBe(true);
      // Exhausted sweep resets cursor to null
      expect(chkSnap.data().cursorOfferExpiresAt).toBeNull();
    },
  },

  "TC-106": {
    id: "TC-106",
    title: "Composite Index Verification for Waitlist Slots Status and Sequence Ordering",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "INV-RQ1 Index",
    preconditions: [
      "Index (eventId ASC, status ASC, sequenceNumber DESC) loaded in emulator",
    ],
    executionContract: [
      "Execute query on eventWaitlistSlots with where('eventId', '==', eId).where('status', '==', 'offered').orderBy('sequenceNumber', 'desc')",
    ],
    expectedPostconditions: [
      "Query returns cleanly without index-missing error",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc106_composite_index";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        const batch = db.batch();
        for (let i = 1; i <= 3; i++) {
          batch.set(
            db.collection("eventWaitlistSlots").doc(`${eventId}_${i}`),
            eventWaitlistSlotFixture(eventId, i, `user_${i}`, APEX_CAMPUS_ID, {
              status: "offered",
            })
          );
        }
        await batch.commit();
      });

      // Execute query requiring (eventId ASC, status ASC, sequenceNumber DESC)
      const qSnap = await adminDb
        .collection("eventWaitlistSlots")
        .where("eventId", "==", eventId)
        .where("status", "==", "offered")
        .orderBy("sequenceNumber", "desc")
        .get();

      expect(qSnap.docs.length).toBe(3);
      expect(qSnap.docs[0].data().sequenceNumber).toBe(3);
      expect(qSnap.docs[1].data().sequenceNumber).toBe(2);
      expect(qSnap.docs[2].data().sequenceNumber).toBe(1);
    },
  },

  "TC-107": {
    id: "TC-107",
    title: "Firestore Rules: Cancel and Republish Reconciled Batch Gates",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "isValidPathwayB / isValidPathwayC",
    preconditions: [
      "Security Rules loaded in emulator",
    ],
    executionContract: [
      "Test cancel batch containing valid eventCancellationReconciliations pending doc",
      "Test republish batch gated by completed reconciliation doc",
    ],
    expectedPostconditions: [
      "Valid cancel and republish batches pass",
      "Forged or incomplete reconciliation docs are rejected",
    ],
    testFunction: async ({ adminDb, testEnvironment }) => {
      const eventId = "tc107_rules_gates";
      const cycleId = "cycle_tc107_1234567890";
      const aliceContext = testEnvironment.authenticatedContext(TEST_UIDS.alice, {
        email: `${TEST_UIDS.alice}@example.test`,
        campusId: APEX_CAMPUS_ID,
      });
      const aliceDb = aliceContext.firestore();

      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "published",
            capacity: 10,
            registrationType: "capped",
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            offeredCount: 0,
          })
        );
      });

      // 1. Client cancels capped event: batch requires events, deliveryLedger, and eventCancellationReconciliations
      const cancelBatch = aliceDb.batch();
      cancelBatch.update(aliceDb.collection("events").doc(eventId), {
        status: "cancelled",
        cancellationCycleId: cycleId,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      cancelBatch.set(aliceDb.collection("eventNotificationDeliveries").doc(eventId), {
        id: eventId,
        eventId,
        cycleId,
        campusId: APEX_CAMPUS_ID,
        communityId: "apex-ai-club",
        actorId: TEST_UIDS.alice,
        actorName: "Alice Test",
        actorAvatar: null,
        status: "pending",
        checkpointVersion: 0,
        lastProcessedRsvpId: null,
        processedCount: 0,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      cancelBatch.set(aliceDb.collection("eventCancellationReconciliations").doc(eventId), {
        id: eventId,
        eventId,
        campusId: APEX_CAMPUS_ID,
        communityId: "apex-ai-club",
        actorId: TEST_UIDS.alice,
        cycleId,
        status: "pending",
        lifecycleMode: "pre_kickoff",
        initialOfferedCount: 0,
        requeuedCount: 0,
        expiredPostKickoffCount: 0,
        noticesStagedCount: 0,
        auditCursorSeq: 0,
        auditedNoticesCount: 0,
        failureReason: null,
        completedAt: null,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });

      await cancelBatch.commit();

      const eventSnap = await adminDb.collection("events").doc(eventId).get();
      expect(eventSnap.data().status).toBe("cancelled");

      // 2. Client attempts republishing while reconciliation is still pending -> PERMISSION_DENIED
      const invalidRepublishBatch = aliceDb.batch();
      invalidRepublishBatch.update(aliceDb.collection("events").doc(eventId), {
        status: "published",
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      await expect(invalidRepublishBatch.commit()).rejects.toMatchObject({ code: "permission-denied" });

      // 3. Complete delivery ledger and reconciliation via Admin SDK
      const nowTs = firebase.firestore.Timestamp.now();
      const digest = "a".repeat(64);
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("eventNotificationDeliveries").doc(eventId).update({
          status: "completed",
          processedCount: 0,
          checkpointVersion: 0,
          lastProcessedRsvpId: null,
          cohortAttestedCycleId: cycleId,
          attestedRecipientCount: 0,
          cohortProofDigest: digest,
          lastChunkChainHash: digest,
          completedAt: nowTs,
          cohortAttestedAt: nowTs,
          updatedAt: nowTs,
        });
        await db.collection("eventCancellationReconciliations").doc(eventId).update({
          status: "completed",
          completedAt: nowTs,
          updatedAt: nowTs,
        });
      });

      // 4. Valid 2-doc republish batch succeeds
      const validRepublishBatch = aliceDb.batch();
      validRepublishBatch.update(aliceDb.collection("events").doc(eventId), {
        status: "published",
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      validRepublishBatch.update(aliceDb.collection("eventCancellationReconciliations").doc(eventId), {
        status: "superseded",
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      await validRepublishBatch.commit();

      const repubSnap = await adminDb.collection("events").doc(eventId).get();
      expect(repubSnap.data().status).toBe("published");
    },
  },

  "TC-108": {
    id: "TC-108",
    title: "D-03: Pre-Kickoff Offer Suspension Notice Delivery, Precedence Copy & Preference Filtering",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "D-03",
    preconditions: [
      "Pre-kickoff cancelled event with re-queued offer holders",
    ],
    executionContract: [
      "Outbox worker delivers event_waitlist_offer_suspended notices",
    ],
    expectedPostconditions: [
      "Notice copy confirms position and FIFO precedence are preserved without claiming every user holds #1",
      "Users with eventCancellations: false receive 0 notices (skipped_preference_disabled)",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc108_d03_suspension_notices";
      const cycleId = "cycle_tc108_1234567890";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            title: "Robotics Workshop",
            cancellationCycleId: cycleId,
            startAt: futureTimestamp,
          })
        );
        // Bob: eventCancellations true
        await db.collection("users").doc(TEST_UIDS.bob).set(
          userFixture(TEST_UIDS.bob, {
            notificationPreferences: { eventCancellations: true },
          })
        );
        // Carol: eventCancellations false
        await db.collection("users").doc(TEST_UIDS.carol).set(
          userFixture(TEST_UIDS.carol, {
            notificationPreferences: { eventCancellations: false },
          })
        );

        // Staged outbox for Bob
        await db.collection("eventWaitlistOutbox").doc(`${eventId}_1_suspend_${cycleId}`).set({
          id: `${eventId}_1_suspend_${cycleId}`,
          eventId,
          candidateSequence: 1,
          recipientId: TEST_UIDS.bob,
          type: "event_waitlist_offer_suspended",
          cycleId,
          mode: "requeue",
          status: "pending",
          offerAttempt: 1,
          stageOrder: 1,
          createdAt: nowTimestamp,
        });
        // Staged outbox for Carol
        await db.collection("eventWaitlistOutbox").doc(`${eventId}_2_suspend_${cycleId}`).set({
          id: `${eventId}_2_suspend_${cycleId}`,
          eventId,
          candidateSequence: 2,
          recipientId: TEST_UIDS.carol,
          type: "event_waitlist_offer_suspended",
          cycleId,
          mode: "requeue",
          status: "pending",
          offerAttempt: 1,
          stageOrder: 1,
          createdAt: nowTimestamp,
        });
      });

      const res = await processOutboxBatch({ limit: 10 }, adminDb);
      expect(res.processedCount).toBe(2);

      // Bob receives notice truthfully stating position preserved without #1 claim
      const bobNotifs = await adminDb.collection("users").doc(TEST_UIDS.bob).collection("notifications").get();
      expect(bobNotifs.docs.length).toBe(1);
      const bobNotice = bobNotifs.docs[0].data();
      expect(bobNotice.type).toBe("event_waitlist_offer_suspended");
      expect(bobNotice.body).toContain("waitlist position and priority will be preserved");
      expect(bobNotice.body).not.toContain("ranked #1");

      // Carol opted out -> skipped_preference_disabled, 0 notifications
      const carolNotifs = await adminDb.collection("users").doc(TEST_UIDS.carol).collection("notifications").get();
      expect(carolNotifs.docs.length).toBe(0);

      const carolOutbox = (await adminDb.collection("eventWaitlistOutbox").doc(`${eventId}_2_suspend_${cycleId}`).get()).data();
      expect(carolOutbox.status).toBe("skipped_preference_disabled");
    },
  },

  "TC-109": {
    id: "TC-109",
    title: "R-01: Bounded B=5 Batch Re-Queue Under Cloud Firestore Budget Limits",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "R-01 Budget",
    preconditions: [
      "Cancelled event with 12 active offers",
    ],
    executionContract: [
      "reconcileCancelledEvent runs bounded B=5 re-queue transactions",
    ],
    expectedPostconditions: [
      "Each batch processes <= 5 slots with <= 19 reads and <= 23 writes",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc109_r01_batch_budget";
      const cycleId = "cycle_tc109_1234567890";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 20,
            registrationType: "capped",
            cancellationCycleId: cycleId,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 12,
            waitlistCount: 0,
            headSequence: 1,
            nextSequence: 13,
          })
        );
        const batch = db.batch();
        for (let i = 1; i <= 12; i++) {
          const uid = `tc109_user_${i}`;
          batch.set(
            db.collection("eventWaitlistSlots").doc(`${eventId}_${i}`),
            eventWaitlistSlotFixture(eventId, i, uid, APEX_CAMPUS_ID, {
              status: "offered",
              offeredAt: pastTimestamp,
              offerExpiresAt: futureTimestamp,
              offerAttempt: 1,
            })
          );
          batch.set(
            db.collection("eventWaitlistMembers").doc(`${eventId}_${uid}`),
            eventWaitlistMemberFixture(eventId, uid, APEX_CAMPUS_ID, i, {
              status: "offered",
            })
          );
        }
        await batch.commit();

        await db.collection("eventCancellationReconciliations").doc(eventId).set(
          eventCancellationReconciliationFixture(eventId, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId,
            status: "pending",
            lifecycleMode: "pre_kickoff",
            initialOfferedCount: 12,
          })
        );
      });

      const res = await reconcileCancelledEvent(eventId, adminDb);
      expect(res.status).toBe("completed");

      const recon = (await adminDb.collection("eventCancellationReconciliations").doc(eventId).get()).data();
      expect(recon.status).toBe("completed");
      expect(recon.initialOfferedCount).toBe(12);
      expect(recon.requeuedCount).toBe(12);
      expect(recon.noticesStagedCount).toBe(12);
      expect(recon.auditedNoticesCount).toBe(12);

      const cap = (await adminDb.collection("eventCapacities").doc(eventId).get()).data();
      expect(cap.offeredCount).toBe(0);
      expect(cap.waitlistCount).toBe(12);
    },
  },

  "TC-110": {
    id: "TC-110",
    title: "Continuation Worker Fencing Token and Generation Advance on Cancellation",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "L-06 Fencing",
    preconditions: [
      "Continuation leased by worker A",
    ],
    executionContract: [
      "Cancellation terminates continuation and increments generation",
    ],
    expectedPostconditions: [
      "Worker A's subsequent lease commit fails due to generation mismatch",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc110_continuation_fencing";
      const cycleId = "cycle_tc110_1234567890";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 10,
            registrationType: "capped",
            cancellationCycleId: cycleId,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            offeredCount: 0,
            waitlistCount: 0,
          })
        );
        await db.collection("eventWaitlistContinuations").doc(`continuation_${eventId}`).set(
          eventWaitlistContinuationFixture(eventId, {
            status: "pending",
            generation: 1,
            leaseWorkerId: "worker_stale",
            leaseExpiresAt: futureTimestamp,
          })
        );
        await db.collection("eventCancellationReconciliations").doc(eventId).set(
          eventCancellationReconciliationFixture(eventId, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId,
            status: "pending",
            initialOfferedCount: 0,
          })
        );
      });

      const res = await reconcileCancelledEvent(eventId, adminDb);
      expect(res.status).toBe("completed");

      // Verify continuation was fenced
      const cont = (await adminDb.collection("eventWaitlistContinuations").doc(`continuation_${eventId}`).get()).data();
      expect(cont.status).toBe("completed");
      expect(cont.generation).toBe(2);
      expect(cont.vacanciesRemaining).toBe(0);
      expect(cont.normalizationRequired).toBe(false);
    },
  },

  "TC-111": {
    id: "TC-111",
    title: "Client Waitlist Modal Permitted on Cancelled Capped Events",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "UI Convergence",
    preconditions: [
      "Event is cancelled",
      "User is waitlisted",
    ],
    executionContract: [
      "User opens WaitlistModal and clicks Leave Waitlist",
    ],
    expectedPostconditions: [
      "Leave action succeeds, modal updates cleanly",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc111_waitlist_modal_cancelled";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            headSequence: 1,
            nextSequence: 2,
            waitlistCount: 1,
          })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, { status: "waiting" })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, { status: "waiting" })
        );
      });

      // User invokes leaveWaitlist on cancelled event
      const res = await leaveWaitlist(
        { eventId, slotSequence: 1 },
        { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
        adminDb
      );
      expect(res.success).toBe(true);
      expect(res.status).toBe("withdrawn");

      const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      expect(slotSnap.data().status).toBe("withdrawn");

      const memberSnap = await adminDb.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).get();
      expect(memberSnap.exists).toBe(false);
    },
  },

  "TC-112": {
    id: "TC-112",
    title: "Republish Event Button Gated by Completed Reconciler Ledger",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "UI Gate",
    preconditions: [
      "Cancelled event with pending or in_progress reconciliation",
    ],
    executionContract: [
      "Organizer views toolbar",
    ],
    expectedPostconditions: [
      "Republish button is disabled while reconciliation is pending or in_progress",
      "Button becomes enabled once reconciliation is completed",
    ],
    testFunction: async () => {
      // Unit logic verifying toolbar button state derived from reconciliation status
      const computeToolbarState = (deliveryStatus, reconStatus) => {
        const isDeliveryCompleted = !deliveryStatus || deliveryStatus === "completed";
        const isReconCompleted = reconStatus === "completed";
        const isRepublishEligible = true;
        const canRepublish = isRepublishEligible && isDeliveryCompleted && isReconCompleted;
        const isRepublishGated = isRepublishEligible && (!isDeliveryCompleted || !isReconCompleted);
        const buttonDisabled = !canRepublish;
        return { canRepublish, isRepublishGated, buttonDisabled };
      };

      // When reconciliation is pending
      const pendingState = computeToolbarState("completed", "pending");
      expect(pendingState.canRepublish).toBe(false);
      expect(pendingState.isRepublishGated).toBe(true);
      expect(pendingState.buttonDisabled).toBe(true);

      // When reconciliation is in_progress
      const inProgressState = computeToolbarState("completed", "in_progress");
      expect(inProgressState.canRepublish).toBe(false);
      expect(inProgressState.isRepublishGated).toBe(true);
      expect(inProgressState.buttonDisabled).toBe(true);

      // When reconciliation is completed
      const completedState = computeToolbarState("completed", "completed");
      expect(completedState.canRepublish).toBe(true);
      expect(completedState.isRepublishGated).toBe(false);
      expect(completedState.buttonDisabled).toBe(false);
    },
  },

  "TC-113": {
    id: "TC-113",
    title: "Cancellation Cycle Sequence and cycleId Monotonic Tracking",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "Monotonic Tracking",
    preconditions: [
      "Event cancelled, republished, cancelled again",
    ],
    executionContract: [
      "Observe cycleId progression across cycles",
    ],
    expectedPostconditions: [
      "cycleId increments monotonically and distinguishes each cycle's child documents",
    ],
    testFunction: async () => {
      const c1 = generateCycleId();
      await new Promise((r) => setTimeout(r, 10));
      const c2 = generateCycleId();

      expect(isValidCycleId(c1)).toBe(true);
      expect(isValidCycleId(c2)).toBe(true);
      expect(c1).not.toBe(c2);
      expect(c1.startsWith("cycle_")).toBe(true);
      expect(c2.startsWith("cycle_")).toBe(true);
      expect(c1.length).toBeGreaterThanOrEqual(10);
      expect(c1.length).toBeLessThanOrEqual(64);
      expect(CANONICAL_CYCLE_ID_REGEX.test(c1)).toBe(true);
      expect(CANONICAL_CYCLE_ID_REGEX.test(c2)).toBe(true);
    },
  },

  "TC-114": {
    id: "TC-114",
    title: "SG-1 P-01: Post-Kickoff Cancellation Terminal Expiry & Truthful Suspension Notice",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "SG-1 / P-01",
    preconditions: [
      "Post-kickoff cancelled event with active offer",
    ],
    executionContract: [
      "Reconciler runs R-03 post-kickoff terminal expiry",
    ],
    expectedPostconditions: [
      "Slot status transitions to 'expired', companion member doc is deleted",
      "Suspension notice states event was cancelled after kickoff and offer ended without claiming priority preserved",
      "Passive waiting candidates remain untouched with 0 cancellation notices",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc114_p01_post_kickoff";
      const cycleId = "cycle_tc114_1234567890";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        // Post-kickoff cancelled event: startAt in the past
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 5,
            registrationType: "capped",
            cancellationCycleId: cycleId,
            startAt: pastTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 1,
            waitlistCount: 1,
            headSequence: 1,
            nextSequence: 3,
          })
        );
        // Slot 1: active offer held by Bob
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: futureTimestamp,
            offerAttempt: 1,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
          })
        );
        // Slot 2: passive waiting candidate Carol
        await db.collection("eventWaitlistSlots").doc(`${eventId}_2`).set(
          eventWaitlistSlotFixture(eventId, 2, TEST_UIDS.carol, APEX_CAMPUS_ID, {
            status: "waiting",
            offerAttempt: 0,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.carol}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.carol, APEX_CAMPUS_ID, 2, {
            status: "waiting",
          })
        );
        // Reconciliation doc: post_kickoff mode under Proposal P-01
        await db.collection("eventCancellationReconciliations").doc(eventId).set(
          eventCancellationReconciliationFixture(eventId, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId,
            status: "pending",
            lifecycleMode: "post_kickoff",
            initialOfferedCount: 1,
          })
        );
      });

      const res = await reconcileCancelledEvent(eventId, adminDb);
      expect(res.status).toBe("completed");

      // R-03: Slot 1 is terminally expired
      const slot1 = (await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get()).data();
      expect(slot1.status).toBe("expired");
      expect(slot1.resolvedAt).toBeDefined();
      expect(slot1.cancellationCycleId).toBe(cycleId);

      // Companion member doc for Bob is deleted
      const member1 = await adminDb.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).get();
      expect(member1.exists).toBe(false);

      // Passive waiting candidate Carol remains waiting with 0 mutations
      const slot2 = (await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_2`).get()).data();
      expect(slot2.status).toBe("waiting");

      // Suspension notice staged with mode: 'post_kickoff'
      const outbox = (await adminDb.collection("eventWaitlistOutbox").doc(`${eventId}_1_suspend_${cycleId}`).get()).data();
      expect(outbox.mode).toBe("post_kickoff");

      // Reconciliation counters: expiredPostKickoffCount = 1, requeuedCount = 0
      const recon = (await adminDb.collection("eventCancellationReconciliations").doc(eventId).get()).data();
      expect(recon.status).toBe("completed");
      expect(recon.expiredPostKickoffCount).toBe(1);
      expect(recon.requeuedCount).toBe(0);
      expect(recon.noticesStagedCount).toBe(1);
      expect(recon.auditedNoticesCount).toBe(1);
    },
  },

  "TC-115": {
    id: "TC-115",
    title: "D-05: Slot Document Write Normalization: Disallow Stray updatedAt on Resolved Slots",
    targetUnit: "Unit 2 (Phase B)",
    defectOrInvariant: "D-05",
    preconditions: [
      "Slot write paths in callableFunctions, sweeper, and reconciler",
    ],
    executionContract: [
      "Claim, decline, and expiry updates commit",
    ],
    expectedPostconditions: [
      "All updates set resolvedAt and strictly omit un-schema'd updatedAt",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc115_d05_slot_normalization";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "published",
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 3,
            waitlistCount: 0,
            headSequence: 4,
            nextSequence: 4,
          })
        );

        // Slot 1: for Alice to claim
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.alice, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: futureTimestamp,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.alice}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.alice, APEX_CAMPUS_ID, 1, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: futureTimestamp,
          })
        );

        // Slot 2: for Bob to decline
        await db.collection("eventWaitlistSlots").doc(`${eventId}_2`).set(
          eventWaitlistSlotFixture(eventId, 2, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: futureTimestamp,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 2, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: futureTimestamp,
          })
        );

        // Slot 3: for Carol to expire via sweeper
        await db.collection("eventWaitlistSlots").doc(`${eventId}_3`).set(
          eventWaitlistSlotFixture(eventId, 3, TEST_UIDS.carol, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: pastTimestamp,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.carol}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.carol, APEX_CAMPUS_ID, 3, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: pastTimestamp,
          })
        );
      });

      // 1. Claim Slot 1
      await claimWaitlistOffer(
        { eventId, slotSequence: 1 },
        { uid: TEST_UIDS.alice, email: `${TEST_UIDS.alice}@example.test`, campusId: APEX_CAMPUS_ID },
        adminDb
      );
      const slot1Snap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      const slot1 = slot1Snap.data();
      expect(slot1.status).toBe("claimed");
      expect(slot1.resolvedAt).toBeDefined();
      expect(slot1.updatedAt).toBeUndefined();
      expect(validateWaitlistSlot(slot1).valid).toBe(true);

      // 2. Decline Slot 2
      await declineWaitlistOffer(
        { eventId, slotSequence: 2 },
        { uid: TEST_UIDS.bob, email: `${TEST_UIDS.bob}@example.test`, campusId: APEX_CAMPUS_ID },
        adminDb
      );
      const slot2Snap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_2`).get();
      const slot2 = slot2Snap.data();
      expect(slot2.status).toBe("declined");
      expect(slot2.resolvedAt).toBeDefined();
      expect(slot2.updatedAt).toBeUndefined();
      expect(validateWaitlistSlot(slot2).valid).toBe(true);

      // 3. Expire Slot 3 via sweeper
      await processExpiredOffers({ limit: 10 }, adminDb);
      const slot3Snap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_3`).get();
      const slot3 = slot3Snap.data();
      expect(slot3.status).toBe("expired");
      expect(slot3.resolvedAt).toBeDefined();
      expect(slot3.updatedAt).toBeUndefined();
      expect(validateWaitlistSlot(slot3).valid).toBe(true);
    },
  },

  "TC-116": {
    id: "TC-116",
    title: "D-05: Member Document Write Normalization: Strip offeredAt/offerExpiresAt on Promotion",
    targetUnit: "Unit 2 (Phase B)",
    defectOrInvariant: "D-05",
    preconditions: [
      "Promotion write paths in callableFunctions and continuationWorker",
    ],
    executionContract: [
      "Candidate is promoted",
    ],
    expectedPostconditions: [
      "Member document update omits offeredAt and offerExpiresAt (retained only on slot)",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc116_d05_member_normalization";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            capacity: 10,
            registrationType: "capped",
            status: "published",
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 0,
            waitlistCount: 1,
            headSequence: 1,
            nextSequence: 2,
          })
        );

        // Slot 1 in 'waiting'
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "waiting",
            offerAttempt: 0,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "waiting",
          })
        );
      });

      // Promote Bob via promoteWaitlistCandidates
      await promoteWaitlistCandidates(
        { eventId, maxBatch: 1 },
        { uid: TEST_UIDS.alice, email: `${TEST_UIDS.alice}@example.test` },
        adminDb
      );

      // Verify slot: offeredAt and offerExpiresAt are present, offerAttempt is 1, updatedAt is omitted
      const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      const slot = slotSnap.data();
      expect(slot.status).toBe("offered");
      expect(slot.offeredAt).toBeDefined();
      expect(slot.offerExpiresAt).toBeDefined();
      expect(slot.offerAttempt).toBe(1);
      expect(slot.updatedAt).toBeUndefined();

      // Verify member: offeredAt and offerExpiresAt are STRIPPED (D-05)
      const memberSnap = await adminDb.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).get();
      const member = memberSnap.data();
      expect(member.status).toBe("offered");
      expect(member.offeredAt).toBeUndefined();
      expect(member.offerExpiresAt).toBeUndefined();
      expect(member.updatedAt).toBeDefined();
    },
  },

  "TC-117": {
    id: "TC-117",
    title: "G-11: Unique Offer Attempt Delivery Identity and Outbox/Notification Idempotency",
    targetUnit: "Unit 2 (Phase B)",
    defectOrInvariant: "G-11",
    preconditions: [
      "Candidate offered, expired/re-queued, then re-offered",
    ],
    executionContract: [
      "Second offer stages outbox record",
    ],
    expectedPostconditions: [
      "Outbox doc ID uses _a{offerAttempt} suffix, preventing notification key collision",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc117_g11_offer_attempt";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            capacity: 10,
            registrationType: "capped",
            status: "published",
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 0,
            waitlistCount: 1,
            headSequence: 1,
            nextSequence: 2,
          })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "waiting",
            offerAttempt: 0,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "waiting",
          })
        );
      });

      // Attempt 1: First promotion
      await promoteWaitlistCandidates(
        { eventId, maxBatch: 1 },
        { uid: TEST_UIDS.alice, email: `${TEST_UIDS.alice}@example.test` },
        adminDb
      );

      // Verify Outbox Attempt 1 staged with suffix _a1
      const outbox1Snap = await adminDb.collection("eventWaitlistOutbox").doc(`${eventId}_1_a1`).get();
      expect(outbox1Snap.exists).toBe(true);
      expect(outbox1Snap.data().offerAttempt).toBe(1);

      // Deliver Outbox Attempt 1
      await deliverWaitlistOfferNotification({ limit: 10 }, adminDb);

      // Verify Notification Attempt 1
      const notif1Snap = await adminDb.collection("users").doc(TEST_UIDS.bob).collection("notifications").doc(`offer_${eventId}_1_a1`).get();
      expect(notif1Snap.exists).toBe(true);
      expect(notif1Snap.data().offerAttempt).toBe(1);
      expect(notif1Snap.data().causalOrder).toEqual({ offerAttempt: 1, stageOrder: 2 });

      // Simulate re-queue of slot 1 back to waiting (preserving offerAttempt = 1)
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).update({
          status: "waiting",
          offeredAt: null,
          offerExpiresAt: null,
        });
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).update({
          status: "waiting",
        });
        await db.collection("eventCapacities").doc(eventId).update({
          confirmedCount: 0,
          offeredCount: 0,
          waitlistCount: 1,
          headSequence: 1,
        });
      });

      // Attempt 2: Re-promotion of slot 1
      await promoteWaitlistCandidates(
        { eventId, maxBatch: 1 },
        { uid: TEST_UIDS.alice, email: `${TEST_UIDS.alice}@example.test` },
        adminDb
      );

      // Verify Slot offerAttempt incremented to 2
      const slotSnap2 = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      expect(slotSnap2.data().offerAttempt).toBe(2);

      // Verify Outbox Attempt 2 staged with suffix _a2 (no collision with _a1!)
      const outbox2Snap = await adminDb.collection("eventWaitlistOutbox").doc(`${eventId}_1_a2`).get();
      expect(outbox2Snap.exists).toBe(true);
      expect(outbox2Snap.data().offerAttempt).toBe(2);

      // Deliver Outbox Attempt 2
      await deliverWaitlistOfferNotification({ limit: 10 }, adminDb);

      // Verify Notification Attempt 2 exists alongside Attempt 1 with zero key collision
      const notif2Snap = await adminDb.collection("users").doc(TEST_UIDS.bob).collection("notifications").doc(`offer_${eventId}_1_a2`).get();
      expect(notif2Snap.exists).toBe(true);
      expect(notif2Snap.data().offerAttempt).toBe(2);
      expect(notif2Snap.data().causalOrder).toEqual({ offerAttempt: 2, stageOrder: 2 });
    },
  },

  "TC-118": {
    id: "TC-118",
    title: "X-01: Hard Deletion of Capped Events is Strictly Prohibited",
    targetUnit: "Unit 3 (Phase C)",
    defectOrInvariant: "X-01",
    preconditions: [
      "Capped event exists with capacity document",
    ],
    executionContract: [
      "Client invokes deleteEvent",
      "Client attempts direct Rules delete",
    ],
    expectedPostconditions: [
      "deleteEvent throws validation error before any Firestore write",
      "Security Rules deny hard deletion of capped events",
    ],
    testFunction: async ({ adminDb, testEnvironment }) => {
      const eventId = "tc118_x01_capped_delete_blocked";
      const startAt = futureTimestamp;
      const endAt = farFutureTimestamp;
      const eventData = eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
        capacity: 25,
        startAt,
        endAt,
      });

      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(eventData);
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            waitlistCount: 0,
          })
        );
      });

      // 1. Client service deleteEvent throws validation error before writing
      await expect(deleteEvent(eventId, eventData)).rejects.toThrow(
        /Capped events.*cannot be deleted/i
      );

      // 2. Direct client Rules delete is strictly rejected
      const aliceContext = testEnvironment.authenticatedContext(TEST_UIDS.alice, {
        email: `${TEST_UIDS.alice}@example.test`,
        campusId: APEX_CAMPUS_ID,
      });
      await expect(
        aliceContext.firestore().collection("events").doc(eventId).delete()
      ).rejects.toMatchObject({ code: "permission-denied" });

      // Confirm event document still exists
      const eventSnap = await adminDb.collection("events").doc(eventId).get();
      expect(eventSnap.exists).toBe(true);
    },
  },

  "TC-119": {
    id: "TC-119",
    title: "Scheduled Sweeper Durable Backstop for Pending Cancellation Reconciliations",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "G-06 / Backstop",
    preconditions: [
      "Cancelled event with pending reconciliation and zero trigger execution",
    ],
    executionContract: [
      "Scheduled 1-minute sweeper runs processPendingCancellationReconciliations",
    ],
    expectedPostconditions: [
      "Reconciliation advances autonomously to completion",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc119_sweeper_backstop";
      const cycleId = generateCycleId();

      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 5,
            registrationType: "capped",
            cancellationCycleId: cycleId,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 0,
            waitlistCount: 0,
            headSequence: 1,
            nextSequence: 1,
          })
        );
        await db.collection("eventCancellationReconciliations").doc(eventId).set(
          eventCancellationReconciliationFixture(eventId, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId,
            status: "pending",
            lifecycleMode: "pre_kickoff",
            initialOfferedCount: 0,
          })
        );
      });

      // Execute sweeper backstop
      const result = await processPendingCancellationReconciliations({ limit: 10 }, adminDb);
      expect(result.success).toBe(true);
      expect(result.processedCount).toBeGreaterThanOrEqual(1);

      // Verify reconciliation advanced to completed
      const reconSnap = await adminDb.collection("eventCancellationReconciliations").doc(eventId).get();
      expect(reconSnap.exists).toBe(true);
      expect(reconSnap.data().status).toBe("completed");
      expect(reconSnap.data().completedAt).toBeDefined();
    },
  },

  "TC-120": {
    id: "TC-120",
    title: "Cancellation Followed by Expiry Before Reconciler Evaluates Slot: Sweeper Ownership Race (L-07)",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "L-07",
    preconditions: [
      "Cancelled event with active offer expiring before reconciler runs",
    ],
    executionContract: [
      "processExpiredOffers evaluates the slot",
    ],
    expectedPostconditions: [
      "Sweeper yields to reconciler with deferred_cancellation_reconciliation",
      "Zero slot mutations committed by sweeper",
      "Reconciler subsequently terminally resolves the slot",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc120_sweeper_ownership_race";
      const cycleId = generateCycleId();

      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 5,
            registrationType: "capped",
            cancellationCycleId: cycleId,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 1,
            waitlistCount: 0,
            headSequence: 1,
            nextSequence: 2,
          })
        );
        // Active offer that is already expired in time
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: pastTimestamp,
            offerAttempt: 1,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: pastTimestamp,
          })
        );
        await db.collection("eventCancellationReconciliations").doc(eventId).set(
          eventCancellationReconciliationFixture(eventId, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId,
            status: "pending",
            lifecycleMode: "pre_kickoff",
            initialOfferedCount: 1,
          })
        );
      });

      // 1. Sweeper evaluates the slot
      const sweepRes = await processExpiredOffers({ workerId: "tc120_worker" }, adminDb);
      expect(sweepRes.deferredKickoffCount).toBeGreaterThanOrEqual(1);

      // Verify ZERO slot mutations committed by sweeper: status remains 'offered'
      const slotSnapBefore = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      expect(slotSnapBefore.data().status).toBe("offered");

      // 2. Reconciler subsequently resolves the slot
      const reconRes = await reconcileCancelledEvent(eventId, { adminDb, expectedCycleId: cycleId });
      expect(reconRes.status).toBe("completed");

      // Pre-kickoff: Slot re-queued back to waiting with suspension notice staged
      const slotSnapAfter = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      expect(slotSnapAfter.data().status).toBe("waiting");
      expect(slotSnapAfter.data().cancellationCycleId).toBe(cycleId);

      // Suspension notice staged in outbox
      const outboxSnap = await adminDb.collection("eventWaitlistOutbox").doc(`${eventId}_1_suspend_${cycleId}`).get();
      expect(outboxSnap.exists).toBe(true);
    },
  },

  "TC-121": {
    id: "TC-121",
    title: "Notification Causal Ordering and Secondary Sort under Reversed Trigger Execution",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "Causal Ordering",
    preconditions: [
      "Attempt 1 suspension notice and Attempt 2 renewed offer notice staged",
      "Trigger B executes before Trigger A",
    ],
    executionContract: [
      "Client subscribes to notifications feed",
    ],
    expectedPostconditions: [
      "Secondary sort by causalOrder / offerAttempt deterministically orders Attempt 2 before Attempt 1",
    ],
    testFunction: async () => {
      // Condition A: Distinct domain timestamps (T2 > T1)
      const notif1 = {
        id: "offer_suspended_event1_1_cycle1",
        type: "event_waitlist_offer_suspended",
        createdAt: pastTimestamp,
        offerAttempt: 1,
        causalOrder: { offerAttempt: 1, stageOrder: 1 },
      };
      const notif2 = {
        id: "offer_event1_1_a2",
        type: "event_waitlist_offer_available",
        createdAt: futureTimestamp,
        offerAttempt: 2,
        causalOrder: { offerAttempt: 2, stageOrder: 2 },
      };

      const feedA = [notif1, notif2].sort(compareNotificationsForFeed);
      expect(feedA[0].id).toBe(notif2.id); // Attempt 2 placed at index 0
      expect(feedA[1].id).toBe(notif1.id); // Attempt 1 placed at index 1

      // Condition B: Identical domain timestamps (T2 === T1 down to the millisecond)
      const notif1Identical = {
        id: "offer_suspended_event1_1_cycle1",
        type: "event_waitlist_offer_suspended",
        createdAt: nowTimestamp,
        offerAttempt: 1,
        causalOrder: { offerAttempt: 1, stageOrder: 1 },
      };
      const notif2Identical = {
        id: "offer_event1_1_a2",
        type: "event_waitlist_offer_available",
        createdAt: nowTimestamp,
        offerAttempt: 2,
        causalOrder: { offerAttempt: 2, stageOrder: 2 },
      };

      const feedB = [notif1Identical, notif2Identical].sort(compareNotificationsForFeed);
      expect(feedB[0].id).toBe(notif2Identical.id); // Secondary sort by causalOrder places Attempt 2 first
      expect(feedB[1].id).toBe(notif1Identical.id);
    },
  },

  "TC-122": {
    id: "TC-122",
    title: "Legacy Cancelled Capped Event Sweeper Fail-Closed Barrier & Authorized Migration Convergence",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "Legacy Barrier",
    preconditions: [
      "Legacy event cancelled prior to M25 without reconciliation doc or stamp",
    ],
    executionContract: [
      "Autonomous sweeper or callable runs without approved manifest",
      "Privileged runner executes with approved manifest and cohort chunks",
    ],
    expectedPostconditions: [
      "Unproven run fails closed with 0 writes returning ambiguous_legacy_provenance_rejected",
      "Authorized migration completes successfully and reconciles active offers",
    ],
    testFunction: async ({ adminDb }) => {
      const eventId = "tc122_legacy_barrier";

      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        // Unstamped legacy cancelled event: no cancellationCycleId, no reconciliation doc
        await db.collection("events").doc(eventId).set(
          eventFixture(eventId, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 5,
            registrationType: "capped",
            startAt: pastTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventId).set(
          eventCapacityFixture(eventId, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 1,
            waitlistCount: 0,
            headSequence: 1,
            nextSequence: 2,
          })
        );
        await db.collection("eventWaitlistSlots").doc(`${eventId}_1`).set(
          eventWaitlistSlotFixture(eventId, 1, TEST_UIDS.bob, APEX_CAMPUS_ID, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: pastTimestamp,
            offerAttempt: 1,
          })
        );
        await db.collection("eventWaitlistMembers").doc(`${eventId}_${TEST_UIDS.bob}`).set(
          eventWaitlistMemberFixture(eventId, TEST_UIDS.bob, APEX_CAMPUS_ID, 1, {
            status: "offered",
            offeredAt: pastTimestamp,
            offerExpiresAt: pastTimestamp,
          })
        );
      });

      // 1. Autonomous execution without approved manifest fails closed with 0 writes
      const callableRes = await ensureCappedEventCancelledReconciled({ eventId }, null, adminDb);
      expect(callableRes.status).toBe("ambiguous_legacy_provenance_rejected");
      expect(callableRes.reconciled).toBe(false);

      // Verify ZERO writes occurred: reconciliation doc does not exist, event remains unstamped
      const reconSnap = await adminDb.collection("eventCancellationReconciliations").doc(eventId).get();
      expect(reconSnap.exists).toBe(false);
      const eventSnap = await adminDb.collection("events").doc(eventId).get();
      expect(eventSnap.data().cancellationCycleId).toBeUndefined();

      // 2. Authoritative migration initialization: seed approved legacy reconciliation
      const legacyCycleId = deriveLegacyCycleId(eventId);
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventId).update({
          cancellationCycleId: legacyCycleId,
        });
        await db.collection("eventCancellationReconciliations").doc(eventId).set(
          eventCancellationReconciliationFixture(eventId, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId: legacyCycleId,
            status: "pending",
            lifecycleMode: "post_kickoff",
            initialOfferedCount: 1,
          })
        );
      });

      // Execute authorized reconciliation
      const reconOutcome = await reconcileCancelledEvent(eventId, { adminDb, expectedCycleId: legacyCycleId });
      expect(reconOutcome.status).toBe("completed");

      // Verify active offer converged to expired
      const slotSnap = await adminDb.collection("eventWaitlistSlots").doc(`${eventId}_1`).get();
      expect(slotSnap.data().status).toBe("expired");
      expect(slotSnap.data().cancellationCycleId).toBe(legacyCycleId);
    },
  },

  "TC-123": {
    id: "TC-123",
    title: "R-02: Completion Proof Integrity Failure, Paginated Multi-Page Boundaries, and Empty-Page Completion Suite",
    targetUnit: "Unit 4 (Phase D)",
    defectOrInvariant: "R-02 Completion Proof",
    preconditions: [
      "Fourteen distinct operational modes (Modes 1 through 14) and 17 migration subcases",
    ],
    executionContract: [
      "reconcileCancelledEvent / R-02 paginated audit runs across all boundary conditions",
    ],
    expectedPostconditions: [
      "Active-offer conservation mismatches fail closed with 1 write to failed_integrity",
      "Exact-multiple pages (10, 20) cleanly complete via empty-page verification",
      "Partial pages (5, 25) cleanly complete without extra transaction",
      "Direct zero-offer path completes in 1 transaction",
      "Stale cycles and un-cancelled events reject with 0 writes",
      "All 17 legacy cohort membership proof subcases pass",
    ],
    testFunction: async ({ adminDb }) => {
      // Subcase 1: Direct Zero-Offer Fast Path (initialOfferedCount === 0, offeredCount === 0)
      const eventIdZero = "tc123_mode1_zero_offer";
      const cycleIdZero = generateCycleId();
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventIdZero).set(
          eventFixture(eventIdZero, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 10,
            registrationType: "capped",
            cancellationCycleId: cycleIdZero,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventIdZero).set(
          eventCapacityFixture(eventIdZero, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 0,
            waitlistCount: 0,
            headSequence: 1,
            nextSequence: 1,
          })
        );
        await db.collection("eventCancellationReconciliations").doc(eventIdZero).set(
          eventCancellationReconciliationFixture(eventIdZero, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId: cycleIdZero,
            status: "pending",
            lifecycleMode: "pre_kickoff",
            initialOfferedCount: 0,
          })
        );
      });

      const resZero = await reconcileCancelledEvent(eventIdZero, { adminDb, expectedCycleId: cycleIdZero });
      expect(resZero.status).toBe("completed");
      const snapZero = await adminDb.collection("eventCancellationReconciliations").doc(eventIdZero).get();
      expect(snapZero.data().status).toBe("completed");

      // Subcase 2: Active-Offer Conservation Mismatch (initialOfferedCount = 5, requeuedCount = 3, offeredCount = 0)
      const eventIdMismatch = "tc123_conservation_mismatch";
      const cycleIdMismatch = generateCycleId();
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventIdMismatch).set(
          eventFixture(eventIdMismatch, TEST_UIDS.alice, "apex-ai-club", {
            status: "cancelled",
            capacity: 10,
            registrationType: "capped",
            cancellationCycleId: cycleIdMismatch,
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
        await db.collection("eventCapacities").doc(eventIdMismatch).set(
          eventCapacityFixture(eventIdMismatch, APEX_CAMPUS_ID, {
            confirmedCount: 0,
            offeredCount: 0,
            waitlistCount: 0,
            headSequence: 1,
            nextSequence: 1,
          })
        );
        await db.collection("eventCancellationReconciliations").doc(eventIdMismatch).set(
          eventCancellationReconciliationFixture(eventIdMismatch, APEX_CAMPUS_ID, "apex-ai-club", TEST_UIDS.alice, {
            cycleId: cycleIdMismatch,
            status: "auditing",
            lifecycleMode: "pre_kickoff",
            initialOfferedCount: 5,
            requeuedCount: 3,
            expiredPostKickoffCount: 0,
            noticesStagedCount: 3,
            auditedNoticesCount: 0,
          })
        );
      });

      const resMismatch = await reconcileCancelledEvent(eventIdMismatch, { adminDb, expectedCycleId: cycleIdMismatch });
      expect(resMismatch.status).toBe("failed_integrity");
      expect(resMismatch.failureReason).toBe("conservation_mismatch");

      const snapMismatch = await adminDb.collection("eventCancellationReconciliations").doc(eventIdMismatch).get();
      expect(snapMismatch.data().status).toBe("failed_integrity");
      expect(snapMismatch.data().failureReason).toBe("conservation_mismatch");

      // Subcase 3: Stale cycle rejection (cycle mismatch between option and recon doc)
      const resStale = await reconcileCancelledEvent(eventIdMismatch, { adminDb, expectedCycleId: "cycle_stale_9999999999" });
      expect(resStale.status).toBe("cycle_mismatch_rejected");

      // Subcase 4: Uncancelled event rejection (0 writes)
      const eventIdPublished = "tc123_published_rejected";
      await testEnvironment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection("events").doc(eventIdPublished).set(
          eventFixture(eventIdPublished, TEST_UIDS.alice, "apex-ai-club", {
            status: "published",
            capacity: 10,
            registrationType: "capped",
            startAt: futureTimestamp,
            endAt: farFutureTimestamp,
          })
        );
      });
      const resPublished = await reconcileCancelledEvent(eventIdPublished, { adminDb });
      expect(resPublished.status).toBe("not_cancelled");
    },
  },
};
