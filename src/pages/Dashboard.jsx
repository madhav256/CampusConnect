import { Link } from "react-router-dom";
import { CalendarDays, ChevronRight, Network, Search, Users } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useOptionalCampus } from "../hooks/useCampus";
import Navbar from "../components/layout/Navbar";
import PageContainer from "../components/layout/PageContainer";
import Feed from "../components/feed/Feed";

const CAMPUS_SHORTCUTS = [
  { to: "/discover", label: "Find classmates", compactLabel: "Students", description: "Meet students with shared interests", Icon: Search },
  { to: "/communities", label: "Communities", compactLabel: "Groups", description: "Explore campus groups", Icon: Users },
  { to: "/events", label: "Campus events", compactLabel: "Events", description: "Find workshops and meetups", Icon: CalendarDays },
  { to: "/connections", label: "Connections", compactLabel: "Network", description: "Manage your campus network", Icon: Network },
];

function CampusShortcuts() {
  return (
    <nav aria-label="Campus shortcuts" className="rounded-2xl border border-border-warm bg-surface p-2 shadow-xs lg:sticky lg:top-22 lg:self-start lg:p-4">
      <div className="hidden px-1 pb-3 lg:block">
        <h2 className="font-serif text-lg font-semibold tracking-tight text-ink">Explore campus</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">Get involved beyond your feed.</p>
      </div>
      <div className="grid grid-cols-4 gap-1 lg:grid-cols-1 lg:gap-1.5">
        {CAMPUS_SHORTCUTS.map(({ to, label, compactLabel, description, Icon }) => (
          <Link key={to} to={to} aria-label={`${compactLabel}: ${label}`}
            className="group flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2.5 text-ink transition hover:bg-stone-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 lg:flex-row lg:justify-start lg:gap-3 lg:p-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-terracotta-200/60 bg-terracotta-50/80 text-terracotta-700 lg:h-10 lg:w-10">
              <Icon className="h-4 w-4 lg:h-5 lg:w-5" aria-hidden="true" />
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

export default function Dashboard() {
  const { user } = useAuth();
  const campusContext = useOptionalCampus();
  const campus = campusContext?.campus || null;
  // AuthContext maps Firebase displayName to name, which may fall back to an email.
  const displayName = (user?.displayName || user?.name || "").trim();
  const firstName = displayName && !displayName.includes("@") ? displayName.split(/\s+/)[0] : "Student";

  return (
    <div className="min-h-screen bg-paper text-ink">
      <Navbar />

      <PageContainer>
        <div className="mb-5 sm:mb-7">
          <h1 className="break-words font-serif text-3xl font-bold tracking-tight text-ink">
            Welcome back, {firstName}!
          </h1>
          <p className="mt-1 text-ink-muted">
            {campus
              ? `Here's what's happening at ${campus.name} today.`
              : "Here's what's happening on campus today."}
          </p>
        </div>

        <div className="grid min-w-0 gap-5 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-6">
          <CampusShortcuts />
          <section aria-labelledby="campus-feed-heading" className="mx-auto w-full min-w-0 max-w-2xl">
            <h2 id="campus-feed-heading" className="mb-3 font-serif text-xl font-semibold tracking-tight text-ink">Campus feed</h2>
            <Feed />
          </section>
        </div>
      </PageContainer>
    </div>
  );
}
