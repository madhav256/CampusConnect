/**
 * Event discovery card: photographic banner, calendar/date block, context and
 * status, and an explicit details affordance. All displayed information comes
 * from the loaded event/RSVP data; cards do not perform capacity or RSVP queries.
 */
import { Link } from "react-router-dom";
import { ArrowUpRight, Calendar, MapPin, Clock3 } from "lucide-react";
import Card from "../ui/Card";
import EventCategoryBadge from "./EventCategoryBadge";
import EventStatusBadge from "./EventStatusBadge";
import RsvpStatusBadge from "./RsvpStatusBadge";
import { getRsvpDisplayState } from "../../data/eventRsvps.js";
import { EVENT_STATUSES } from "../../constants.js";

function getEventDate(value) {
  if (!value) return null;
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function formatStartTime(start, end) {
  if (!start) return "Time TBA";
  const formatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric", minute: "2-digit",
  });
  const startTime = formatter.format(start);
  // Keep a cross-day event's end date on its detail page rather than suggesting
  // that its end time is on the same day.
  if (!end || end.toDateString() !== start.toDateString()) return startTime;
  return `${startTime} – ${formatter.format(end)}`;
}

export default function EventCard({ event, isGoing = false, "data-testid": testId }) {
  if (!event) return null;

  const isCancelled =
    event.status === EVENT_STATUSES.CANCELLED || event.status === "cancelled";
  const start = getEventDate(event.startAt);
  const end = getEventDate(event.endAt);
  const dateLabel = start
    ? new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(start)
    : "Date TBA";
  const timeLabel = formatStartTime(start, end);
  const dateStamp = start && (
    <span
      aria-hidden="true"
      className="flex w-12 shrink-0 flex-col items-center rounded-xl border border-terracotta-100 bg-surface px-1 py-1.5 text-terracotta-800 shadow-xs"
    >
      <span className="text-[10px] font-semibold uppercase tracking-widest">
        {new Intl.DateTimeFormat("en-US", { month: "short" }).format(start)}
      </span>
      <span className="font-serif text-2xl leading-none font-bold">{start.getDate()}</span>
    </span>
  );

  return (
    <Link
      to={`/events/${event.id}`}
      data-testid={testId || `event-card-${event.id}`}
      aria-label={`View event details for ${event.title}`}
      className="group block h-full min-w-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
    >
      <Card
        padding="none"
        className={`flex h-full min-w-0 flex-col overflow-hidden transition duration-150 group-hover:border-terracotta-200 group-hover:shadow-sm ${isCancelled ? "border-rose-200/60 bg-stone-50/50" : ""}`}
      >
        {event.imageURL && (
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-paper-warm">
            <img
              src={event.imageURL}
              alt={event.title || "Event banner"}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.025] motion-reduce:transition-none"
              loading="lazy"
              decoding="async"
            />
            {dateStamp && <div className="absolute left-3 top-3">{dateStamp}</div>}
          </div>
        )}

        <div className="flex flex-1 flex-col p-4 sm:p-5">
          <div
            data-testid="event-card-date"
            className={`mb-3 flex min-w-0 items-center gap-3 ${event.imageURL ? "" : "rounded-xl border border-border-warm bg-paper p-2.5"}`}
          >
            {!event.imageURL && (dateStamp || <Calendar className="h-5 w-5 shrink-0 text-terracotta-600" aria-hidden="true" />)}
            {start ? (
              <time dateTime={start.toISOString()} className="min-w-0">
                <span className="block break-words text-sm font-semibold text-terracotta-800">{dateLabel}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                  <Clock3 className="h-3.5 w-3.5 shrink-0 text-terracotta-600/70" aria-hidden="true" />
                  {timeLabel}
                </span>
              </time>
            ) : (
              <span className="text-sm font-medium text-ink-muted">{dateLabel}</span>
            )}
          </div>

          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <EventCategoryBadge category={event.category} />
            <EventStatusBadge event={event} />
            {isGoing && (
              <span data-testid="event-card-going-badge" className="inline-flex">
                <RsvpStatusBadge state={getRsvpDisplayState(event, isGoing)} />
              </span>
            )}
          </div>

          <h3
            data-testid="event-card-title"
            className={`font-serif text-lg font-bold tracking-tight leading-snug text-ink line-clamp-2 break-words transition ${isCancelled ? "line-through text-stone-500" : "group-hover:text-terracotta-700"}`}
          >
            {event.title || "Untitled Event"}
          </h3>
          {event.organizerName && (
            <p data-testid="event-card-organizer" className="mt-1.5 line-clamp-2 break-words text-xs font-medium leading-relaxed text-ink-muted">
              Hosted by <span className="font-semibold text-stone-700">{event.organizerName}</span>
            </p>
          )}
          {event.description && (
            <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">
              {event.description}
            </p>
          )}

          <div className="mt-auto pt-4">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-3 border-t border-border-warm pt-3">
              {event.location && (
                <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-ink-muted" data-testid="event-card-location" title={event.location}>
                  <MapPin className="h-4 w-4 shrink-0 text-terracotta-600/80" aria-hidden="true" />
                  <span className="truncate">{event.location}</span>
                </div>
              )}
              <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-terracotta-700 transition group-hover:text-terracotta-800">
                Details
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
