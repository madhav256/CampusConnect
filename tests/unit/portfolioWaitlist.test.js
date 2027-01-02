import { describe, expect, it } from "vitest";
import { buildPortfolioFixtures, PORTFOLIO_USER } from "../../src/portfolio/fixtures.js";
import { reducePortfolioWaitlist, PORTFOLIO_WAITLIST_EVENT_ID as eventId, PORTFOLIO_WAITLIST_ATTENDEE_ID } from "../../src/portfolio/waitlistScenario.js";

const uid = PORTFOLIO_USER.uid;
const capPath = "eventCapacities/" + eventId;
const memberPath = "eventWaitlistMembers/" + eventId + "_" + uid;
const slotPath = "eventWaitlistSlots/" + eventId + "_1";
const rsvpPath = "eventRsvps/" + eventId + "_" + uid;
const otherRsvp = "eventRsvps/" + eventId + "_" + PORTFOLIO_WAITLIST_ATTENDEE_ID;
const now = Date.UTC(2027, 0, 1, 12);
function queued() {
  const records = buildPortfolioFixtures(now);
  records.set(memberPath, { id: memberPath.split("/")[1], eventId, userId: uid, sequenceNumber: 1, campusId: "apex-university", status: "waiting" });
  records.set(slotPath, { eventId, userId: uid, sequenceNumber: 1, status: "waiting" });
  records.set(capPath, { ...records.get(capPath), waitlistCount: 1, nextSequence: 2 });
  return records;
}
const run = (source, action, input = {}, time = now) => reducePortfolioWaitlist(source, action, { eventId, ...input }, uid, time).records;

describe("single local portfolio waitlist scenario", () => {
  it("simulates one seat release, then reserves and claims exactly once", () => {
    const original = queued();
    const offered = run(original, "portfolioSimulateSeatRelease");
    expect(original.has(otherRsvp)).toBe(true);
    expect(offered.has(otherRsvp)).toBe(false);
    expect(offered.get(capPath)).toMatchObject({ confirmedCount: 1, offeredCount: 1, waitlistCount: 0, headSequence: 2 });
    expect(offered.get(slotPath)).toMatchObject({ status: "offered", offerExpiresAt: new Date(now + 86400000) });
    expect(offered.get(memberPath).status).toBe("offered");
    expect(offered.get("users/" + uid + "/notifications/offer_" + eventId + "_1_a1")).toMatchObject({ type: "event_waitlist_offer", referenceId: eventId });
    expect(() => run(offered, "portfolioSimulateSeatRelease")).toThrow();
    expect(() => run(offered, "claimWaitlistOffer", { slotSequence: 2 })).toThrow();
    const claimed = run(offered, "claimWaitlistOffer", { slotSequence: 1 });
    expect(claimed.get(capPath)).toMatchObject({ confirmedCount: 2, offeredCount: 0, waitlistCount: 0 });
    expect(claimed.get(slotPath).status).toBe("claimed");
    expect(claimed.has(memberPath)).toBe(false);
    expect(claimed.get(rsvpPath)).toMatchObject({ eventId, userId: uid });
    expect(() => run(claimed, "claimWaitlistOffer", { slotSequence: 1 })).toThrow();
  });

  it("allows leave before promotion and decline after promotion", () => {
    const original = queued();
    const left = run(original, "leaveWaitlist");
    expect(left.get(slotPath).status).toBe("withdrawn");
    expect(left.get(capPath)).toMatchObject({ confirmedCount: 2, offeredCount: 0, waitlistCount: 0 });
    expect(left.has(memberPath)).toBe(false);
    const offered = run(original, "portfolioSimulateSeatRelease");
    const declined = run(offered, "declineWaitlistOffer", { slotSequence: 1 });
    expect(declined.get(slotPath).status).toBe("declined");
    expect(declined.get(capPath)).toMatchObject({ confirmedCount: 1, offeredCount: 0, waitlistCount: 0 });
    expect(declined.has(rsvpPath)).toBe(false);
  });

  it("rejects missing queue membership, wrong event, unsupported callable and expired claim", () => {
    expect(() => run(buildPortfolioFixtures(now), "portfolioSimulateSeatRelease")).toThrow();
    expect(() => run(queued(), "portfolioSimulateSeatRelease", { eventId: "another" })).toThrow();
    expect(() => run(queued(), "someBackendWorker")).toThrow();
    const offered = run(queued(), "portfolioSimulateSeatRelease");
    expect(() => run(offered, "claimWaitlistOffer", { slotSequence: 1 }, now + 86400000)).toThrow("expired");
  });
});
