import { useCallback, useEffect, useMemo, useState } from "react";
import { updateCurrentUserDisplayName } from "../services/authService";
import {
  subscribeToUserProfile,
  updateUserProfile,
} from "../services/userService";

export function useUserProfile(uid) {
  const scope = useMemo(() => ({ uid }), [uid]);
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const fail = () => {
      if (active) setState({ scope, profile: null, error: "Unable to load your profile." });
    };
    let unsubscribe = () => {};
    try {
      unsubscribe = subscribeToUserProfile(uid, (profile) => {
        if (active) setState({ scope, profile, error: "" });
      }, fail);
    } catch {
      fail();
    }
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [uid, scope]);

  const current = uid && state?.scope === scope ? state : null;

  const saveProfile = useCallback(
    async (updates) => {
      if (!uid) {
        throw new Error("You must be logged in to update your profile.");
      }

      if (updates.displayName) {
        await updateCurrentUserDisplayName(updates.displayName);
      }

      await updateUserProfile(uid, updates);
    },
    [uid],
  );

  return {
    profile: current?.profile ?? null,
    loading: Boolean(uid && !current),
    error: current?.error ?? "",
    saveProfile,
  };
}
