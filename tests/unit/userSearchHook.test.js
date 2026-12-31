import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "./hookTestUtils.js";

const fetchAllUsers = vi.hoisted(() => vi.fn());
vi.mock("../../src/services/userService", () => ({ fetchAllUsers }));
import { useUserSearch } from "../../src/hooks/useUserSearch";

const profiles = [
  { uid: "a", displayName: "Alex Chen", department: "Computer Science", year: "Senior", skills: ["React"] },
  { uid: "b", displayName: "Jordan Taylor", department: "Design", year: "Junior", skills: ["Figma"] },
];
const settle = () => Promise.resolve().then(() => Promise.resolve());

describe("bounded campus student directory", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fetchAllUsers.mockResolvedValue(profiles);
  });

  it("browses without a query and searches the same bounded cohort", async () => {
    vi.useFakeTimers();
    try {
      const hook = renderHook((term) => useUserSearch(term, "apex"), { initialProps: "" });
      await settle();
      expect(hook.result.current.results).toEqual(profiles);
      expect(fetchAllUsers).toHaveBeenCalledExactlyOnceWith(100, { campusId: "apex" });
      hook.rerender("f");
      expect(hook.result.current.results).toEqual([]);
      await vi.advanceTimersByTimeAsync(300);
      expect(hook.result.current.results).toEqual([]);
      hook.rerender("figma");
      expect(hook.result.current.results).toEqual([]);
      await vi.advanceTimersByTimeAsync(300);
      expect(hook.result.current.results).toEqual([profiles[1]]);
      expect(hook.result.current.students).toEqual(profiles);
      hook.rerender("");
      await vi.advanceTimersByTimeAsync(300);
      expect(hook.result.current.results).toEqual(profiles);
      expect(fetchAllUsers).toHaveBeenCalledTimes(1);
      hook.unmount();
    } finally { vi.useRealTimers(); }
  });

  it("never publishes a late result from a prior campus, even A to B to A", async () => {
    let resolveOld;
    let resolveB;
    fetchAllUsers.mockImplementationOnce(() => new Promise((r) => { resolveOld = r; }))
      .mockImplementationOnce(() => new Promise((r) => { resolveB = r; }))
      .mockResolvedValueOnce([profiles[0]]);
    const hook = renderHook((campus) => useUserSearch("", campus), { initialProps: "apex" });
    hook.rerender("st-jude");
    expect(hook.result.current.results).toEqual([]);
    hook.rerender("apex");
    await settle();
    expect(hook.result.current.results).toEqual([profiles[0]]);
    resolveB([profiles[1]]);
    resolveOld(profiles);
    await settle();
    expect(hook.result.current.results).toEqual([profiles[0]]);
    hook.unmount();
  });

  it("recovers from a failed directory request on retry", async () => {
    fetchAllUsers.mockRejectedValueOnce(new Error("Network unavailable"));
    const hook = renderHook(() => useUserSearch("", "apex"));
    await settle();
    expect(hook.result.current.error).toBe("Network unavailable");
    expect(hook.result.current.results).toEqual([]);
    hook.result.current.retry();
    expect(hook.result.current.isLoading).toBe(true);
    await settle();
    expect(hook.result.current.error).toBeNull();
    expect(hook.result.current.results).toEqual(profiles);
    hook.unmount();
  });

  it("keeps legacy profiles search-only", async () => {
    vi.useFakeTimers();
    try {
      const hook = renderHook((term) => useUserSearch(term, null), { initialProps: "" });
      expect(fetchAllUsers).not.toHaveBeenCalled();
      hook.rerender("Design");
      await vi.advanceTimersByTimeAsync(300);
      expect(fetchAllUsers).toHaveBeenCalledExactlyOnceWith(100, { campusId: null });
      expect(hook.result.current.results).toEqual([profiles[1]]);
      hook.unmount();
    } finally { vi.useRealTimers(); }
  });
});
