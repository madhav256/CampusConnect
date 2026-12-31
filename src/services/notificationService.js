import {
  collection,
  doc,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  updateDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";

function requireDb() {
  if (!isFirebaseConfigured || !db) {
    throw new Error(
      "Firestore is not configured. Add your Vite Firebase environment variables and restart the dev server."
    );
  }
  return db;
}

/**
 * Normalizes an optional offer expiration value into a valid Date instance.
 * Returns null when the input is absent or malformed.
 *
 * @param {any} value
 * @returns {Date|null}
 */
function normalizeOfferExpiresAt(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value?.toDate === "function") {
    try {
      const converted = value.toDate();
      return converted instanceof Date && !Number.isNaN(converted.getTime())
        ? converted
        : null;
    } catch {
      return null;
    }
  }
  if (value instanceof Date) {
    return !Number.isNaN(value.getTime()) ? value : null;
  }
  if (typeof value?.toMillis === "function") {
    try {
      const ms = value.toMillis();
      if (typeof ms === "number" && Number.isFinite(ms)) {
        const d = new Date(ms);
        return !Number.isNaN(d.getTime()) ? d : null;
      }
    } catch {
      return null;
    }
    return null;
  }
  if (
    typeof value === "object" &&
    typeof value.seconds === "number" &&
    Number.isFinite(value.seconds)
  ) {
    const d = new Date(value.seconds * 1000);
    return !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const d = new Date(value);
    return !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const d = new Date(value.trim());
    return !Number.isNaN(d.getTime()) ? d : null;
  }
  return null;
}

/**
 * Normalizes a raw Firestore notification document.
 *
 * @param {string} id
 * @param {object} data
 * @returns {object}
 */
export function normalizeNotification(id, data) {
  const safeData = data && typeof data === "object" ? data : {};
  const normalized = {
    id,
    recipientId: safeData.recipientId,
    actorId: safeData.actorId,
    actorName: safeData.actorName || "CampusConnect Student",
    actorAvatar: safeData.actorAvatar || null,
    type: safeData.type, // "connection_request" | "connection_accepted" | "event_rsvp" | "event_cancelled" | "event_waitlist_offer"
    referenceId: safeData.referenceId,
    isRead: Boolean(safeData.isRead),
    createdAt: safeData.createdAt?.toDate ? safeData.createdAt.toDate() : null,
  };

  if (safeData.referenceTitle !== undefined) {
    normalized.referenceTitle = safeData.referenceTitle;
  }
  if (safeData.cycleId !== undefined) {
    normalized.cycleId = safeData.cycleId;
  }
  if (typeof safeData.slotId === "string" && safeData.slotId.trim().length > 0) {
    normalized.slotId = safeData.slotId.trim();
  }
  if (
    typeof safeData.slotSequence === "number" &&
    Number.isInteger(safeData.slotSequence) &&
    safeData.slotSequence > 0
  ) {
    normalized.slotSequence = safeData.slotSequence;
  }
  const normalizedOfferExpiresAt = normalizeOfferExpiresAt(safeData.offerExpiresAt);
  if (normalizedOfferExpiresAt !== null) {
    normalized.offerExpiresAt = normalizedOfferExpiresAt;
  }
  if (safeData.offerAttempt !== undefined) {
    normalized.offerAttempt = safeData.offerAttempt;
  }
  if (safeData.causalOrder !== undefined) {
    normalized.causalOrder = safeData.causalOrder;
  }

  return normalized;
}

export function compareNotificationsForFeed(a, b) {
  const getMillis = (val) => {
    if (!val) return 0;
    if (val instanceof Date) return val.getTime();
    if (typeof val.toMillis === "function") return val.toMillis();
    if (typeof val.toDate === "function") return val.toDate().getTime();
    if (typeof val === "number") return val;
    return Number(val) || 0;
  };
  const timeA = getMillis(a.createdAt);
  const timeB = getMillis(b.createdAt);
  if (timeA !== timeB) return timeB - timeA;
  const attemptA = a.causalOrder?.offerAttempt ?? a.offerAttempt ?? 0;
  const attemptB = b.causalOrder?.offerAttempt ?? b.offerAttempt ?? 0;
  if (attemptA !== attemptB) return attemptB - attemptA;
  const stageA = a.causalOrder?.stageOrder ?? (a.type === "event_waitlist_offer" ? 2 : 1);
  const stageB = b.causalOrder?.stageOrder ?? (b.type === "event_waitlist_offer" ? 2 : 1);
  if (stageA !== stageB) return stageB - stageA;
  return (b.id || "").localeCompare(a.id || "");
}

