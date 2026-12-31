import { fetchUserById } from "./userService.js";

export const COMMUNITY_MEMBER_PREVIEW_LIMIT = 6;
const READ_CONCURRENCY = 8;

/** Only hydrate rows that can be displayed; moderation uses the full existing roster. */
export function selectCommunityProfileMembers(members, isModerator) {
  return isModerator
    ? members
    : members.filter((member) => member.status === "active").slice(0, COMMUNITY_MEMBER_PREVIEW_LIMIT);
}

/** Per-view cache, keyed by tenant and UID. Failed reads remain retryable. */
export async function loadCommunityMemberProfiles(members, cache, isCurrent = () => true) {
  const profiles = new Map();
  const unique = [...new Map(members.filter((m) => m.userId && m.campusId)
    .map((m) => [JSON.stringify([m.campusId, m.userId]), m])).entries()];

  for (let i = 0; i < unique.length && isCurrent(); i += READ_CONCURRENCY) {
    await Promise.all(unique.slice(i, i + READ_CONCURRENCY).map(async ([key, member]) => {
      if (!cache.has(key)) {
        const pending = Promise.resolve().then(() => fetchUserById(member.userId))
          .then((profile) => profile?.campusId === member.campusId ? {
            displayName: profile.displayName,
            photoURL: profile.photoURL,
          } : null)
          .catch(() => null);
        cache.set(key, pending);
      }
      const pending = cache.get(key);
      const profile = await pending;
      if (profile) profiles.set(key, profile);
      else if (cache.get(key) === pending) cache.delete(key);
    }));
  }
  return profiles;
}

export function attachCommunityMemberProfiles(members, profiles) {
  return members.map((member) => ({
    ...member,
    ...(profiles.get(JSON.stringify([member.campusId, member.userId])) || {}),
  }));
}
