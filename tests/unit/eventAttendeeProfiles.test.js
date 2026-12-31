import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "./hookTestUtils.js";
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("../../src/services/userService.js", () => ({fetchUserById: mocks.fetch}));
import { useEventAttendeeProfiles } from "../../src/hooks/useEventAttendeeProfiles.js";

const attendees = (...ids) => ids.map(userId => ({ userId }));
const profile = (name, campusId = "apex") => ({ displayName: name, campusId });
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

describe("event attendee profile hydration", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("reuses pending reads when RSVP snapshots change, and only exposes current profiles", async () => {
    let resolve;
    mocks.fetch.mockImplementation((id) => id === "a" ? new Promise(r => {resolve = r;}) : Promise.resolve(profile("Blair")));
    const h = renderHook(items => useEventAttendeeProfiles(items, "viewer/apex/event", "apex", 8),
      { initialProps: attendees("a") });
    await settle();
    h.rerender(attendees("a", "b"));
    await settle();
    resolve(profile("Alex"));
    await settle();
    expect(h.result.current.profiles.get("a").displayName).toBe("Alex");
    expect(h.result.current.profiles.get("b").displayName).toBe("Blair");
    expect(mocks.fetch.mock.calls.filter(([uid]) => uid === "a")).toHaveLength(1);
    expect(h.result.current.loading).toBe(false);
    h.unmount();
  });

  it("resets profile cache across viewer/campus/event scope changes and ignores late resolutions", async () => {
    let resolve;
    mocks.fetch.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    mocks.fetch.mockResolvedValueOnce(profile("New profile", "other"));
    const h = renderHook(({ scope, campus }) => useEventAttendeeProfiles(attendees("a"), scope, campus, 8),
      { initialProps: { scope: "viewer/apex/event", campus: "apex" } });
    await settle();
    h.rerender({scope: "other/other/event", campus: "other"});
    expect(h.result.current.profiles.size).toBe(0);
    await settle();
    resolve(profile("Old profile"));
    await settle();
    expect(h.result.current.profiles.get("a").displayName).toBe("New profile");
    h.unmount();
  });

  it("rejects mismatched campus profiles, permits retry, and never fetches beyond selected limit", async () => {
    mocks.fetch.mockResolvedValueOnce(profile("Wrong campus", "other"));
    mocks.fetch.mockResolvedValueOnce(profile("Blair"));
    mocks.fetch.mockResolvedValueOnce(profile("Alex"));
    const h = renderHook(() => useEventAttendeeProfiles(attendees("a", "b", "c"), "viewer/apex/event", "apex", 2));
    await settle();
    expect(h.result.current.missing).toEqual(["a"]);
    expect(h.result.current.profiles.has("a")).toBe(false);
    h.result.current.retry();
    await settle();
    expect(h.result.current.profiles.get("a").displayName).toBe("Alex");
    expect(mocks.fetch.mock.calls.map(([uid]) => uid)).toEqual(["a","b","a"]);
    h.unmount();
  });

  it("does not load any profile when scope is unavailable", async () => {
    const h = renderHook(() => useEventAttendeeProfiles(attendees("a"), null, "apex", 8));
    await settle();
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(h.result.current.loading).toBe(false);
    h.unmount();
  });
});
