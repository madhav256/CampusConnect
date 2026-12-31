/**
 * Milestone 21 — Unit 21.4: RSVP Detail Interaction UI
 *
 * Attendee preview component rendering real-time attendee avatars (up to 8)
 * and bounded headcount text ("N going" / "50+ going", empty state).
 * Gated by event visibility / availability.
 */

import { useState, useMemo } from "react";
import { Users, ChevronDown, Search } from "lucide-react";
import { useEventAttendees } from "../../hooks/useEventAttendees.js";
import { useAuth } from "../../hooks/useAuth.js";
import { useOptionalCampus } from "../../hooks/useCampus.js";
import { useEventAttendeeProfiles } from "../../hooks/useEventAttendeeProfiles.js";
import Button from "../ui/Button.jsx";
import Avatar from "../ui/Avatar.jsx";

/**
 * Renders attendee avatars and headcount for an event.
 *
 * @param {object} props
 * @param {string|null} props.eventId - Event document ID
 * @param {boolean} [props.enabled=true] - Query enabled flag (disabled if event is inaccessible)
 * @param {Array<object>} [props.attendees] - Direct override for unit testing
 * @param {number} [props.count] - Direct count override for unit testing
 * @param {boolean} [props.hasMore] - Direct hasMore override for unit testing
 * @param {boolean} [props.isLoading] - Direct loading override for unit testing
 * @param {string|null} [props.error] - Direct error override for unit testing
 * @param {string} [props.className=""] - Additional CSS classes
 * @returns {React.ReactElement}
 */
