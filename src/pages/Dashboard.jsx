import { Link } from "react-router-dom";
import {
  ArrowUpRight, Bell, CalendarDays, ChevronDown, ChevronRight, CircleCheck,
  MessageCircle, Network, Search, Users,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useOptionalCampus } from "../hooks/useCampus";
import { useEvents } from "../hooks/useEvents";
import { useMyRsvps } from "../hooks/useMyRsvps";
import { useUserRelationships } from "../hooks/useUserRelationships";
import { getEventTemporalState } from "../data/events";
import Navbar from "../components/layout/Navbar";
import PageContainer from "../components/layout/PageContainer";
import Feed from "../components/feed/Feed";

const CAMPUS_SHORTCUTS = [
  { to: "/discover", label: "Find classmates", compactLabel: "Students", description: "Meet students with shared interests", Icon: Search },
  { to: "/communities", label: "Communities", compactLabel: "Groups", description: "Explore campus groups", Icon: Users },
  { to: "/events", label: "Campus events", compactLabel: "Events", description: "Find workshops and meetups", Icon: CalendarDays },
  { to: "/connections", label: "Connections", compactLabel: "Network", description: "Manage your campus network", Icon: Network },
];

// The extra dashboard panels use local portfolio records only. The normal Firebase
// dashboard keeps its existing feed/navbar reads and offers shortcut links instead.
const UPCOMING_EVENTS = { timeRange: "upcoming", status: "published", visibility: "campus_public" };
const PORTFOLIO_RSVP_OPTIONS = { limit: 200 };

const formatMonth = new Intl.DateTimeFormat("en-US", { month: "short" });
const formatTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const formatDay = new Intl.DateTimeFormat("en-US", { weekday: "short" });

const panelClass = "rounded-2xl border border-border-warm bg-surface p-4 shadow-xs";
const textLinkClass =
  "inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-terracotta-700 underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500";

function CampusShortcuts() {
  return (
    <nav aria-label="Campus shortcuts" className={`${panelClass} !p-2 lg:!p-4`}>
      <div className="hidden px-1 pb-2 lg:block">
        <h2 className="font-serif text-lg font-semibold tracking-tight text-ink">Explore campus</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">Get involved beyond your feed.</p>
      </div>
      <div className="grid grid-cols-4 gap-1 lg:grid-cols-1 lg:gap-0.5">
        {CAMPUS_SHORTCUTS.map(({ to, label, compactLabel, description, Icon }) => (
          <Link key={to} to={to} aria-label={`${compactLabel}: ${label}`}
            className="group flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2.5 text-ink transition hover:bg-paper-warm focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 lg:flex-row lg:justify-start lg:gap-3 lg:p-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-terracotta-200/60 bg-terracotta-50/80 text-terracotta-700 lg:h-9 lg:w-9">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-center text-[11px] font-medium leading-tight lg:hidden">{compactLabel}</span>
            <span className="hidden min-w-0 flex-1 lg:block">
              <span className="block text-sm font-semibold group-hover:text-terracotta-700">{label}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{description}</span>
            </span>
            <ChevronRight className="hidden h-4 w-4 shrink-0 text-stone-400 lg:block" aria-hidden="true" />
          </Link>
        ))}
      </div>
    </nav>
  );
}

