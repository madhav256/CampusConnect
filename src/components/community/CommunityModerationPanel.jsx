/**
 * Milestone 19 — Unit 19.8: Community Moderation & Management
 *
 * Compact role-aware moderation interface for community moderators and admins.
 * Backed by authoritative Firestore security rules on communityMembers.
 */

import { useRef, useState } from "react";
import {
  Shield,
  ShieldAlert,
  UserCheck,
  UserX,
  AlertCircle,
  CheckCircle2,
  Search,
} from "lucide-react";
import Card from "../ui/Card";
import Button from "../ui/Button";
import Avatar from "../ui/Avatar";
import {
  COMMUNITY_MEMBER_ROLES,
  COMMUNITY_MEMBER_STATUSES,
} from "../../constants.js";

const PAGE_SIZE = 12;
const displayMemberName = (member) => member?.displayName || "CampusConnect Student";

export default function CommunityModerationPanel({
  community,
  members = [],
  isModerator = false,
  isAdmin = false,
  isLoading = false,
  rosterError = null,
  onRetry,
  onUpdateRole,
  onUpdateStatus,
}) {
  const [actionInProgress, setActionInProgress] = useState(null); // userId being updated
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const actionLock = useRef(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Authority Gate: Only active moderators and admins can view or interact
  if (!isModerator) {
    return null;
  }

  const memberName = (uid) => displayMemberName(members.find((member) => member.userId === uid));

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredMembers = members.filter((member) =>
    (!normalizedSearch || (member.displayName || "").toLocaleLowerCase().includes(normalizedSearch)) &&
    (roleFilter === "all" || (member.role || "member") === roleFilter) &&
    (statusFilter === "all" || (member.status || "active") === statusFilter)
  );
  const visibleMembers = filteredMembers.slice(0, visibleLimit);
  const isFiltered = Boolean(search || roleFilter !== "all" || statusFilter !== "all");
  const resetFilters = () => {
    setSearch(""); setRoleFilter("all"); setStatusFilter("all"); setVisibleLimit(PAGE_SIZE);
  };

  const handleRoleChange = async (targetUserId, newRole) => {
    if (!onUpdateRole || actionLock.current || isLoading || rosterError) return;
    actionLock.current = true;
    setError(null);
    setSuccessMessage(null);
    setActionInProgress(targetUserId);

    try {
      await onUpdateRole(targetUserId, newRole);
      setSuccessMessage(
        `Successfully updated role to ${newRole} for ${memberName(targetUserId)}.`
      );
    } catch (err) {
      console.error("Moderation role update failed:", err);
      setError(err?.message || "Failed to update member role.");
    } finally {
      actionLock.current = false;
      setActionInProgress(null);
    }
  };

  const handleStatusChange = async (targetUserId, newStatus) => {
    if (!onUpdateStatus || actionLock.current || isLoading || rosterError) return;
    actionLock.current = true;
    setError(null);
    setSuccessMessage(null);
    setActionInProgress(targetUserId);

    try {
      await onUpdateStatus(targetUserId, newStatus);
      setSuccessMessage(
        `Successfully updated status to ${newStatus} for ${memberName(targetUserId)}.`
      );
    } catch (err) {
      console.error("Moderation status update failed:", err);
      setError(err?.message || "Failed to update member status.");
    } finally {
      actionLock.current = false;
      setActionInProgress(null);
    }
  };

  return (
    <Card
      data-testid="community-moderation-panel"
      padding="none"
      className="mb-8 border border-amber-200 bg-amber-50/30 p-4 shadow-xs sm:p-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/60 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
            {isAdmin ? (
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Shield className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h2 className="font-serif text-lg font-bold tracking-tight text-ink">
              Community Moderation
            </h2>
            <p className="text-xs text-ink-muted">
              {isAdmin ? "Admin Controls" : "Moderator Controls"} for{" "}
              {community?.name || "this community"}
            </p>
          </div>
        </div>

        <span
          data-testid="moderation-role-badge"
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${
            isAdmin
              ? "bg-terracotta-100 text-terracotta-800"
              : "bg-blue-100 text-blue-800"
          }`}
        >
          {isAdmin ? "Admin" : "Moderator"}
        </span>
      </div>

      {/* Feedback alerts */}
      {error && (
        <div
          data-testid="moderation-error"
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div
          data-testid="moderation-success"
          role="status"
          className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Filter the existing roster locally; no extra subscriptions or reads. */}
      {isLoading ? (
        <p role="status" className="py-6 text-center text-sm text-ink-muted">Loading members…</p>
      ) : rosterError ? (
        <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <p>Unable to load the member list.</p>
          {onRetry && <Button className="mt-3" variant="outline" onClick={onRetry}>Retry member list</Button>}
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <label className="col-span-2 block min-w-0 text-xs font-medium text-ink-muted sm:col-span-1">
              Search members
              <span className="mt-1 flex items-center gap-2 rounded-lg border border-border-warm bg-white px-3 focus-within:ring-2 focus-within:ring-terracotta-500">
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                <input type="search" value={search} placeholder="Name"
                  onChange={(e) => { setSearch(e.target.value); setVisibleLimit(PAGE_SIZE); }}
                  className="min-w-0 w-full bg-transparent py-2.5 text-sm text-ink outline-none" />
              </span>
            </label>
            <label className="block min-w-0 text-xs font-medium text-ink-muted">
              Role
              <select aria-label="Role" value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setVisibleLimit(PAGE_SIZE); }}
                className="mt-1 block w-full rounded-lg border border-border-warm bg-white px-3 py-2.5 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
                <option value="all">All roles</option>
                <option value="admin">Admin</option>
                <option value="moderator">Moderator</option>
                <option value="member">Member</option>
              </select>
            </label>
            <label className="block min-w-0 text-xs font-medium text-ink-muted">
              Status
              <select aria-label="Status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setVisibleLimit(PAGE_SIZE); }}
                className="mt-1 block w-full rounded-lg border border-border-warm bg-white px-3 py-2.5 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="removed">Removed</option>
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <p aria-live="polite">Showing {visibleMembers.length} of {filteredMembers.length} {isFiltered ? "matching " : ""}members</p>
            {isFiltered && <button type="button" onClick={resetFilters} className="font-semibold text-terracotta-700 hover:underline">Clear filters</button>}
          </div>
          <div className="mt-3">
            {members.length === 0 ? (
              <p
                data-testid="moderation-empty"
                className="py-6 text-center text-xs text-ink-muted"
              >
                No members in this community.
              </p>
            ) : filteredMembers.length === 0 ? (
              <p data-testid="moderation-no-matches" className="py-6 text-center text-sm text-ink-muted">No members match these filters.</p>
            ) : (
              <table role="table" aria-label="Community members" className="block w-full text-left text-xs md:table">
                <thead role="rowgroup" className="sr-only md:not-sr-only">
                  <tr role="row" className="border-b border-border-warm/60 text-stone-500">
                    <th role="columnheader" className="pb-2 font-medium">Member</th>
                    <th role="columnheader" className="pb-2 font-medium">Role</th>
                    <th role="columnheader" className="pb-2 font-medium">Status</th>
                    <th role="columnheader" className="pb-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="block divide-y divide-border-warm/40 md:table-row-group">
                  {visibleMembers.map((m) => {
                    const isTargetAdmin = m.role === COMMUNITY_MEMBER_ROLES.ADMIN;
                    const isTargetMod =
                      m.role === COMMUNITY_MEMBER_ROLES.MODERATOR;
                    const isTargetMember =
                      m.role === COMMUNITY_MEMBER_ROLES.MEMBER ||
                      (!isTargetAdmin && !isTargetMod);
                    const isActive =
                      m.status === COMMUNITY_MEMBER_STATUSES.ACTIVE;
                    const isRemoved =
                      m.status === COMMUNITY_MEMBER_STATUSES.REMOVED;
                    const isPending = actionInProgress === m.userId;
                    const isBusy = actionInProgress !== null;

                    return (
                      <tr
                        key={m.id || m.userId}
                        role="row"
                        data-testid={`moderation-member-row-${m.userId}`}
                        className="grid grid-cols-2 gap-x-2 gap-y-1 py-3 hover:bg-amber-100/30 md:table-row md:py-0"
                      >
                        {/* Public profile display; mutations still use the membership UID. */}
                        <td role="cell" className="col-span-2 min-w-0 font-medium text-ink md:py-2.5">
                          <div className="flex items-center gap-2">
                            <Avatar name={displayMemberName(m)} photoURL={m.photoURL} size="sm" />
                            <span className="min-w-0 break-words" data-testid={`moderation-member-name-${m.userId}`}>{displayMemberName(m)}</span>
                          </div>
                        </td>

                        {/* Role Badge */}
                        <td role="cell" className="min-w-0 md:px-1 md:py-2.5">
                          <span
                            data-testid={`member-role-badge-${m.userId}`}
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${
                              isTargetAdmin
                                ? "bg-terracotta-100 text-terracotta-800"
                                : isTargetMod
                                ? "bg-amber-100 text-amber-800"
                                : "bg-stone-100 text-stone-700"
                            }`}
                          >
                            {m.role || "member"}
                          </span>
                        </td>

                        {/* Status Badge */}
                        <td role="cell" className="min-w-0 md:px-1 md:py-2.5">
                          <span
                            data-testid={`member-status-badge-${m.userId}`}
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${
                              isActive
                                ? "bg-emerald-100 text-emerald-800"
                                : isRemoved
                                ? "bg-rose-100 text-rose-800"
                                : "bg-stone-100 text-stone-600"
                            }`}
                          >
                            {m.status || "active"}
                          </span>
                        </td>

                        {/* Actions Column */}
                        <td role="cell" className="col-span-2 min-w-0 md:py-2.5 md:text-right">
                          <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
                            {/* Admin Role Actions */}
                            {isAdmin && isTargetMember && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                data-testid={`promote-moderator-${m.userId}`}
                                onClick={() =>
                                  handleRoleChange(
                                    m.userId,
                                    COMMUNITY_MEMBER_ROLES.MODERATOR
                                  )
                                }
                                className="h-9 px-3 text-xs md:h-7 md:px-2 md:text-[11px] border-amber-300 bg-white hover:bg-amber-50"
                                title="Promote to Moderator"
                              >
                                {isPending ? "Updating…" : "Promote to Mod"}
                              </Button>
                            )}

                            {isAdmin && isTargetMod && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isBusy}
                                data-testid={`demote-member-${m.userId}`}
                                onClick={() =>
                                  handleRoleChange(
                                    m.userId,
                                    COMMUNITY_MEMBER_ROLES.MEMBER
                                  )
                                }
                                className="h-9 px-3 text-xs md:h-7 md:px-2 md:text-[11px] border-stone-300 bg-white hover:bg-stone-50"
                                title="Demote to Member"
                              >
                                {isPending ? "Updating…" : "Demote to Member"}
                              </Button>
                            )}

                            {/* Status Actions: Allowed for Admin, or Moderator on regular members */}
                            {(isAdmin || (!isAdmin && isModerator && isTargetMember)) &&
                              !isTargetAdmin && (
                                <>
                                  {isActive ? (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      data-testid={`remove-member-${m.userId}`}
                                      onClick={() =>
                                        handleStatusChange(
                                          m.userId,
                                          COMMUNITY_MEMBER_STATUSES.REMOVED
                                        )
                                      }
                                      className="inline-flex h-9 items-center gap-1 rounded-lg md:h-7 border border-rose-200 bg-white px-3 text-xs font-medium md:px-2 md:text-[11px] text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                                      title="Remove Member"
                                    >
                                      <UserX className="h-3 w-3" aria-hidden="true" />
                                      <span>{isPending ? "Updating…" : "Remove"}</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      data-testid={`restore-member-${m.userId}`}
                                      onClick={() =>
                                        handleStatusChange(
                                          m.userId,
                                          COMMUNITY_MEMBER_STATUSES.ACTIVE
                                        )
                                      }
                                      className="inline-flex h-9 items-center gap-1 rounded-lg md:h-7 border border-emerald-200 bg-white px-3 text-xs font-medium md:px-2 md:text-[11px] text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                                      title={isRemoved ? "Restore Member" : "Approve Member"}
                                    >
                                      <UserCheck className="h-3 w-3" aria-hidden="true" />
                                      <span>{isPending ? "Updating…" : isRemoved ? "Restore" : "Approve"}</span>
                                    </button>
                                  )}
                                </>
                              )}

                            {/* Protected indicator for admin or moderator targeting admin */}
                            {!isAdmin && isModerator && !isTargetMember && (
                              <span className="text-[11px] font-medium text-stone-400">
                                Protected
                              </span>
                            )}

                            {isAdmin && isTargetAdmin && (
                              <span className="text-[11px] font-medium text-stone-400">
                                Admin
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          {visibleMembers.length < filteredMembers.length && (
            <Button variant="outline" className="mt-3 w-full" onClick={() => setVisibleLimit((limit) => limit + PAGE_SIZE)}>
              Show more members
            </Button>
          )}
        </>
      )}
    </Card>
  );
}