export const NOTIFICATION_PAGE_SIZE = 30;

function notificationPage(docs) {
  const visible = docs.slice(0, NOTIFICATION_PAGE_SIZE);
  const cursor = visible.at(-1) || null;
  const createdAt = cursor?.data().createdAt;
  // Snapshot cursor retains Firestore's implicit document-ID tie breaker and
  // full timestamp precision even when the presentation sort differs.
  const cursorKey = cursor ? JSON.stringify([cursor.id, createdAt?.seconds, createdAt?.nanoseconds]) : null;
  return {
    items: visible.map((snap) => normalizeNotification(snap.id, snap.data())).sort(compareNotificationsForFeed),
    cursor,
    cursorKey,
    hasMore: docs.length > NOTIFICATION_PAGE_SIZE,
  };
}

/**
 * Subscribes in real-time to the user's 30 most recent notifications.
 *
 * @param {string} userId - Recipient user UID
 * @param {function} callback - Receives array of normalized notification objects
 * @param {function} [onError] - Optional error handler
 * @param {{paginate?: boolean}} [options] - Include one lookahead and raw cursor metadata for history
 * @returns {function} Unsubscribe function
 */
export function subscribeToNotifications(userId, callback, onError, { paginate = false } = {}) {
  if (!userId) {
    callback([]);
    return () => {};
  }

  const firestore = requireDb();
  const notifRef = collection(firestore, "users", userId, "notifications");
  const q = query(notifRef, orderBy("createdAt", "desc"), limit(NOTIFICATION_PAGE_SIZE + (paginate ? 1 : 0)));

  return onSnapshot(
    q,
    (snapshot) => {
      const page = notificationPage(snapshot.docs);
      if (paginate) callback(page.items, page);
      else callback(page.items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        console.error("Error subscribing to notifications:", error);
      }
    }
  );
}

/** Fetch a bounded older page with no persistent history listener. */
export async function fetchOlderNotifications(userId, cursor) {
  if (!userId || !cursor) return notificationPage([]);
  const ref = collection(requireDb(), "users", userId, "notifications");
  const snapshot = await getDocsFromServer(query(
    ref, orderBy("createdAt", "desc"), startAfter(cursor), limit(NOTIFICATION_PAGE_SIZE + 1),
  ));
  return notificationPage(snapshot.docs);
}

/**
 * Marks a single notification as read.
 *
 * @param {string} userId
 * @param {string} notificationId
 */
export async function markNotificationAsRead(userId, notificationId) {
  if (!userId || !notificationId) return;

  const firestore = requireDb();
  const notifRef = doc(firestore, "users", userId, "notifications", notificationId);
  await updateDoc(notifRef, { isRead: true });
}

/**
 * Marks multiple notifications as read in a single batch.
 *
 * @param {string} userId
 * @param {string[]} notificationIds
 */
export async function markAllNotificationsAsRead(userId, notificationIds) {
  if (!userId || !Array.isArray(notificationIds) || notificationIds.length === 0) return;

  const firestore = requireDb();
  const batch = writeBatch(firestore);

  notificationIds.forEach((id) => {
    const notifRef = doc(firestore, "users", userId, "notifications", id);
    batch.update(notifRef, { isRead: true });
  });

  await batch.commit();
}

/**
 * Deletes a notification from the user's inbox.
 *
 * @param {string} userId
 * @param {string} notificationId
 */
export async function deleteNotification(userId, notificationId) {
  if (!userId || !notificationId) return;

  const firestore = requireDb();
  const notifRef = doc(firestore, "users", userId, "notifications", notificationId);
  await deleteDoc(notifRef);
}
