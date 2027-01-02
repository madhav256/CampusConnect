import { Link } from "react-router-dom";
import { MessageSquare, AlertCircle, Search, X, Inbox } from "lucide-react";
import ConversationItem from "./ConversationItem";
import EmptyState from "../ui/EmptyState";
import { filterConversations } from "./messagePresentation";

/**
 * Renders the list of active conversations with loading skeletons and empty states.
 *
 * @param {{
 *   conversations: Array<object>,
 *   currentUid: string,
 *   activeConversationId?: string|null,
 *   isLoading?: boolean,
 *   error?: string|null,
 * }} props
 */
export default function ConversationList({
  conversations = [],
  currentUid,
  activeConversationId = null,
  isLoading = false,
  error = null,
  query = "",
  onQueryChange = () => {},
  unreadOnly = false,
  onUnreadOnlyChange = () => {},
}) {
  const unreadThreads = conversations.filter((conversation) => conversation.unreadCount?.[currentUid] > 0).length;
  const filtering = query.trim().length > 0 || unreadOnly;
  const matches = filterConversations(conversations, currentUid, query, unreadOnly);
  const selected = conversations.find((conversation) => conversation.id === activeConversationId);
  // Keep the open thread in the desktop sidebar even if it no longer matches
  // (e.g. opening an unread conversation immediately marks it as read).
  const pinned = selected && !matches.some((conversation) => conversation.id === selected.id);
  const visible = pinned ? [selected, ...matches] : matches;
  function clearFilters() {
    onQueryChange("");
    onUnreadOnlyChange(false);
  }
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-surface">
      {/* List Header */}
      <div className="shrink-0 space-y-4 border-b border-border-warm bg-surface px-3 pt-4 pb-3 sm:px-5 sm:pt-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-serif text-2xl font-bold tracking-tight text-ink">
              Messages
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              {conversations.length} {conversations.length === 1 ? "thread" : "threads"}
            </p>
          </div>
          {unreadThreads > 0 && (
            <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-terracotta-200 bg-terracotta-50 px-2.5 py-1 text-[11px] font-semibold text-terracotta-800">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-terracotta-600" />
              {unreadThreads} unread
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border-warm bg-paper px-3 py-2.5 focus-within:border-terracotta-500 focus-within:ring-2 focus-within:ring-terracotta-500/20">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search conversations"
            placeholder="Search names or recent messages"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            className="w-full min-w-0 bg-transparent text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button type="button" aria-label="Clear conversation search" onClick={() => onQueryChange("")}
              className="shrink-0 rounded-md p-1 text-ink-muted hover:bg-stone-100 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {[
            { label: "All", active: !unreadOnly, filter: false },
            { label: "Unread", active: unreadOnly, filter: true },
          ].map(({ label, active, filter }) => (
            <button key={label} type="button" aria-pressed={active} onClick={() => onUnreadOnlyChange(filter)}
              className={`inline-flex min-h-9 items-center justify-center rounded-full px-4 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${active ? "bg-terracotta-600 text-white" : "bg-paper-warm text-ink-muted hover:bg-stone-100 hover:text-ink"}`}>
              {label}
            </button>
          ))}
        </div>
        {filtering && (
          <p className="text-xs text-ink-muted" aria-live="polite">
            {matches.length} {matches.length === 1 ? "match" : "matches"}{pinned ? " · Open conversation kept visible" : ""}
          </p>
        )}
      </div>

      {/* Error state */}
      {error && (
        <div className="p-4">
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="divide-y divide-border-warm/60">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5 animate-pulse">
              <div className="h-12 w-12 shrink-0 rounded-full bg-stone-200" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-1/3 rounded bg-stone-200" />
                <div className="h-3 w-3/4 rounded bg-stone-100" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && conversations.length === 0 && (
        <div className="flex flex-1 items-center justify-center p-4">
          <EmptyState
            compact
            icon={MessageSquare}
            title="No conversations yet"
            description="Connect with other students in Discover to start messaging."
            action={
              <Link
                to="/discover"
                className="inline-flex items-center justify-center rounded-xl bg-terracotta-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-terracotta-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
              >
                Explore Discover
              </Link>
            }
          />
        </div>
      )}

      {/* Conversation Items */}
      {!isLoading && visible.length > 0 && (
        <div className="flex-1 min-h-0 overflow-y-auto space-y-1 px-2 py-2 sm:px-3">
          {visible.map((conv) => (
            <ConversationItem
              key={conv.id}
              conversation={conv}
              currentUid={currentUid}
              isActive={conv.id === activeConversationId}
            />
          ))}
        </div>
      )}
      {!isLoading && !error && conversations.length > 0 && visible.length === 0 && (
        <div className="flex flex-1 min-h-0 items-center justify-center overflow-y-auto px-4 pb-6">
          <EmptyState compact icon={Inbox}
            title={query.trim() ? "No matching conversations" : "You're all caught up"}
            description={query.trim() ? "Try another name or a word from a recent message." : "No unread conversations in your inbox."}
            action={<button type="button" onClick={clearFilters}
              className="rounded-xl border border-border-warm bg-surface px-4 py-2 text-xs font-semibold text-terracotta-700 hover:border-terracotta-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
              Show all conversations
            </button>}
          />
        </div>
      )}
    </div>
  );
}
