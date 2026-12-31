import { useEffect, useState, useMemo, useRef } from "react";
import { useAuth } from "./useAuth";
import { useUserProfile } from "./useUserProfile";
import {
  subscribeToNotifications,
  fetchOlderNotifications,
  compareNotificationsForFeed,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
} from "../services/notificationService";

function filterPreferences(items, prefs) {
  return items.filter((n) => {
    const key = {
      connection_request: "connectionRequests",
      connection_accepted: "connectionAccepted",
      event_rsvp: "eventRsvps",
      event_cancelled: "eventCancellations",
      event_waitlist_offer: "eventWaitlistOffers",
    }[n.type];
    return !key || prefs?.[key] !== false;
  });
}

const initialState = { scope: null, head: [], older: [], cursor: null, cursorKey: null,
  generation: 0, headHasMore: false, hasMore: false, error: null, pageError: null, loadingMore: false, resetHistory: false };

export function useNotifications({ paginate = false } = {}) {
  const { user: authUser } = useAuth();
  const currentUid = authUser?.uid;
  const { profile, loading: profileLoading } = useUserProfile(currentUid);
  const [state, setState] = useState(initialState);
  const [action, setAction] = useState(null);
  const requests = useRef(null);
  const batchRequest = useRef(null);
  const activeScope = useRef(null);

  useEffect(() => {
    if (!currentUid) return;
    const scope = { uid: currentUid, paginate };
    activeScope.current = scope;
    let active = true;
    const unsubscribe = subscribeToNotifications(
      currentUid,
      (items, page) => {
        if (!active) return;
        setState((previous) => {
          const sameScope = previous.scope === scope;
          const changedBoundary = !sameScope || previous.cursorKey !== (page?.cursorKey ?? null) || previous.headHasMore !== (page?.hasMore ?? false);
          if (changedBoundary) {
            return { ...initialState, scope, head: items,
              cursor: page?.cursor ?? null, cursorKey: page?.cursorKey ?? null,
              generation: previous.generation + 1, headHasMore: page?.hasMore ?? false, hasMore: page?.hasMore ?? false,
              resetHistory: sameScope && (previous.older.length > 0 || previous.loadingMore),
            };
          }
          return { ...previous, head: items, error: null };
        });
      },
      () => {
        if (!active) return;
        setState((previous) => ({
          ...(previous.scope === scope ? previous : initialState),
          scope, error: "Failed to load notifications.",
        }));
      },
      { paginate }
    );

    return () => {
      active = false;
      activeScope.current = null;
      unsubscribe();
    };
  }, [currentUid, paginate]);

  const isCurrent = state.scope?.uid === currentUid && state.scope?.paginate === paginate;
  const view = isCurrent ? state : initialState;
  const notifications = useMemo(() => {
    // Prefer live records over snapshots in the unlikely event of overlap.
    const merged = new Map(view.older.map((item) => [item.id, item]));
    view.head.forEach((item) => merged.set(item.id, item));
    return filterPreferences([...merged.values()].sort(compareNotificationsForFeed), profile?.notificationPreferences);
  }, [view.older, view.head, profile?.notificationPreferences]);
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const actionState = action?.scope === view.scope ? action : null;

  const patchOlder = (scope, transform) => {
    setState((previous) => previous.scope === scope
      ? { ...previous, older: transform(previous.older) }
      : previous);
  };

  async function loadMore() {
    if (!paginate || !view.scope || !view.hasMore || !view.cursor) return;
    const { scope, generation, cursor } = view;
    if (requests.current?.scope === scope && requests.current?.generation === generation) return;
    const request = { scope, generation };
    requests.current = request;
    const apply = (update) => setState((previous) =>
      previous.scope === scope && previous.generation === generation ? update(previous) : previous);
    apply((previous) => ({ ...previous, loadingMore: true, pageError: null, resetHistory: false }));
    try {
      const page = await fetchOlderNotifications(currentUid, cursor);
      apply((previous) => ({ ...previous, older: [...previous.older, ...page.items],
        cursor: page.cursor, hasMore: page.hasMore, loadingMore: false }));
    } catch {
      apply((previous) => ({ ...previous, loadingMore: false, pageError: "Could not load older notifications. Try again." }));
    } finally {
      if (requests.current === request) requests.current = null;
    }
  }

  async function handleMarkAsRead(notificationId) {
    const scope = view.scope;
    if (!scope || !notificationId || batchRequest.current === scope) return;
    setAction(null);
    try {
      await markNotificationAsRead(currentUid, notificationId);
      patchOlder(scope, (items) => items.map((n) => n.id === notificationId ? { ...n, isRead: true } : n));
    } catch {
      setAction({ scope, error: "Could not mark the notification as read." });
    }
  }

  async function handleMarkAllAsRead() {
    const scope = view.scope;
    if (!scope || batchRequest.current === scope) return;
    const ids = notifications.filter((n) => !n.isRead).map((n) => n.id);
    if (!ids.length) return;
    batchRequest.current = scope;
    setAction({ scope, isMarkingAll: true });
    try {
      // Firestore batches are finite; only mark loaded, preference-visible items.
      for (let i = 0; i < ids.length && activeScope.current === scope; i += 400) {
        const chunk = ids.slice(i, i + 400);
        await markAllNotificationsAsRead(currentUid, chunk);
        const readIds = new Set(chunk);
        patchOlder(scope, (items) => items.map((n) => readIds.has(n.id) ? { ...n, isRead: true } : n));
      }
      if (activeScope.current === scope) setAction(null);
    } catch {
      if (activeScope.current === scope) setAction({ scope, error: "Some notifications could not be marked as read. Try again." });
    } finally {
      if (batchRequest.current === scope) batchRequest.current = null;
    }
  }

  function forgetNotification(notificationId) {
    if (view.scope) patchOlder(view.scope, (items) => items.filter((n) => n.id !== notificationId));
  }

  async function handleDeleteNotification(notificationId) {
    const scope = view.scope;
    if (!scope || !notificationId || batchRequest.current === scope) return;
    setAction(null);
    try {
      await deleteNotification(currentUid, notificationId);
      patchOlder(scope, (items) => items.filter((n) => n.id !== notificationId));
    } catch {
      setAction({ scope, error: "Could not delete the notification." });
    }
  }

  return {
    notifications,
    unreadCount,
    isLoading: Boolean(currentUid) && (!isCurrent || profileLoading),
    error: view.error,
    pageError: view.pageError,
    actionError: actionState?.error,
    isMarkingAll: Boolean(actionState?.isMarkingAll),
    hasMore: view.hasMore,
    isLoadingMore: view.loadingMore,
    resetHistory: view.resetHistory,
    loadMore,
    markAsRead: handleMarkAsRead,
    markAllAsRead: handleMarkAllAsRead,
    deleteNotificationItem: handleDeleteNotification,
    forgetNotification,
  };
}
