import { beforeEach, describe, it, expect, vi } from "vitest";
import { renderHook, act } from "./hookTestUtils.js";

const mocks = vi.hoisted(() => ({
  uid: "alice",
  subscribe: vi.fn(),
  fetch: vi.fn(),
  mark: vi.fn(),
  batch: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("../../src/hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.uid ? { uid: mocks.uid } : null }) }));
vi.mock("../../src/hooks/useUserProfile", () => ({
  useUserProfile: () => ({ profile: { notificationPreferences: { eventRsvps: false } }, loading: false }),
}));
vi.mock("../../src/services/notificationService", () => ({
  subscribeToNotifications: mocks.subscribe,
  fetchOlderNotifications: mocks.fetch,
  compareNotificationsForFeed: (a,b) => b.createdAt - a.createdAt,
  markNotificationAsRead: mocks.mark,
  markAllNotificationsAsRead: mocks.batch,
  deleteNotification: mocks.remove,
}));
import { useNotifications } from "../../src/hooks/useNotifications";
const item = (id, createdAt, type = "connection_accepted") => ({ id, createdAt, type, isRead: false });
const page = (items, cursorKey, hasMore = true) => ({items, cursor: {id: cursorKey}, cursorKey, hasMore});
const emit = (value) => act(() => mocks.subscribe.mock.calls.at(-1)[1](value.items, value));

describe("Notification history pagination", () => {
  beforeEach(() => {
    mocks.uid = "alice";
    vi.resetAllMocks();
    mocks.subscribe.mockReturnValue(vi.fn());
  });

  it("loads older pages, filters preferences, and only marks loaded visible items", async () => {
    const h = renderHook(() => useNotifications({paginate:true}));
    const live = item("new", 10);
    const old = item("old", 2);
    emit(page([live], "live"));
    mocks.fetch.mockResolvedValue(page([old, item("muted", 1, "event_rsvp"), live], "old", false));
    await h.result.current.loadMore();
    expect(mocks.fetch).toHaveBeenCalledWith("alice", {id:"live"});
    expect(h.result.current.notifications.map((n) => n.id)).toEqual(["new", "old"]);
    expect(h.result.current.hasMore).toBe(false);
    mocks.batch.mockResolvedValue(undefined);
    await h.result.current.markAllAsRead();
    expect(mocks.batch).toHaveBeenCalledWith("alice", ["new", "old"]);
    expect(h.result.current.notifications.find((n) => n.id === "old").isRead).toBe(true);
    h.unmount();
  });

  it("drops stale history responses when the live boundary moves", async () => {
    const h = renderHook(() => useNotifications({paginate:true}));
    emit(page([item("one", 3)], "one"));
    let resolve;
    mocks.fetch.mockImplementation(() => new Promise((r) => { resolve = r; }));
    const inFlight = h.result.current.loadMore();
    expect(h.result.current.isLoadingMore).toBe(true);
    emit(page([item("two", 4)], "two"));
    resolve(page([item("stale", 1)], "stale", false));
    await inFlight;
    expect(h.result.current.notifications.map((n) => n.id)).toEqual(["two"]);
    expect(h.result.current.resetHistory).toBe(true);
    expect(h.result.current.hasMore).toBe(true);
    h.unmount();
  });

  it("ignores late fetches after account change and retries cursor errors", async () => {
    const h = renderHook(() => useNotifications({paginate:true}));
    emit(page([item("alice", 3)], "alice"));
    let resolve;
    mocks.fetch.mockImplementation(() => new Promise((r) => { resolve = r; }));
    const old = h.result.current.loadMore();
    mocks.uid = "bob";
    h.rerender();
    expect(h.result.current.notifications).toEqual([]);
    emit(page([item("bob", 3)], "bob"));
    resolve(page([item("private", 1)], "private", false));
    await old;
    mocks.fetch.mockRejectedValueOnce(new Error("offline"));
    await h.result.current.loadMore();
    expect(h.result.current.pageError).toContain("Try again");
    mocks.fetch.mockResolvedValueOnce(page([item("older", 1)], "older", false));
    await h.result.current.loadMore();
    expect(h.result.current.notifications.map((n) => n.id)).toEqual(["bob", "older"]);
    expect(h.result.current.pageError).toBeNull();
    await h.result.current.markAsRead("older");
    expect(h.result.current.notifications[1].isRead).toBe(true);
    act(() => h.result.current.forgetNotification("older"));
    expect(h.result.current.notifications.map((n) => n.id)).toEqual(["bob"]);
    h.unmount();
  });
});
