/**
 * Milestone 20 — Unit 20.4: Event Discovery UI & Navigation
 *
 * Reusable filter bar component for Event discovery.
 * Supports temporal tabs (Upcoming / Past Events), category pills (All + 8 locked categories),
 * and community filter dropdown.
 */

import { EVENT_CATEGORIES } from "../../constants.js";

const EVENT_CATEGORY_FILTER_OPTIONS = [
  { id: "all", label: "All Categories" },
  { id: EVENT_CATEGORIES.TECH, label: "Tech" },
  { id: EVENT_CATEGORIES.ACADEMIC, label: "Academic" },
  { id: EVENT_CATEGORIES.CULTURAL, label: "Cultural" },
  { id: EVENT_CATEGORIES.SPORTS, label: "Sports" },
  { id: EVENT_CATEGORIES.CAREER, label: "Career" },
  { id: EVENT_CATEGORIES.WORKSHOP, label: "Workshop" },
  { id: EVENT_CATEGORIES.SOCIAL, label: "Social" },
  { id: EVENT_CATEGORIES.COMPETITION, label: "Competition" },
];

export default function EventFilterBar({
  timeRange = "upcoming",
  onTimeRangeChange,
  selectedCategory = "all",
  onCategoryChange,
  selectedCommunity = "all",
  onCommunityChange,
  communityOptions = [],
  onReset,
  hasActiveFilters = false,
}) {
  return (
    <div
      data-testid="event-filter-bar"
      className="space-y-2.5 rounded-2xl border border-border-warm bg-surface p-2.5 shadow-xs sm:space-y-3 sm:p-4"
    >
      {/* Top Row: Time Range Tabs + Community Filter + Reset */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-2 sm:gap-3 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-end">
        {/* Time Scope Tabs */}
        <div
          role="tablist"
          aria-label="Filter events by time scope"
          className="col-span-2 grid min-w-0 grid-cols-3 rounded-xl border border-border-warm/80 bg-paper-warm p-1 lg:col-span-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={timeRange === "upcoming"}
            data-testid="time-tab-upcoming"
            onClick={() => onTimeRangeChange?.("upcoming")}
            className={`min-w-0 rounded-lg px-1 py-1.5 text-xs font-semibold sm:px-4 sm:py-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${
              timeRange === "upcoming"
                ? "bg-surface text-terracotta-800 shadow-xs"
                : "text-stone-600 hover:text-ink"
            }`}
          >
            Upcoming
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={timeRange === "past"}
            data-testid="time-tab-past"
            onClick={() => onTimeRangeChange?.("past")}
            className={`min-w-0 rounded-lg px-1 py-1.5 text-xs font-semibold sm:px-4 sm:py-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${
              timeRange === "past"
                ? "bg-surface text-terracotta-800 shadow-xs"
                : "text-stone-600 hover:text-ink"
            }`}
          >
            Past Events
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={timeRange === "going"}
            data-testid="time-tab-going"
            onClick={() => onTimeRangeChange?.("going")}
            className={`min-w-0 rounded-lg px-1 py-1.5 text-xs font-semibold sm:px-4 sm:py-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${
              timeRange === "going"
                ? "bg-surface text-terracotta-800 shadow-xs"
                : "text-stone-600 hover:text-ink"
            }`}
          >
            Going
          </button>
        </div>

        {/* On phones/tablets, use a labelled select rather than hiding categories
            behind a horizontally scrolling strip. Desktop keeps the quick pills. */}
        <div className="min-w-0 lg:hidden">
          <label htmlFor="mobile-category-select" className="mb-0.5 block text-xs font-medium text-ink-muted">
            Category
          </label>
          <select id="mobile-category-select" data-testid="mobile-category-select"
            value={selectedCategory}
            onChange={(e) => onCategoryChange?.(e.target.value)}
            className="w-full min-w-0 rounded-xl border border-border-warm bg-surface px-2 py-2 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-terracotta-500/30">
            {EVENT_CATEGORY_FILTER_OPTIONS.map((cat) => <option key={cat.id} value={cat.id}>{cat.label}</option>)}
          </select>
        </div>

        <div className="min-w-0 lg:justify-self-end lg:w-full lg:max-w-72">
          <label htmlFor="community-filter-select" className="mb-0.5 block text-xs font-medium text-ink-muted">
            Community
          </label>
          <select id="community-filter-select" data-testid="community-filter-select"
            value={selectedCommunity}
            onChange={(e) => onCommunityChange?.(e.target.value)}
            aria-label="Filter by sponsoring community"
            disabled={communityOptions.length === 0 && selectedCommunity === "all"}
            className="w-full min-w-0 rounded-xl border border-border-warm bg-surface px-2 py-2 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-terracotta-500/30 disabled:opacity-60">
            <option value="all">All Communities</option>
            {selectedCommunity !== "all" && !communityOptions.some((c) => c.id === selectedCommunity) && (
              <option value={selectedCommunity}>Selected community (no events)</option>
            )}
            {communityOptions.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        {hasActiveFilters && onReset && (
          <button type="button" data-testid="reset-filters-btn" onClick={onReset}
            className="col-span-2 justify-self-end rounded-lg px-1 py-0.5 text-xs sm:py-1.5 font-semibold text-terracotta-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 lg:col-span-1">
            Reset Filters
          </button>
        )}
      </div>

      {/* Bottom Row: Category Filter Pills */}
      <div
        className="hidden flex-wrap items-center gap-1.5 pt-0.5 lg:flex"
        role="tablist"
        aria-label="Filter events by category"
      >
        {EVENT_CATEGORY_FILTER_OPTIONS.map((cat) => {
          const isSelected = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`category-pill-${cat.id}`}
              onClick={() => onCategoryChange?.(cat.id)}
              className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 ${
                isSelected
                  ? "bg-terracotta-600 text-white shadow-xs font-semibold"
                  : "bg-surface text-stone-600 border border-border-warm/80 hover:bg-stone-50 hover:text-ink"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
