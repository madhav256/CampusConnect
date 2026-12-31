import { useEffect, useRef, useState } from "react";
import {
  attachCommunityMemberProfiles,
  loadCommunityMemberProfiles,
  selectCommunityProfileMembers,
} from "../services/communityMemberProfileService.js";

/** Enrich presentation only; membership records remain the source of authority. */
export function useCommunityMemberProfiles(members, scope, isModerator) {
  const cacheRef = useRef(null);
  const [resolved, setResolved] = useState(null);

  useEffect(() => {
    if (!scope) {
      cacheRef.current = null;
      return;
    }
    if (cacheRef.current?.scope !== scope) {
      cacheRef.current = { scope, cache: new Map() };
    }
    let current = true;
    const visible = selectCommunityProfileMembers(members, isModerator);
    loadCommunityMemberProfiles(visible, cacheRef.current.cache, () => current)
      .then((profiles) => {
        if (current) setResolved({ scope, profiles });
      });
    return () => { current = false; };
  }, [members, scope, isModerator]);

  return scope && resolved?.scope === scope
    ? attachCommunityMemberProfiles(members, resolved.profiles)
    : members;
}
