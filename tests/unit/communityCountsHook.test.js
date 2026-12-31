import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "./hookTestUtils.js";
const get = vi.hoisted(() => vi.fn());
vi.mock("../../src/services/communityCountService.js", () => ({
  getCommunityCounts: get,
  communityCountKey: (c) => JSON.stringify([c?.campusId, c?.id]),
  UNAVAILABLE_COMMUNITY_COUNTS: { memberCount: null, postCount: null },
}));
import { useCommunityCounts } from "../../src/hooks/useCommunityCounts.js";
const club = { campusId: "apex", id: "club" };
const counts = { memberCount: 2, postCount: 1 };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("Community count view scope", () => {
  beforeEach(() => get.mockReset());
  it("does not use stale seeded counts, duplicate requests, or refetch for a new object with the same scope", async () => {
    get.mockResolvedValue(counts);
    const { result, rerender, unmount } = renderHook((communities) => useCommunityCounts(communities, "viewer"), { initialProps: [club, club] });
    expect(result.current.statsFor(club).memberCount).toBeNull();
    await settle();
    expect(result.current.statsFor(club)).toEqual(counts);
    rerender([{ ...club }]);
    await settle();
    expect(get).toHaveBeenCalledTimes(1);
    act(() => result.current.refresh());
    await settle();
    expect(get).toHaveBeenCalledTimes(2);
    unmount();
  });
  it("ignores stale results on viewer changes and does not query signed-out users", async () => {
    let old;
    get.mockImplementationOnce(() => new Promise((resolve) => { old = resolve; })).mockResolvedValueOnce({ memberCount: 8, postCount: 9 });
    const { result, rerender, unmount } = renderHook((viewer) => useCommunityCounts([club], viewer), { initialProps: "old" });
    rerender("new");
    await settle();
    expect(result.current.statsFor(club).memberCount).toBe(8);
    old(counts);
    await settle();
    expect(result.current.statsFor(club).memberCount).toBe(8);
    rerender(null);
    expect(result.current.statsFor(club).memberCount).toBeNull();
    expect(get).toHaveBeenCalledTimes(2);
    unmount();
  });
});
