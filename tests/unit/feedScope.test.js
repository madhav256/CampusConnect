import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "./hookTestUtils.js";
const m = vi.hoisted(()=>({
  fetch:vi.fn(), newer:vi.fn(), empty:vi.fn(), range:vi.fn(), read:vi.fn(),
  user:{uid:"test-student",name:"Student"},
}));
vi.mock("../../src/hooks/useAuth",()=>({useAuth:()=>({user:m.user})}));
vi.mock("../../src/firebase/config",()=>({db:{},isFirebaseConfigured:true}));
vi.mock("firebase/firestore",()=>({
  collection:vi.fn(),query:vi.fn(),orderBy:vi.fn(),endBefore:vi.fn(),where:vi.fn(),getDocs:m.read,
}));
vi.mock("../../src/services/postService",()=>({
  fetchOlderPosts:m.fetch,subscribeToNewerPosts:m.newer,subscribeToEmptyFeed:m.empty,
  subscribeToPostUpdatesInRange:m.range,createPost:vi.fn(),deletePost:vi.fn(),
}));
import { usePosts } from "../../src/hooks/usePosts";
const doc = {id:"old-post",data:()=>({content:"Old campus"})};
describe("Feed subscription scope",()=>{
  beforeEach(()=>vi.resetAllMocks());
  it("does not attach listeners when initial page resolves after unmount",async()=>{
    let resolve;
    m.fetch.mockImplementation(()=>new Promise(r=>{resolve=r;}));
    const h=renderHook(()=>usePosts({campusId:"apex"}));
    const pending=h.result.current.initialize();
    h.unmount();
    resolve([doc]);
    await pending;
    expect(m.newer).not.toHaveBeenCalled();
    expect(m.read).not.toHaveBeenCalled();
  });
  it("cleans up the empty-feed listener and ignores its late results",async()=>{
    m.fetch.mockResolvedValueOnce([]);
    const unsubscribe=vi.fn();
    m.empty.mockReturnValue(unsubscribe);
    const h=renderHook(()=>usePosts({campusId:"apex"}));
    await h.result.current.initialize();
    expect(m.empty).toHaveBeenCalledOnce();
    const callback=m.empty.mock.calls[0][0];
    h.unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
    callback({docs:[doc]});
    expect(m.fetch).toHaveBeenCalledOnce();
  });
});
