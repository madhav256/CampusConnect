import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  collection: vi.fn((_db, path) => path),
  query: vi.fn((path, ...constraints) => ({ path, constraints })),
  where: vi.fn((field, op, value) => ({ field, op, value })),
  getCountFromServer: vi.fn(),
}));
vi.mock("firebase/firestore", () => mocks);
vi.mock("../../src/firebase/config", () => ({ db: {}, isFirebaseConfigured: true }));
import { getCommunityCounts } from "../../src/services/communityCountService.js";

const snap = (count) => ({ data: () => ({ count }) });

describe("Read-time community counts", () => {
  beforeEach(() => vi.clearAllMocks());
  it("counts active memberships and posts with explicit tenant and community equality filters", async () => {
    mocks.getCountFromServer.mockResolvedValueOnce(snap(2)).mockResolvedValueOnce(snap(7));
    expect(await getCommunityCounts("apex", "club")).toEqual({ memberCount: 2, postCount: 7 });
    const scope = [{ field: "campusId", op: "==", value: "apex" }, { field: "communityId", op: "==", value: "club" }];
    expect(mocks.getCountFromServer).toHaveBeenNthCalledWith(1, { path: "communityMembers", constraints: [...scope, { field: "status", op: "==", value: "active" }] });
    expect(mocks.getCountFromServer).toHaveBeenNthCalledWith(2, { path: "posts", constraints: scope });
  });
  it("distinguishes true zero from a denied count and preserves a successful sibling", async () => {
    mocks.getCountFromServer.mockResolvedValueOnce(snap(0)).mockRejectedValueOnce(new Error("permission-denied"));
    expect(await getCommunityCounts("apex", "club")).toEqual({ memberCount: 0, postCount: null });
  });
  it("rejects incomplete query scope before reading", async () => {
    expect(await getCommunityCounts(null, "club")).toEqual({ memberCount: null, postCount: null });
    expect(await getCommunityCounts("apex", "")).toEqual({ memberCount: null, postCount: null });
    expect(mocks.getCountFromServer).not.toHaveBeenCalled();
  });
});
