import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "./hookTestUtils.js";

const fetchUserById = vi.hoisted(() => vi.fn());
vi.mock("../../src/services/userService.js", () => ({ fetchUserById }));

import {
  attachCommunityMemberProfiles,
  loadCommunityMemberProfiles,
  selectCommunityProfileMembers,
} from "../../src/services/communityMemberProfileService.js";
import { useCommunityMemberProfiles } from "../../src/hooks/useCommunityMemberProfiles.js";

const member = (userId, status = "active", campusId = "apex") => ({
  id: `club_${userId}`, userId, campusId, role: "member", status,
});
const profile = (displayName, campusId = "apex") => ({
  displayName, campusId, photoURL: null, role: "admin", email: "private@example.test",
});
const settle = async () => { await new Promise((resolve) => setTimeout(resolve, 0)); };

describe("Community member profile presentation", () => {
  beforeEach(() => fetchUserById.mockReset());

  it("loads only active preview rows for ordinary members, all rows for moderators", () => {
    const roster = [member("removed", "removed"), ...Array.from({ length: 10 }, (_, i) => member(`u${i}`))];
    expect(selectCommunityProfileMembers(roster, false).map((m) => m.userId)).toEqual(["u0", "u1", "u2", "u3", "u4", "u5"]);
    expect(selectCommunityProfileMembers(roster, true)).toEqual(roster);
  });

  it("enriches public display fields without overriding authoritative membership", async () => {
    fetchUserById.mockResolvedValue(profile("Jordan Taylor"));
    const roster = [member("u1")];
    const result = await loadCommunityMemberProfiles(roster, new Map());
    expect(attachCommunityMemberProfiles(roster, result)).toEqual([{ ...roster[0], displayName: "Jordan Taylor", photoURL: null }]);
    expect(roster[0]).not.toHaveProperty("displayName");
  });

  it("keeps other-campus, missing or failed profiles as unhydrated membership rows", async () => {
    fetchUserById.mockResolvedValueOnce(profile("Other tenant", "other"))
      .mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("Unavailable"));
    const roster = [member("u1"), member("u2"), member("u3")];
    const result = await loadCommunityMemberProfiles(roster, new Map());
    expect(attachCommunityMemberProfiles(roster, result)).toEqual(roster);
  });

  it("deduplicates lookups across roster updates and retries failed profiles", async () => {
    fetchUserById.mockResolvedValueOnce(profile("Jordan")).mockRejectedValueOnce(new Error("Offline"));
    const cache = new Map();
    const roster = [member("u1"), member("u2"), member("u1")];
    await loadCommunityMemberProfiles(roster, cache);
    expect(fetchUserById).toHaveBeenCalledTimes(2);
    fetchUserById.mockResolvedValueOnce(profile("Alex"));
    const result = await loadCommunityMemberProfiles(roster, cache);
    expect(fetchUserById).toHaveBeenCalledTimes(3);
    expect(attachCommunityMemberProfiles(roster, result)[1].displayName).toBe("Alex");
  });

  it("stops further reads when the view becomes stale", async () => {
    let current = true;
    fetchUserById.mockImplementation(async () => { current = false; return profile("Name"); });
    const roster = Array.from({ length: 20 }, (_, i) => member(`u${i}`));
    await loadCommunityMemberProfiles(roster, new Map(), () => current);
    expect(fetchUserById).toHaveBeenCalledTimes(8);
  });

  it("ignores late profile results after the viewer or community changes", async () => {
    let resolveOld;
    fetchUserById.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce(profile("New viewer"));
    const roster = [member("u1")];
    const { result, rerender, unmount } = renderHook(
      (scope) => useCommunityMemberProfiles(roster, scope, false), { initialProps: "old" }
    );
    await settle();
    rerender("new");
    expect(result.current[0].displayName).toBeUndefined();
    await settle();
    expect(result.current[0].displayName).toBe("New viewer");
    resolveOld(profile("Old viewer"));
    await settle();
    expect(result.current[0].displayName).toBe("New viewer");
    unmount();
  });
});
