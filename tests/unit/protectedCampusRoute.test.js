import { describe, expect, it, vi } from "vitest";
import { renderHook } from "./hookTestUtils.js";
const state=vi.hoisted(()=>({auth:{user:{uid:"alice"},loading:false,logout:vi.fn()},campus:{loading:true,campusId:null,error:null,refreshCampus:vi.fn()}}));
vi.mock("../../src/hooks/useAuth",()=>({useAuth:()=>state.auth}));
vi.mock("../../src/hooks/useCampus",()=>({useOptionalCampus:()=>state.campus}));
vi.mock("react-router-dom",()=>({useLocation:()=>({pathname:"/dashboard"}),Navigate:()=>null}));
import ProtectedRoute from "../../src/components/ProtectedRoute";
describe("Protected tenant page state",()=>{
  it("blocks campus-scoped children until confirmed and remounts across tenant or account changes",()=>{
    const h=renderHook(()=>ProtectedRoute({children:"Protected content"}));
    expect(h.result.current.type).toBe("main");
    state.campus={...state.campus,loading:false,error:"Could not confirm campus"};
    h.rerender();
    expect(h.result.current.type).toBe("main");
    state.campus={...state.campus,error:null,campusId:"apex"};
    h.rerender();
    expect(h.result.current.props.children).toBe("Protected content");
    expect(h.result.current.key).toBe('["alice","apex"]');
    state.campus={...state.campus,campusId:"st-jude"};
    h.rerender();
    expect(h.result.current.key).toBe('["alice","st-jude"]');
    state.auth={...state.auth,user:{uid:"bob"}};
    h.rerender();
    expect(h.result.current.key).toBe('["bob","st-jude"]');
    h.unmount();
  });
});