function UpcomingPanel({ events, eventIds, isLoading, error }) {
  return (
    <section aria-label="Upcoming campus events" className={panelClass}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-serif text-lg font-semibold tracking-tight">Coming up</h2>
        <Link to="/events" className={textLinkClass}>All events <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
      </div>
      {isLoading ? (
        <p className="text-xs text-ink-muted" role="status">Loading campus events…</p>
      ) : error ? (
        <p className="text-xs leading-relaxed text-ink-muted">Could not load the next events. Visit Events to try again.</p>
      ) : events.length === 0 ? (
        <p className="text-xs leading-relaxed text-ink-muted">No upcoming public events on campus right now.</p>
      ) : (
        <ul className="divide-y divide-border-warm">
          {events.slice(0, 2).map((event) => (
            <li key={event.id} className="py-2.5 first:pt-0 last:pb-0">
              <Link to={`/events/${event.id}`}
                data-testid="dashboard-upcoming-event"
                className="group flex min-w-0 items-start gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
                <div aria-hidden="true" className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-terracotta-200/70 bg-terracotta-50 text-terracotta-800">
                  <span className="text-[10px] font-semibold uppercase leading-none">{formatMonth.format(event.startAt)}</span>
                  <span className="mt-1 font-serif text-xl font-bold leading-none">{event.startAt.getDate()}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold leading-snug group-hover:text-terracotta-700">{event.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {formatDay.format(event.startAt)} · {formatTime.format(event.startAt)}
                    {eventIds.has(event.id) && <span className="ml-1.5 inline-flex items-center gap-1 whitespace-nowrap font-semibold text-emerald-700"><CircleCheck className="h-3 w-3" aria-hidden="true" />Going</span>}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ActivityPanel({ connections, incoming, upcomingRsvps, relationshipLoading, relationshipError, rsvpLoading, rsvpError, portfolio }) {
  return (
    <section aria-label="Your campus activity" className={panelClass}>
      <h2 className="mb-1 font-serif text-lg font-semibold tracking-tight">Your activity</h2>
      <p className="mb-3 text-xs text-ink-muted">Stay in touch with your campus.</p>
      {portfolio && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          <Link to="/connections" className="rounded-xl border border-border-warm bg-paper p-2.5 transition hover:border-terracotta-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
            <span className="block font-serif text-2xl font-bold leading-none text-ink" data-testid="dashboard-connection-count">
              {relationshipLoading || relationshipError ? "—" : connections}
            </span>
            <span className="mt-1 block text-xs leading-snug text-ink-muted">Connections</span>
          </Link>
          <Link to="/events" className="rounded-xl border border-border-warm bg-paper p-2.5 transition hover:border-terracotta-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
            <span className="block font-serif text-2xl font-bold leading-none text-ink" data-testid="dashboard-rsvp-count">
              {rsvpLoading || rsvpError ? "—" : upcomingRsvps}
            </span>
            <span className="mt-1 block text-xs leading-snug text-ink-muted">Upcoming RSVPs</span>
          </Link>
        </div>
      )}
      {portfolio && !relationshipLoading && !relationshipError && incoming > 0 && (
        <Link to="/connections" className="mb-2 flex items-center gap-2 rounded-lg bg-terracotta-50 p-2.5 text-xs font-semibold text-terracotta-800 transition hover:bg-terracotta-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
          <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{incoming} incoming {incoming === 1 ? "request" : "requests"}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Link>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Link to="/messages" className="flex min-w-0 items-center gap-1.5 rounded-md px-1 py-2 text-xs font-medium text-ink-muted hover:text-terracotta-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> Messages
        </Link>
        <Link to="/notifications" className="flex min-w-0 items-center gap-1.5 rounded-md px-1 py-2 text-xs font-medium text-ink-muted hover:text-terracotta-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
          <Bell className="h-4 w-4 shrink-0" aria-hidden="true" /> Notifications
        </Link>
      </div>
    </section>
  );
}

function SidebarSnapshot({ children }) {
  return (
    <>
      <div className="hidden space-y-4 lg:block" data-testid="dashboard-snapshot-desktop">{children}</div>
      <details className="group rounded-2xl border border-border-warm bg-surface shadow-xs lg:hidden" data-testid="dashboard-snapshot-mobile">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl px-3.5 py-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 [&::-webkit-details-marker]:hidden">
          <CalendarDays className="h-4 w-4 shrink-0 text-terracotta-700" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">Campus snapshot</span>
            <span className="block text-xs text-ink-muted">Upcoming events and your activity</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted transition group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="grid gap-2 border-t border-border-warm bg-paper/60 p-2 sm:grid-cols-2">{children}</div>
      </details>
    </>
  );
}

function PortfolioSnapshot() {
  const { events, isLoading: eventsLoading, error: eventsError } = useEvents(UPCOMING_EVENTS);
  const { eventIds, isLoading: rsvpLoading, error: rsvpError } = useMyRsvps(PORTFOLIO_RSVP_OPTIONS);
  const { connections, incomingRequests, isLoading: relationshipLoading, error: relationshipError } = useUserRelationships();

  const now = new Date();
  const upcoming = events.filter(event => event.startAt && getEventTemporalState(event, now) === "upcoming");
  const upcomingRsvps = upcoming.filter(event => eventIds.has(event.id)).length;
  const safeEventIds = !rsvpLoading && !rsvpError ? eventIds : new Set();

  return (
    <SidebarSnapshot>
      <UpcomingPanel events={upcoming} eventIds={safeEventIds} isLoading={eventsLoading} error={eventsError} />
      <ActivityPanel portfolio
        connections={connections.length}
        incoming={incomingRequests.length}
        upcomingRsvps={upcomingRsvps}
        relationshipLoading={relationshipLoading}
        relationshipError={relationshipError}
        rsvpLoading={rsvpLoading || eventsLoading}
        rsvpError={rsvpError || eventsError}
      />
    </SidebarSnapshot>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const campusContext = useOptionalCampus();
  const campus = campusContext?.campus || null;
  // AuthContext maps Firebase displayName to name, which may fall back to an email.
  const displayName = (user?.displayName || user?.name || "").trim();
  const firstName = displayName && !displayName.includes("@") ? displayName.split(/\s+/)[0] : "Student";
  const dateLabel = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(new Date());

  return (
    <div className="min-h-screen bg-paper text-ink">
      <Navbar />

      <PageContainer>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
          <div className="min-w-0">
            <h1 className="break-words font-serif text-3xl font-bold tracking-tight text-ink">
              Welcome back, {firstName}!
            </h1>
            <p className="mt-1 text-ink-muted">
              {campus
                ? `Here's what's happening at ${campus.name} today.`
                : "Here's what's happening on campus today."}
            </p>
          </div>
          <p className="hidden items-center gap-2 rounded-full border border-border-warm bg-surface px-3 py-2 text-xs font-medium text-ink-muted sm:flex">
            <CalendarDays className="h-4 w-4 text-terracotta-700" aria-hidden="true" />{dateLabel}
          </p>
        </div>

        <div className="grid min-w-0 gap-5 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-6">
          <aside className="min-w-0 space-y-3 lg:space-y-4" aria-label="Campus overview">
            <CampusShortcuts />
            {import.meta.env.MODE === "portfolio" ? (
              <PortfolioSnapshot key={`${user?.uid || ""}:${campusContext?.campusId || ""}`} />
            ) : (
              <div className="hidden lg:block"><ActivityPanel /></div>
            )}
          </aside>
          <section aria-labelledby="campus-feed-heading" className="mx-auto w-full min-w-0 max-w-2xl">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="campus-feed-heading" className="font-serif text-xl font-semibold tracking-tight text-ink">Campus feed</h2>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" /> Latest updates
              </span>
            </div>
            <Feed />
          </section>
        </div>
      </PageContainer>
    </div>
  );
}
