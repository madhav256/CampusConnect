import { collection, getCountFromServer, query, where } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../firebase/config";

export const UNAVAILABLE_COMMUNITY_COUNTS = Object.freeze({ memberCount: null, postCount: null });

export function communityCountKey(community) {
  return JSON.stringify([community?.campusId, community?.id]);
}

async function count(queryToCount) {
  try {
    const snapshot = await getCountFromServer(queryToCount);
    const value = snapshot.data().count;
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

/** Read-only, tenant-scoped aggregates. No stored counters or privileged writes. */
export async function getCommunityCounts(campusId, communityId) {
  if (!isFirebaseConfigured || !db || !campusId || !communityId) return UNAVAILABLE_COMMUNITY_COUNTS;
  const scope = [where("campusId", "==", campusId), where("communityId", "==", communityId)];
  const [memberCount, postCount] = await Promise.all([
    count(query(collection(db, "communityMembers"), ...scope, where("status", "==", "active"))),
    count(query(collection(db, "posts"), ...scope)),
  ]);
  return { memberCount, postCount };
}
