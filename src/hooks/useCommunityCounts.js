import { useCallback, useEffect, useState } from "react";
import {
  communityCountKey,
  getCommunityCounts,
  UNAVAILABLE_COMMUNITY_COUNTS,
} from "../services/communityCountService.js";

const COMMUNITY_CONCURRENCY = 4;

/** A snapshot of server counts per page entry/explicit refresh, not a live listener. */
export function useCommunityCounts(communities, viewerUid) {
  const keys = [...new Set(communities.filter((c) => c?.id && c?.campusId).map(communityCountKey))].sort();
  const scope = JSON.stringify([viewerUid || null, keys]);
  const [revision, setRevision] = useState(0);
  const [resolved, setResolved] = useState(null);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const [uid, keysToLoad] = JSON.parse(scope);
    if (!uid || keysToLoad.length === 0) return;
    let current = true;
    async function load() {
      const counts = new Map();
      for (let i = 0; i < keysToLoad.length && current; i += COMMUNITY_CONCURRENCY) {
        await Promise.all(keysToLoad.slice(i, i + COMMUNITY_CONCURRENCY).map(async (key) => {
          const [campusId, communityId] = JSON.parse(key);
          try {
            counts.set(key, await getCommunityCounts(campusId, communityId));
          } catch {
            counts.set(key, UNAVAILABLE_COMMUNITY_COUNTS);
          }
        }));
      }
      if (current) setResolved({ scope, revision, counts });
    }
    void load();
    return () => { current = false; };
  }, [scope, revision]);

  const counts = resolved?.scope === scope && resolved?.revision === revision ? resolved.counts : null;
  return {
    refresh,
    isLoading: Boolean(viewerUid && keys.length && !counts),
    statsFor: (community) => counts?.get(communityCountKey(community)) ?? UNAVAILABLE_COMMUNITY_COUNTS,
  };
}