export default function EventAttendeePreview({
  eventId,
  enabled = true,
  canManage = false,
  attendees: propAttendees,
  count: propCount,
  hasMore: propHasMore,
  isLoading: propIsLoading,
  error: propError,
  className = "",
}) {
  const shouldHook = propAttendees === undefined && Boolean(eventId);
  const hookResult = useEventAttendees(shouldHook ? eventId : null, {
    enabled,
    limit: 51,
  });

  const attendees = useMemo(
    () => (propAttendees !== undefined ? propAttendees : (hookResult?.attendees || [])),
    [propAttendees, hookResult?.attendees],
  );
  const count = propCount !== undefined ? propCount : (hookResult?.count || 0);
  const hasMore = propHasMore !== undefined ? propHasMore : Boolean(hookResult?.hasMore);
  const isLoading = propIsLoading !== undefined ? propIsLoading : Boolean(hookResult?.isLoading);
  const error = propError !== undefined ? propError : (hookResult?.error || null);

  const { user } = useAuth() || {};
  const campus = useOptionalCampus();
  const campusId = campus?.campusId || null;
  const scopeKey = enabled && !error && user?.uid && campusId && eventId
    ? JSON.stringify([user.uid, campusId, eventId]) : null;
  const rosterKey = JSON.stringify([scopeKey, canManage]);
  const [roster, setRoster] = useState({ key: rosterKey, open: false, search: "" });
  if (roster.key !== rosterKey) setRoster({ key: rosterKey, open: false, search: "" });
  const rosterOpen = Boolean(scopeKey && canManage && roster.key === rosterKey && roster.open && !isLoading);
  const profileResult = useEventAttendeeProfiles(
    enabled && !error ? attendees : [],
    scopeKey, campusId, rosterOpen ? 50 : 8,
  );
  const { profiles } = profileResult;

  if (!enabled) return null;

  // Loading skeleton
  if (isLoading) {
    return (
      <div
        data-testid="event-attendees-loading"
        className={`flex items-center gap-3 animate-pulse ${className}`}
      >
        <div className="flex -space-x-2">
          <div className="h-8 w-8 rounded-full bg-stone-200 ring-2 ring-surface" />
          <div className="h-8 w-8 rounded-full bg-stone-200 ring-2 ring-surface" />
          <div className="h-8 w-8 rounded-full bg-stone-200 ring-2 ring-surface" />
        </div>
        <div className="h-4 w-20 rounded-md bg-stone-200" />
      </div>
    );
  }

  // Error state
  if (error) {
    const isPermissionError =
      typeof error === "string" &&
      (error.toLowerCase().includes("permission") ||
        error.toLowerCase().includes("not available"));

    return (
      <div
        data-testid="event-attendees-error"
        className={`flex flex-wrap items-center gap-2 text-xs text-ink-muted ${className}`}
      >
        <Users className="h-4 w-4 text-stone-400 shrink-0" aria-hidden="true" />
        <span>
          {isPermissionError
            ? "Attendee list is not available to you."
            : error || "Unable to load attendees."}
        </span>
        {!isPermissionError && hookResult?.retry && (
          <button type="button" className="font-semibold text-terracotta-700 hover:underline" onClick={hookResult.retry}>Try again</button>
        )}
      </div>
    );
  }

  // Empty state
  if (!attendees || attendees.length === 0 || count === 0) {
    return (
      <div
        data-testid="event-attendees-empty"
        className={`flex items-center gap-2 text-xs font-medium text-ink-muted ${className}`}
      >
        <Users className="h-4 w-4 text-stone-400 shrink-0" aria-hidden="true" />
        <span>{canManage ? "No confirmed attendees yet" : "Be the first to RSVP"}</span>
      </div>
    );
  }

  const top8 = attendees.slice(0, 8);
  const countLabel = hasMore
    ? "50+ going"
    : count === 1
    ? "1 going"
    : `${count} going`;

  const search = roster.search.trim().toLocaleLowerCase();
  const filteredAttendees = attendees.slice(0, 50).filter((attendee) =>
    !search || profiles.get(attendee.userId)?.displayName?.toLocaleLowerCase().includes(search)
  );

  return (
    <div className={className}>
      <div
        data-testid="event-attendee-preview"
        className="flex flex-wrap items-center gap-3"
      >
        <div
          data-testid="attendee-avatars"
          className="flex -space-x-2 overflow-hidden max-w-full"
        >
          {top8.map((att) => {
            const userProfile = profiles.get(att.userId);
            return (
              <div
                key={att.userId}
                data-testid={`attendee-avatar-${att.userId}`}
                className="inline-block"
              >
                <Avatar
                  name={userProfile?.displayName || "Student"}
                  photoURL={userProfile?.photoURL || null}
                  size="sm"
                  bordered
                />
              </div>
            );
          })}
          {(hasMore || count > 8) && (
            <div
              data-testid="attendee-overflow"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-100 text-xs font-semibold text-stone-700 ring-2 ring-surface shadow-2xs"
            >
              {hasMore ? "50+" : `+${count - 8}`}
            </div>
          )}
        </div>

        <span
          data-testid="event-attendee-count"
          className="text-xs sm:text-sm font-medium text-ink-muted"
        >
          {countLabel}
        </span>
      </div>
      {canManage && scopeKey && (
        <div className="mt-3">
          <Button type="button" variant="outline" className="w-full justify-between"
            aria-expanded={rosterOpen} aria-controls={rosterOpen ? "event-organizer-attendees" : undefined}
            onClick={() => setRoster({ key: rosterKey, open: !rosterOpen, search: "" })}>
            {rosterOpen ? "Hide attendee list" : "View attendee list"}
            <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${rosterOpen ? "rotate-180" : ""}`} />
          </Button>
          {rosterOpen && (
            <section id="event-organizer-attendees" aria-label="Confirmed attendees"
              className="mt-3 rounded-xl border border-border-warm bg-paper/60 p-3">
              <h3 className="font-semibold text-ink text-sm">Confirmed attendees</h3>
              <p className="mt-1 text-xs text-ink-muted">
                {hasMore ? "Showing the first 50 RSVPs. There are more attendees." : `${count} confirmed RSVP${count === 1 ? "" : "s"}`}
              </p>
              <label className="mt-3 block text-xs font-medium text-ink-muted">
                Search attendees
                <span className="mt-1 flex items-center gap-2 rounded-lg border border-border-warm bg-white px-2 focus-within:ring-2 focus-within:ring-terracotta-500">
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <input type="search" value={roster.search} placeholder="Name"
                    disabled={profileResult.loading}
                    onChange={(e) => setRoster((previous) => ({ ...previous, search: e.target.value }))}
                    className="min-w-0 w-full bg-transparent py-2 text-sm text-ink outline-none" />
                </span>
              </label>
              {profileResult.loading ? (
                <p role="status" className="py-4 text-xs text-ink-muted">Loading attendee names…</p>
              ) : (
                <>
                  {profileResult.missing.length > 0 && (
                    <p className="mt-2 text-xs text-ink-muted">
                      Some profiles are unavailable.{" "}
                      <button type="button" onClick={profileResult.retry}
                        className="font-semibold text-terracotta-700 hover:underline">Retry names</button>
                    </p>
                  )}
                  <p aria-live="polite" className="mt-3 text-xs text-ink-muted">{filteredAttendees.length} {search ? "matching " : ""}attendees</p>
                  {filteredAttendees.length === 0 ? (
                    <p className="py-4 text-sm text-ink-muted">No attendees match this search.</p>
                  ) : (
                    <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                      {filteredAttendees.map((attendee) => {
                        const profile = profiles.get(attendee.userId);
                        return (
                          <li key={attendee.userId} className="flex min-w-0 items-center gap-2 rounded-lg border border-border-warm bg-white p-2">
                            <Avatar size="sm" name={profile?.displayName || "Student"} photoURL={profile?.photoURL} />
                            <span className="min-w-0 break-words text-sm font-medium text-ink">{profile?.displayName || "Profile unavailable"}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
