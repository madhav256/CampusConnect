import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Menu, X, Bell, MessageSquare } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useNotifications } from "../../hooks/useNotifications";
import { useConversations } from "../../hooks/useConversations";
import { useOptionalCampus } from "../../hooks/useCampus";
import Avatar from "../ui/Avatar";

const navItems = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/discover", label: "Discover" },
  { to: "/communities", label: "Communities" },
  { to: "/events", label: "Events" },
  { to: "/connections", label: "Connections" },
  { to: "/messages", label: "Messages", hasMessageBadge: true },
  { to: "/notifications", label: "Notifications", hasBadge: true },
  { to: "/settings", label: "Settings" },
  { to: "/profile", label: "Profile" },
];

export default function Navbar() {
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const { totalUnread: messageUnreadCount } = useConversations();
  const campusContext = useOptionalCampus();
  const campus = campusContext?.campus || null;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const getLinkClasses = ({ isActive }) =>
    `inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${
      isActive
        ? "bg-terracotta-50 text-terracotta-800 font-semibold border border-terracotta-200/50"
        : "text-stone-600 hover:bg-stone-100/80 hover:text-ink"
    }`;

  const getMobileLinkClasses = ({ isActive }) =>
    `flex items-center justify-between rounded-xl px-4 py-3 text-base font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${
      isActive
        ? "bg-terracotta-50 text-terracotta-800 font-semibold border border-terracotta-200/50"
        : "text-stone-700 hover:bg-stone-100/80 hover:text-ink"
    }`;

  return (
    <header className="sticky top-0 z-30 flex max-h-dvh flex-col border-b border-border-warm bg-paper/90 backdrop-blur-md">
      {import.meta.env.MODE === "portfolio" && (
        <div className="flex shrink-0 items-center justify-between gap-2 bg-terracotta-50 px-4 py-1 text-xs text-terracotta-800 sm:justify-center sm:gap-3 sm:text-center">
          <span className="min-w-0"><strong>Portfolio demo</strong><span className="hidden sm:inline"> · </span><span className="block sm:inline">Fictional data · Resets on reload</span></span>
          <button type="button" className="min-h-9 shrink-0 rounded-lg px-2 font-semibold underline underline-offset-2 focus-visible:ring-2" onClick={() => window.location.reload()}>Reset demo</button>
        </div>
      )}
      <a
        href="#main-content"
        onClick={import.meta.env.MODE === "portfolio" ? (event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        } : undefined}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-4 focus:z-50 focus:rounded-xl focus:bg-terracotta-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
      >
        Skip to main content
      </a>

      <div className="mx-auto flex w-full max-w-7xl shrink-0 items-center justify-between gap-2 px-4 py-3 sm:px-6">
        {/* Brand Logo & Campus Indicator */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <Link
            to="/dashboard"
            className="flex shrink-0 items-center gap-2 rounded-lg font-serif text-xl sm:text-2xl font-bold tracking-tight text-ink transition hover:text-stone-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
          >
            <span>Campus<span className="font-normal italic text-terracotta-600">Connect</span></span>
          </Link>
          {campus && (
            <span
              id="navbar-campus-badge"
              className="hidden min-w-0 items-center gap-1.5 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700 border border-stone-200/80 shadow-xs min-[375px]:inline-flex sm:px-2.5"
              title={campus.name}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
              <span className="max-w-[64px] truncate min-[430px]:max-w-[100px] sm:max-w-[140px]">{campus.shortName || campus.name}</span>
            </span>
          )}
        </div>



        {/* Desktop Navigation Links */}
        <nav
          className="hidden items-center gap-1 xl:flex"
          aria-label="Main Navigation"
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={getLinkClasses}
            >
              <span>{item.label}</span>
              {item.hasBadge && unreadCount > 0 && (
                <span
                  className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-terracotta-600 px-1.5 py-0.5 text-xs font-semibold text-white"
                  aria-label={`${unreadCount} recent unread notifications`}
                >
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
              {item.hasMessageBadge && messageUnreadCount > 0 && (
                <span
                  className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-terracotta-600 px-1.5 py-0.5 text-xs font-semibold text-white"
                  aria-label={`${messageUnreadCount} unread messages`}
                >
                  {messageUnreadCount > 99 ? "99+" : messageUnreadCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Desktop User Avatar Indicator */}
        <div className="hidden items-center gap-3 xl:flex">
          <Link
            to="/profile"
            className="flex items-center gap-2 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
            title={`Signed in as ${user?.name || user?.email || "Student"}`}
          >
            <Avatar
              name={user?.name || user?.displayName}
              photoURL={user?.photoURL}
              size="sm"
            />
          </Link>
        </div>

        {/* Mobile Message & Notification Badges + Hamburger */}
        <div className="flex shrink-0 items-center gap-1 xl:hidden">
          {messageUnreadCount > 0 && (
            <Link
              to="/messages"
              className="relative p-2 text-stone-600 hover:text-terracotta-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 rounded-lg"
              aria-label={`${messageUnreadCount} unread messages`}
            >
              <MessageSquare className="h-5 w-5" />
              <span className="absolute top-1.5 right-1.5 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-terracotta-400 opacity-75"></span>
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-terracotta-600"></span>
              </span>
            </Link>
          )}

          {unreadCount > 0 && (
            <Link
              to="/notifications"
              className="relative p-2 text-stone-600 hover:text-terracotta-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 rounded-lg"
              aria-label={`${unreadCount} recent unread notifications`}
            >
              <Bell className="h-5 w-5" />
              <span className="absolute top-1.5 right-1.5 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-terracotta-400 opacity-75"></span>
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-terracotta-600"></span>
              </span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-xl p-2 text-stone-600 hover:bg-stone-100 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
            aria-expanded={mobileMenuOpen}
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? (
              <X className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Menu className="h-6 w-6" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer / Dropdown */}
      {mobileMenuOpen && (
        <div className="min-h-0 overflow-y-auto overscroll-contain border-b border-border-warm bg-surface px-4 pt-2 pb-4 shadow-sm xl:hidden animate-slide-down">
          <div className="mb-3 flex items-center gap-3 border-b border-border-warm/60 pb-3">
            <Avatar
              name={user?.name || user?.displayName}
              photoURL={user?.photoURL}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">
                {user?.name || user?.displayName || "Student"}
              </p>
              <p className="truncate text-xs text-ink-muted">{user?.email}</p>
              {campus && (
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
                  <p className="truncate text-xs font-medium text-terracotta-700">
                    {campus.name}
                  </p>
                </div>
              )}
            </div>
          </div>

          <nav className="flex flex-col gap-1" aria-label="Mobile Navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={getMobileLinkClasses}
              >
                <span>{item.label}</span>
                {item.hasBadge && unreadCount > 0 && (
                  <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-terracotta-600 px-2 py-0.5 text-xs font-semibold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
                {item.hasMessageBadge && messageUnreadCount > 0 && (
                  <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-terracotta-600 px-2 py-0.5 text-xs font-semibold text-white">
                    {messageUnreadCount > 99 ? "99+" : messageUnreadCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
