import { describe, expect, it } from "vitest";
import { filterConversations, formatMessageDay, messageDayKey } from "../../src/components/messages/messagePresentation";

const uid = "alice";
const threads = [
  { id: "a", participants: [uid, "b"], participantProfiles: { b: { displayName: "Jordan Taylor" } },
    lastMessage: { senderId: "b", content: "Design sprint tomorrow?" }, unreadCount: { alice: 2 } },
  { id: "c", participants: ["c", uid], participantProfiles: { c: { displayName: "Casey Morgan" } },
    lastMessage: { senderId: uid, content: "Meet at the library" }, unreadCount: { alice: 0 } },
  { id: "d", participants: [uid, "d"], participantProfiles: {}, unreadCount: { d: 9 } },
];

describe("message presentation helpers", () => {
  it("searches peer name and recent snippet case-insensitively without using other participants' unread counts", () => {
    expect(filterConversations(threads, uid, "  JORDAN sprint ").map((item) => item.id)).toEqual(["a"]);
    expect(filterConversations(threads, uid, "library").map((item) => item.id)).toEqual(["c"]);
    expect(filterConversations(threads, uid, "you: library").map((item) => item.id)).toEqual(["c"]);
    expect(filterConversations(threads, uid, "CampusConnect").map((item) => item.id)).toEqual(["d"]);
    expect(filterConversations(threads, uid, "library", true)).toEqual([]);
    expect(filterConversations(threads, uid, "", true).map((item) => item.id)).toEqual(["a"]);
    expect(filterConversations(threads, uid)).toEqual(threads);
  });

  it("uses local calendar date boundaries, preserving date and year across months and DST", () => {
    const beforeMidnight = new Date(2026, 11, 31, 23, 59);
    const afterMidnight = new Date(2027, 0, 1, 0, 5);
    expect(messageDayKey(beforeMidnight)).toBe("2026-12-31");
    expect(messageDayKey({ toDate: () => afterMidnight })).toBe("2027-01-01");
    expect(formatMessageDay(afterMidnight, afterMidnight)).toBe("Today");
    expect(formatMessageDay(beforeMidnight, afterMidnight)).toBe("Yesterday");
    expect(formatMessageDay(new Date(2025, 11, 9), afterMidnight)).toContain("2025");
    expect(formatMessageDay("invalid", afterMidnight)).toBe("Date unavailable");
  });
});
