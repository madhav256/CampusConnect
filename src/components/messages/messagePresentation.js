// Pure presentation helpers. All filtering is limited to already-loaded
// conversations; this module does not request data or infer user presence.
export function getConversationDisplayName(conversation, currentUid) {
  const peerUid = conversation.participants?.find((uid) => uid !== currentUid);
  return conversation.participantProfiles?.[peerUid]?.displayName || "CampusConnect Student";
}

export function filterConversations(conversations, currentUid, query = "", unreadOnly = false) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return conversations.filter((conversation) => {
    if (unreadOnly && !(conversation.unreadCount?.[currentUid] > 0)) return false;
    const name = getConversationDisplayName(conversation, currentUid);
    const message = conversation.lastMessage;
    const snippet = message?.content || "";
    const haystack = `${name} ${message?.senderId === currentUid ? "You: " : ""}${snippet}`.toLocaleLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function toMessageDate(timestamp) {
  if (!timestamp) return null;
  const date = timestamp?.toDate
    ? timestamp.toDate()
    : timestamp instanceof Date
      ? timestamp
      : new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Calendar dates use the viewer's local timezone, not UTC, so messages sent
// just after local midnight form a separate day even across DST changes.
export function messageDayKey(timestamp) {
  const date = toMessageDate(timestamp);
  if (!date) return "unknown-date";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function formatMessageDay(timestamp, now = new Date()) {
  const date = toMessageDate(timestamp);
  if (!date) return "Date unavailable";
  if (messageDayKey(date) === messageDayKey(now)) return "Today";
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (messageDayKey(date) === messageDayKey(yesterday)) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "long",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

export function formatMessageTime(timestamp) {
  return toMessageDate(timestamp)?.toLocaleTimeString([], {
    hour: "numeric", minute: "2-digit",
  }) || "";
}
