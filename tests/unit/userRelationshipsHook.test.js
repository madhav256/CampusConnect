import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "./hookTestUtils.js";
const mocks = vi.hoisted(() => ({ useAuth: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() }));
vi.mock("../../src/hooks/useAuth", () => ({ useAuth: mocks.useAuth }));
vi.mock("../../src/services/connectionService", () => ({ subscribeToUserRelationships: mocks.subscribe }));
import { useUserRelationships } from "../../src/hooks/useUserRelationships";

const doc = (id, senderId, receiverId, status) => ({ id, senderId, receiverId, status });

describe("relationship stream scoping", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.useAuth.mockReturnValue({ user: { uid: "alice" } });
    mocks.subscribe.mockReturnValue(mocks.unsubscribe);
  });

  it("partitions accepted, incoming and sent requests from one stream", () => {
    const h = renderHook(useUserRelationships);
    expect(h.result.current.isLoading).toBe(true);
    const accepted = doc("a", "alice", "bob", "accepted");
    const incoming = doc("b", "carol", "alice", "pending");
    const sent = doc("c", "alice", "dave", "pending");
    mocks.subscribe.mock.calls[0][1]([accepted, incoming, sent]);
    expect(h.result.current.connections).toEqual([accepted]);
    expect(h.result.current.incomingRequests).toEqual([incoming]);
    expect(h.result.current.outgoingRequests).toEqual([sent]);
    expect(h.result.current.isLoading).toBe(false);
    h.unmount();
  });

  it("never shows a prior account's relationships after a switch, including A to B to A", () => {
    const h = renderHook(useUserRelationships);
    const emitA = mocks.subscribe.mock.calls[0][1];
    emitA([doc("a", "alice", "bob", "accepted")]);
    mocks.useAuth.mockReturnValue({ user: { uid: "carol" } });
    h.rerender();
    expect(h.result.current.connections).toEqual([]);
    mocks.useAuth.mockReturnValue({ user: { uid: "alice" } });
    h.rerender();
    emitA([doc("a", "alice", "bob", "accepted")]);
    expect(h.result.current.connections).toEqual([]);
    expect(h.result.current.isLoading).toBe(true);
    mocks.subscribe.mock.calls.at(-1)[1]([doc("b", "alice", "dave", "accepted")]);
    expect(h.result.current.connections.map((item) => item.id)).toEqual(["b"]);
    h.unmount();
  });

  it("clears stale results on failure and supports retry", () => {
    const h = renderHook(useUserRelationships);
    const [, emit, fail] = mocks.subscribe.mock.calls[0];
    emit([doc("a", "alice", "bob", "accepted")]);
    fail(new Error("permission denied"));
    expect(h.result.current.connections).toEqual([]);
    expect(h.result.current.error).toMatch(/failed/i);
    h.result.current.retry();
    expect(h.result.current.isLoading).toBe(true);
    emit([doc("a", "alice", "bob", "accepted")]);
    expect(h.result.current.connections).toEqual([]);
    mocks.subscribe.mock.calls.at(-1)[1]([]);
    expect(h.result.current.error).toBeNull();
    h.unmount();
  });
});
