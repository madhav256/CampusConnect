import { useEffect, useState } from "react";
import { fetchUserById } from "../services/userService.js";

const READ_CONCURRENCY = 8;
const EMPTY_PROFILES = new Map();

/**
 * Public profile hydration for the already-authorized attendee query.
 * Cache in-flight promises per account/campus/event, never across sessions.
 */
export function useEventAttendeeProfiles(attendees, scopeKey, campusId, limit) {
  const [scope, setScope] = useState(() => ({ key: scopeKey, cache: new Map() }));
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  if (scope.key !== scopeKey) {
    setScope({ key: scopeKey, cache: new Map() });
  }
  const rosterIds = [...new Set(attendees.slice(0, 50)
    .map((attendee) => attendee?.userId).filter(Boolean))];
  const rosterKey = JSON.stringify(rosterIds);
  const idsKey = JSON.stringify(rosterIds.slice(0, limit));
  const isCurrentScope = scope.key === scopeKey && Boolean(scopeKey && campusId);
  const currentResult = isCurrentScope && result?.scope === scope ? result : null;
  const hasIds = idsKey !== "[]";
  const loading = Boolean(isCurrentScope && hasIds &&
    (currentResult?.idsKey !== idsKey || currentResult?.attempt !== attempt));

  useEffect(() => {
    if (!isCurrentScope) return;
    const currentIds = new Set(JSON.parse(rosterKey));
    for (const uid of scope.cache.keys()) {
      if (!currentIds.has(uid)) scope.cache.delete(uid);
    }
    if (!hasIds) return;
    let active = true;
    const ids = JSON.parse(idsKey);
    async function load() {
      const profiles = new Map();
      const missing = [];
      for (let i = 0; i < ids.length && active; i += READ_CONCURRENCY) {
        await Promise.all(ids.slice(i, i + READ_CONCURRENCY).map(async (uid) => {
          if (!scope.cache.has(uid)) {
            scope.cache.set(uid, Promise.resolve().then(() => fetchUserById(uid))
              .then((profile) => profile?.campusId === campusId ? {
                displayName: profile.displayName,
                photoURL: profile.photoURL,
              } : null).catch(() => null));
          }
          const pending = scope.cache.get(uid);
          const profile = await pending;
          if (profile) profiles.set(uid, profile);
          else {
            missing.push(uid);
            if (scope.cache.get(uid) === pending) scope.cache.delete(uid);
          }
        }));
      }
      if (active) setResult({ scope, idsKey, attempt, profiles, missing });
    }
    load();
    return () => { active = false; };
  }, [scope, isCurrentScope, campusId, idsKey, rosterKey, hasIds, attempt]);

  return {
    profiles: currentResult?.profiles || EMPTY_PROFILES,
    loading,
    missing: !loading && currentResult?.idsKey === idsKey ? currentResult.missing : [],
    retry: () => setAttempt((previous) => previous + 1),
  };
}
