import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "./hookTestUtils.js";
const mocks = vi.hoisted(() => ({
  subscribe: vi.fn(), campus: vi.fn(), profile: vi.fn(), unsubscribe: vi.fn(),
}));
vi.mock("firebase/firestore", () => ({ onSnapshot: mocks.subscribe }));
vi.mock("../../src/services/campusService", () => ({fetchCampusById: mocks.campus}));
vi.mock("../../src/services/userService", () => ({
  userDocRef: (uid) => `users/${uid}`,
  subscribeToUserProfile: mocks.profile,
  updateUserProfile: vi.fn(),
}));
vi.mock("../../src/services/authService", () => ({updateCurrentUserDisplayName: vi.fn()}));
import { useCampusIdentity } from "../../src/hooks/useCampusIdentity";
import { useUserProfile } from "../../src/hooks/useUserProfile";

const snap = (campusId, metadata = {}) => ({metadata, exists: ()=>true, data: ()=>({campusId})});
const emit = (campusId, metadata) => act(()=>mocks.subscribe.mock.calls.at(-1)[2](snap(campusId,metadata)));
const settle = () => new Promise((resolve)=>setTimeout(resolve,0));
const campus = (id) => ({id,name:id});

describe("Campus identity scoping", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.subscribe.mockReturnValue(mocks.unsubscribe);
    mocks.profile.mockReturnValue(mocks.unsubscribe);
    mocks.campus.mockImplementation(async (id)=>campus(id));
  });

  it("waits for server-confirmed campus and clears identity across A → B → A", async () => {
    const h = renderHook((uid)=>useCampusIdentity(uid),{initialProps:"alice"});
    emit("apex",{fromCache:true});
    expect(h.result.current.loading).toBe(true);
    expect(mocks.campus).not.toHaveBeenCalled();
    emit("apex",{hasPendingWrites:true});
    expect(mocks.campus).not.toHaveBeenCalled();
    emit("apex");
    await settle();
    expect(h.result.current.campus.id).toBe("apex");
    h.rerender("bob");
    expect(h.result.current.campusId).toBeNull();
    expect(h.result.current.campus).toBeNull();
    expect(h.result.current.loading).toBe(true);
    h.rerender("alice");
    expect(h.result.current.campus).toBeNull();
    expect(h.result.current.loading).toBe(true);
    emit("new-apex");
    await settle();
    expect(h.result.current.campus.id).toBe("new-apex");
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(2);
    h.unmount();
  });

  it("ignores slow previous-campus metadata after a reassignment", async () => {
    let resolve;
    mocks.campus.mockImplementationOnce(()=>new Promise((r)=>{resolve=r;}));
    const h = renderHook(()=>useCampusIdentity("alice"));
    emit("apex");
    emit("st-jude");
    await settle();
    expect(h.result.current.campus.id).toBe("st-jude");
    resolve(campus("apex"));
    await settle();
    expect(h.result.current.campus.id).toBe("st-jude");
    h.unmount();
  });

  it("invalidates pending metadata on listener error and retries from fresh profile", async () => {
    let resolve;
    mocks.campus.mockImplementationOnce(()=>new Promise((r)=>{resolve=r;}));
    const h = renderHook(()=>useCampusIdentity("alice"));
    emit("apex");
    act(()=>mocks.subscribe.mock.calls[0][3](new Error("network")));
    expect(h.result.current.error).toMatch(/try again/i);
    expect(h.result.current.campusId).toBeNull();
    resolve(campus("apex"));
    await settle();
    expect(h.result.current.campus).toBeNull();
    await h.result.current.refreshCampus();
    expect(h.result.current.loading).toBe(true);
    expect(mocks.unsubscribe).toHaveBeenCalledOnce();
    emit("st-jude");
    await settle();
    expect(h.result.current.campus.id).toBe("st-jude");
    expect(h.result.current.error).toBeNull();
    h.unmount();
  });

  it("times out an unresolved cached profile and ignores late callbacks after logout", async () => {
    vi.useFakeTimers();
    try {
      const h=renderHook((uid)=>useCampusIdentity(uid),{initialProps:"alice"});
      emit("apex",{fromCache:true});
      await vi.advanceTimersByTimeAsync(15000);
      expect(h.result.current.error).toMatch(/try again/i);
      const callback=mocks.subscribe.mock.calls[0][2];
      h.rerender(null);
      expect(h.result.current.error).toBeNull();
      act(()=>callback(snap("apex")));
      expect(mocks.campus).not.toHaveBeenCalled();
      expect(h.result.current.campus).toBeNull();
      h.unmount();
    } finally { vi.useRealTimers(); }
  });

  it("retains intentional legacy no-campus support after a server-confirmed profile", async () => {
    const h=renderHook(()=>useCampusIdentity("legacy"));
    emit(null);
    expect(h.result.current).toMatchObject({campus:null,campusId:null,loading:false,error:null});
    expect(mocks.campus).not.toHaveBeenCalled();
    h.unmount();
  });

  it("clears a previous user's profile and ignores old listener callbacks", () => {
    const h=renderHook((uid)=>useUserProfile(uid),{initialProps:"alice"});
    const first=mocks.profile.mock.calls[0][1];
    act(()=>first({uid:"alice",displayName:"Alice"}));
    expect(h.result.current.profile.uid).toBe("alice");
    h.rerender("bob");
    expect(h.result.current.profile).toBeNull();
    expect(h.result.current.loading).toBe(true);
    act(()=>first({uid:"alice",displayName:"Old Alice"}));
    expect(h.result.current.profile).toBeNull();
    act(()=>mocks.profile.mock.calls[1][1]({uid:"bob"}));
    expect(h.result.current.profile.uid).toBe("bob");
    h.unmount();
  });
});
