import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "./hookTestUtils.js";
const m = vi.hoisted(() => ({
  auth: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(),
  connect: vi.fn(), cancel: vi.fn(), accept: vi.fn(), decline: vi.fn(), remove: vi.fn(),
}));
vi.mock("../../src/hooks/useAuth", () => ({ useAuth: m.auth }));
vi.mock("../../src/services/connectionService", () => ({
  subscribeToConnectionState: m.subscribe, sendConnectionRequest: m.connect,
  cancelConnectionRequest: m.cancel, acceptConnectionRequest: m.accept,
  rejectConnectionRequest: m.decline, removeConnection: m.remove,
}));
import { useConnectionState } from "../../src/hooks/useConnectionState";

describe("single pair connection state", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.auth.mockReturnValue({ user: { uid: "alice" } });
    m.subscribe.mockReturnValue(m.unsubscribe);
    m.connect.mockResolvedValue(undefined);
  });

  it("ignores stale data after A to B to A target changes", () => {
    const h = renderHook((target) => useConnectionState(target), { initialProps: "bob" });
    const emitBob = m.subscribe.mock.calls[0][2];
    emitBob({ status: "accepted", senderId: "alice", receiverId: "bob" });
    expect(h.result.current.connectionState).toBe("connected");
    h.rerender("carol");
    expect(h.result.current.isConnLoading).toBe(true);
    const emitCarol = m.subscribe.mock.calls.at(-1)[2];
    h.rerender("bob");
    emitBob({ status: "accepted" });
    emitCarol({ status: "accepted" });
    expect(h.result.current.isConnLoading).toBe(true);
    m.subscribe.mock.calls.at(-1)[2](null);
    expect(h.result.current.connectionState).toBe("none");
    expect(h.result.current.isConnLoading).toBe(false);
    h.unmount();
  });

  it("requires successful load and valid action state, and prevents simultaneous sends", async () => {
    let finish;
    m.connect.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const h = renderHook(() => useConnectionState("bob"));
    expect(await h.result.current.handleConnect()).toBe(false);
    m.subscribe.mock.calls[0][2](null);
    const oldHandler = h.result.current.handleConnect;
    const request = oldHandler();
    expect(await oldHandler()).toBe(false);
    expect(m.connect).toHaveBeenCalledExactlyOnceWith("alice", "bob");
    finish();
    expect(await request).toBe(true);
    expect(h.result.current.connectionState).toBe("outgoing_pending");
    expect(await h.result.current.handleConnect()).toBe(false);
    h.unmount();
  });

  it("does not apply an acknowledged previous-pair action to the new target", async () => {
    let finish;
    m.connect.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const h = renderHook((target) => useConnectionState(target), { initialProps: "bob" });
    m.subscribe.mock.calls[0][2](null);
    const request = h.result.current.handleConnect();
    h.rerender("carol");
    m.subscribe.mock.calls.at(-1)[2]({ status: "accepted" });
    finish();
    await request;
    expect(h.result.current.connectionState).toBe("connected");
    expect(h.result.current.isPending).toBe(false);
    h.unmount();
  });

  it("blocks mutations after listener failure and permits retry", async () => {
    const h = renderHook(() => useConnectionState("bob"));
    const [, , emit, fail] = m.subscribe.mock.calls[0];
    fail(new Error("offline"));
    expect(h.result.current.loadError).toMatch(/failed/i);
    expect(await h.result.current.handleConnect()).toBe(false);
    h.result.current.retryConnection();
    expect(h.result.current.isConnLoading).toBe(true);
    emit({ status: "accepted" });
    expect(h.result.current.isConnLoading).toBe(true);
    m.subscribe.mock.calls.at(-1)[2](null);
    expect(h.result.current.loadError).toBeNull();
    expect(await h.result.current.handleConnect()).toBe(true);
    h.unmount();
  });

  it("never subscribes or mutates the viewer's own connection", async () => {
    const h = renderHook(() => useConnectionState("alice"));
    expect(m.subscribe).not.toHaveBeenCalled();
    expect(await h.result.current.handleConnect()).toBe(false);
    h.unmount();
  });
});
