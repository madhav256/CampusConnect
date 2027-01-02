/**
 * Single fictional scenario for the static portfolio build. It intentionally
 * simulates a seat release rather than executing the real backend worker.
 * This is not a queue scheduler, rules implementation, or Cloud Functions test.
 */
export const PORTFOLIO_WAITLIST_EVENT_ID = "portfolio-waitlist-workshop";
export const PORTFOLIO_WAITLIST_ATTENDEE_ID = "e2e-student-b";

export function reducePortfolioWaitlist(records, action, payload, uid, now = Date.now()) {
  const { eventId, slotSequence } = payload || {};
  if (eventId !== PORTFOLIO_WAITLIST_EVENT_ID) throw new Error("Portfolio demo: this server action is unavailable.");
  const event = records.get("events/" + eventId);
  const capPath = "eventCapacities/" + eventId;
  const memberPath = "eventWaitlistMembers/" + eventId + "_" + uid;
  const rsvpPath = "eventRsvps/" + eventId + "_" + uid;
  const cap = records.get(capPath);
  const member = records.get(memberPath);
  const slotPath = member ? "eventWaitlistSlots/" + eventId + "_" + member.sequenceNumber : null;
  const slot = slotPath ? records.get(slotPath) : null;
  if (!event || event.status !== "published" || !cap || !uid) throw new Error("The fictional workshop is unavailable.");
  const next = new Map(records);
  const stamp = new Date(now);
  const setCap = (changes) => next.set(capPath, { ...cap, ...changes, updatedAt: stamp });
  const nextHead = Math.max(cap.headSequence, member?.sequenceNumber + 1 || cap.headSequence);
  if (!member || !slot || slot.userId !== uid || slot.sequenceNumber !== member.sequenceNumber) {
    throw new Error("Join the fictional waitlist before trying this action.");
  }

  if (action === "portfolioSimulateSeatRelease") {
    const otherRsvpPath = "eventRsvps/" + eventId + "_" + PORTFOLIO_WAITLIST_ATTENDEE_ID;
    if (!records.has(otherRsvpPath) || member.status !== "waiting" || slot.status !== "waiting" ||
      member.sequenceNumber !== cap.headSequence || cap.waitlistCount !== 1 ||
      cap.confirmedCount !== event.capacity || cap.offeredCount !== 0) {
      throw new Error("A fictional attendee can release their seat only while you are first in the queue.");
    }
    const offerExpiresAt = new Date(Math.min(now + 24 * 60 * 60 * 1000, new Date(event.startAt).getTime()));
    if (offerExpiresAt <= stamp) throw new Error("This fictional event has started. Reset the demo to try again.");
    next.delete(otherRsvpPath);
    setCap({ confirmedCount: cap.confirmedCount - 1, offeredCount: 1, waitlistCount: 0, headSequence: nextHead });
    next.set(slotPath, { ...slot, status: "offered", offeredAt: stamp, offerExpiresAt, offerAttempt: 1 });
    next.set(memberPath, { ...member, status: "offered", updatedAt: stamp });
    const notificationId = "offer_" + eventId + "_" + member.sequenceNumber + "_a1";
    next.set("users/" + uid + "/notifications/" + notificationId, {
      id: notificationId, recipientId: uid, actorId: event.createdBy,
      actorName: event.organizerName, actorAvatar: null, type: "event_waitlist_offer",
      referenceId: eventId, referenceTitle: event.title, isRead: false, createdAt: stamp, offerExpiresAt,
    });
    return { records: next, data: { success: true, candidatePromoted: true } };
  }

  if (action === "leaveWaitlist" && slot.status === "waiting" && member.status === "waiting") {
    if (cap.waitlistCount !== 1) throw new Error("Unexpected fictional queue state.");
    next.set(slotPath, { ...slot, status: "withdrawn", resolvedAt: stamp });
    next.delete(memberPath);
    setCap({ waitlistCount: 0, headSequence: nextHead });
    return { records: next, data: { success: true, status: "withdrawn" } };
  }
  if (!["claimWaitlistOffer", "declineWaitlistOffer", "leaveWaitlist"].includes(action)) {
    throw new Error("Portfolio demo: this server action is unavailable.");
  }
  if ((action !== "leaveWaitlist" && slotSequence !== member.sequenceNumber) ||
    member.status !== "offered" || slot.status !== "offered" || cap.offeredCount !== 1 ||
    cap.confirmedCount + cap.offeredCount > event.capacity || records.has(rsvpPath)) {
    throw new Error("There is no matching active seat offer.");
  }
  const expired = new Date(slot.offerExpiresAt).getTime() <= now;
  if (expired && action === "claimWaitlistOffer") throw new Error("This fictional offer has expired; reset the demo to try again.");
  const claim = action === "claimWaitlistOffer";
  const status = claim ? "claimed" : expired ? "expired" : "declined";
  next.set(slotPath, { ...slot, status, resolvedAt: stamp });
  next.delete(memberPath);
  setCap({ offeredCount: 0, confirmedCount: cap.confirmedCount + (claim ? 1 : 0) });
  if (claim) next.set(rsvpPath, { id: eventId + "_" + uid, eventId, userId: uid, campusId: event.campusId, createdAt: stamp });
  return { records: next, data: { success: true, status, ...(claim ? { rsvpId: eventId + "_" + uid } : {}) } };
}
