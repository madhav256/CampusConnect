/**
 * Milestone 20 — Unit 20.4: Event Discovery UI & Navigation
 *
 * Card component for displaying an event in discovery feeds and grids.
 * Shows banner, category badge, temporal/cancelled status, title, organizer,
 * date/time, and venue location.
 */

import { Link } from "react-router-dom";
import { Calendar, MapPin } from "lucide-react";
import Card from "../ui/Card";
import EventCategoryBadge from "./EventCategoryBadge";
import EventStatusBadge from "./EventStatusBadge";
import RsvpStatusBadge from "./RsvpStatusBadge";
import { getRsvpDisplayState } from "../../data/eventRsvps.js";
import { EVENT_STATUSES } from "../../constants.js";

function getEventDate(startAt) {
  if (!startAt) return null;
  const start = startAt.toDate ? startAt.toDate() : new Date(startAt);
  return Number.isFinite(start.getTime()) ? start : null;
}

function formatEventDate(start) {
  if (!start) return "Date TBA";
  const dateStr = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
  }).format(start);
  const timeStr = new Intl.DateTimeFormat("en-US", {
    hour: "numeric", minute: "2-digit",
  }).format(start);
  return `${dateStr} • ${timeStr}`;
}

export default function EventCard({
  event,
  isGoing = false,
  "data-testid": testId,
}) {
  if (!event) return null;

  const isCancelled =
    event.status === EVENT_STATUSES.CANCELLED || event.status === "cancelled";
  const start = getEventDate(event.startAt);
  const formattedDate = formatEventDate(start);

  return (
    <Link
      to={`/events/${event.id}`}
      data-testid={testId || `event-card-${event.id}`}
      aria-label={`View event details for ${event.title}`}
      className="group block h-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
    >
      <Card
        padding="sm"
        className={`flex h-full flex-col justify-between sm:p-5 transition duration-150 group-hover:border-stone-300 group-hover:shadow-sm ${
          isCancelled ? "opacity-90 border-rose-200/60 bg-stone-50/50" : ""
        }`}
      >
        <div>
          {/* Banner image or compact calendar header */}
          {event.imageURL ? (
            <div className="relative mb-4 h-36 w-full overflow-hidden rounded-xl bg-stone-100">
              <img
                src={event.imageURL}
                alt={event.title || "Event banner"}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                loading="lazy"
              />
            </div>
          ) : (
            <div className="mb-3 flex items-center gap-3 rounded-xl border border-border-warm/60 bg-gradient-to-br from-terracotta-50/80 via-surface to-stone-100 p-2.5"
              data-testid="event-card-date">
              {start ? (
                <time dateTime={start.toISOString()} className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className="flex w-12 shrink-0 flex-col items-center rounded-lg border border-terracotta-200/60 bg-surface py-1 text-terracotta-700 shadow-xs">
                    <span className="text-[10px] font-semibold uppercase tracking-wider">{new Intl.DateTimeFormat("en-US", { month: "short" }).format(start)}</span>
                    <span className="font-serif text-2xl font-bold leading-tight">{start.getDate()}</span>
                  </span>
                  <span aria-hidden="true" className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(start)} · {start.getFullYear()}</span>
                    <span className="block text-xs text-ink-muted">{new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(start)}</span>
                  </span>
                  <span className="sr-only">{formattedDate}</span>
                </time>
              ) : (
                <span className="flex items-center gap-2 text-sm text-ink-muted"><Calendar className="h-5 w-5 text-terracotta-600" aria-hidden="true" />{formattedDate}</span>
              )}
            </div>
          )}

          {/* Badges Row */}
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <EventCategoryBadge category={event.category} />
            <EventStatusBadge event={event} />
            {isGoing && (
              <span data-testid="event-card-going-badge" className="inline-flex">
                <RsvpStatusBadge state={getRsvpDisplayState(event, isGoing)} />
              </span>
            )}
          </div>

          {/* Title */}
          <h3
            data-testid="event-card-title"
            className={`font-serif text-lg font-bold tracking-tight text-ink line-clamp-2 transition ${
              isCancelled
                ? "line-through text-stone-500"
                : "group-hover:text-terracotta-700"
            }`}
          >
            {event.title || "Untitled Event"}
          </h3>

          {/* Organizer */}
          {event.organizerName && (
            <p
              data-testid="event-card-organizer"
              className="mt-1 break-words text-xs font-medium leading-relaxed text-ink-muted"
            >
              Organized by{" "}
              <span className="text-stone-700 font-semibold">
                {event.organizerName}
              </span>
            </p>
          )}

          {/* Description snippet */}
          {event.description && (
            <p className="mt-2 text-xs text-ink-muted line-clamp-2 leading-relaxed">
              {event.description}
            </p>
          )}
        </div>

        {/* The date is already visible above when there is no banner. */}
        {(event.imageURL || event.location) && (
          <div className="mt-4 space-y-1.5 border-t border-border-warm/60 pt-3 text-xs text-ink-muted">
            {event.imageURL && (
              <div className="flex items-center gap-2" data-testid="event-card-date">
                <Calendar className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
                <span className="truncate">{formattedDate}</span>
              </div>
            )}
            {event.location && (
              <div className="flex items-center gap-2" data-testid="event-card-location">
                <MapPin className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
                <span className="truncate">{event.location}</span>
              </div>
            )}
          </div>
        )}
      </Card>
    </Link>
  );
}
