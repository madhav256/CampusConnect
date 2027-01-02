// Portfolio-only campus registry. Keep stable tenant IDs for the real app's
// routing and filters, but never present them as real institutional affiliations.
import { APEX_CAMPUS_ID, ST_JUDE_CAMPUS_ID } from "../constants.js";

function demoCampus(id, name, shortName, domain, primaryColor) {
  return {
    id, name, shortName, slug: id, domain,
    location: { city: "", state: "", country: "Fictional" },
    status: "active", branding: { logoURL: null, primaryColor },
  };
}

export const CAMPUS_A = demoCampus(APEX_CAMPUS_ID, "North Campus", "North", "north.demo.example", "#c2410c");
export const CAMPUS_B = demoCampus(ST_JUDE_CAMPUS_ID, "South Campus", "South", "south.demo.example", "#0284c7");
export const CAMPUS_LIST = [CAMPUS_A, CAMPUS_B];
export const CAMPUSES = Object.fromEntries(CAMPUS_LIST.map(campus => [campus.id, campus]));
