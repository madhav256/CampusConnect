import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "./hookTestUtils.js";

const mocks = vi.hoisted(() => ({
  persistence: vi.fn(),
  subscribe: vi.fn(),
  createProfile: vi.fn(),
}));
vi.mock("../../src/services/authService", () => ({
  configureAuthPersistence: mocks.persistence,
  subscribeToAuthChanges: mocks.subscribe,
  toAuthUser: (user) => user,
  getAuthErrorMessage: (error) => error.message,
  loginWithEmail: vi.fn(),
  logoutUser: vi.fn(),
  sendPasswordReset: vi.fn(),
  signUpWithEmail: vi.fn(),
}));
vi.mock("../../src/services/userService", () => ({ createUserProfile: mocks.createProfile }));
import { AuthProvider } from "../../src/contexts/AuthContext.jsx";
import AuthStartupGate from "../../src/components/AuthStartupGate.jsx";
vi.mock("../../src/hooks/useAuth", () => ({ useAuth: () => gateState }));
let gateState = {};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("Auth startup recovery", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.createProfile.mockResolvedValue(undefined);
  });

  it("surfaces safe startup failure and retries until a session is resolved", async () => {
    mocks.persistence.mockRejectedValueOnce(new Error("Sensitive internal config detail")).mockResolvedValueOnce();
    const unsubscribe = vi.fn();
    mocks.subscribe.mockImplementation((callback) => { callback(null); return unsubscribe; });
    const hook = renderHook(() => AuthProvider({children: null}).props.value);
    expect(hook.result.current.loading).toBe(true);
    await settle();
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.initializationError).toContain("Check your connection");
    expect(hook.result.current.initializationError).not.toContain("Sensitive");
    expect(hook.result.current.user).toBeNull();
    expect(mocks.subscribe).not.toHaveBeenCalled();
    act(() => hook.result.current.retryInitialization());
    await settle();
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.initializationError).toBeNull();
    expect(mocks.subscribe).toHaveBeenCalledOnce();
    hook.unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("does not subscribe when pending persistence resolves after unmount", async () => {
    let resolve;
    mocks.persistence.mockImplementation(() => new Promise((r) => { resolve = r; }));
    const hook = renderHook(() => AuthProvider({children:null}).props.value);
    hook.unmount();
    resolve();
    await settle();
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it("recovers from a stalled startup and ignores a late persistence resolution", async () => {
    vi.useFakeTimers();
    try {
      let resolve;
      mocks.persistence.mockImplementationOnce(() => new Promise((r) => { resolve = r; }))
        .mockResolvedValueOnce(undefined);
      mocks.subscribe.mockImplementation((callback) => { callback(null); return vi.fn(); });
      const hook = renderHook(() => AuthProvider({children:null}).props.value);
      await vi.advanceTimersByTimeAsync(15000);
      expect(hook.result.current.initializationError).toContain("Check your connection");
      resolve();
      await Promise.resolve();
      expect(mocks.subscribe).not.toHaveBeenCalled();
      act(() => hook.result.current.retryInitialization());
      await vi.advanceTimersByTimeAsync(0);
      expect(hook.result.current.initializationError).toBeNull();
      expect(mocks.subscribe).toHaveBeenCalledOnce();
      hook.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores late callbacks after cleanup", async () => {
    mocks.persistence.mockResolvedValue(undefined);
    const unsubscribe = vi.fn();
    mocks.subscribe.mockReturnValue(unsubscribe);
    const hook = renderHook(() => AuthProvider({children:null}).props.value);
    await settle();
    const callback = mocks.subscribe.mock.calls[0][0];
    hook.unmount();
    callback({uid:"stale", name:"Test Student"});
    expect(mocks.createProfile).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("blocks children while waiting or failed and only renders them when ready", () => {
    const children = "Page";
    gateState = { loading: true, initializationError: null };
    expect(AuthStartupGate({children}).type).toBe("main");
    gateState = { loading: false, initializationError: "Try again", retryInitialization: vi.fn() };
    expect(AuthStartupGate({children}).type).toBe("main");
    gateState = { loading: false, initializationError: null };
    expect(AuthStartupGate({children})).toBe(children);
  });
});
