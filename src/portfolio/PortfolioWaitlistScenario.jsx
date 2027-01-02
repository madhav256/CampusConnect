import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/config.js";
import { PORTFOLIO_WAITLIST_EVENT_ID } from "./waitlistScenario.js";

export default function PortfolioWaitlistScenario({ eventId, waitlist, isGoing, capacity }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (import.meta.env.MODE !== "portfolio" || eventId !== PORTFOLIO_WAITLIST_EVENT_ID) return null;
  const coordinator = waitlist.coordinator;
  const seatAvailable = coordinator && coordinator.confirmedCount + coordinator.offeredCount < capacity &&
    coordinator.waitlistCount === 0;
  const simulate = async () => {
    setBusy(true);
    setError("");
    try {
      await httpsCallable(functions, "portfolioSimulateSeatRelease")({ eventId });
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };
  return (
    <aside aria-label="Portfolio waitlist walkthrough" className="rounded-2xl border border-terracotta-200 bg-terracotta-50 p-4 text-sm text-terracotta-800">
      <p className="font-semibold">Interactive demo · Simulated seat release</p>
      <p className="mt-1 leading-relaxed">
        {isGoing ? "Seat confirmed! Your fictional RSVP is saved for this tab." : waitlist.isOffered
          ? "A fictional student cancelled. Claim your reserved seat before the timer expires."
          : waitlist.isExpired ? "This fictional offer expired. Reset the demo to replay the queue."
          : waitlist.isWaiting
          ? "You're in the queue. Simulate a fictional attendee cancelling to see how a seat offer works."
          : seatAvailable ? "A fictional seat is now available. RSVP directly or reset the demo to replay the queue."
          : "This workshop starts full. Join the waitlist, simulate a cancellation, then claim your seat."}
      </p>
      {waitlist.isWaiting && !waitlist.isOffered && !isGoing && (
        <button type="button" disabled={busy} onClick={simulate} className="mt-3 rounded-xl border border-terracotta-300 bg-white px-3 py-2 font-semibold hover:bg-terracotta-100 disabled:opacity-50">
          {busy ? "Simulating…" : "Simulate a seat opening"}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-rose-800">{error}</p>}
    </aside>
  );
}
