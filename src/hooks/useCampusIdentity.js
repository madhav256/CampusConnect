import { useCallback, useEffect, useMemo, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { fetchCampusById } from "../services/campusService";
import { userDocRef } from "../services/userService";

const EMPTY = { campus: null, campusId: null, loading: false, error: null };
const LOOKUP_TIMEOUT_MS = 15000;

/** Resolve campus metadata only for the current user and lookup attempt. */
export function useCampusIdentity(uid, initialCampusId = null) {
  const [revision, setRevision] = useState(0);
  const hasTarget = Boolean(uid || initialCampusId);
  // Object identity prevents A → B → A from reusing an earlier session result.
  const scope = useMemo(() => ({ uid, initialCampusId, revision }), [uid, initialCampusId, revision]);
  const [state, setState] = useState(null);

  const refreshCampus = useCallback(async () => {
    if (hasTarget) setRevision((value) => value + 1);
  }, [hasTarget]);

  useEffect(() => {
    if (!hasTarget) return;
    let active = true;
    let sequence = 0;
    let lastCampusId;
    let profileTerminated = false;
    let timer;
    let unsubscribe = () => {};
    const publish = (next) => {
      if (active) setState({ ...EMPTY, ...next, scope });
    };

    function fail(message) {
      if (!active) return;
      clearTimeout(timer);
      sequence++;
      lastCampusId = undefined;
      publish({ error: message });
    }

    function startTimeout(message) {
      clearTimeout(timer);
      timer = setTimeout(() => fail(message), LOOKUP_TIMEOUT_MS);
    }

    async function loadMetadata(campusId) {
      if (!active || lastCampusId === campusId) return;
      lastCampusId = campusId;
      const request = ++sequence;
      clearTimeout(timer);
      if (!campusId) {
        publish({});
        return;
      }
      // Drop the previous campus immediately when the profile's campus changes.
      publish({ campusId, loading: true });
      startTimeout("Campus details took too long to load. Try again.");
      try {
        const campus = await fetchCampusById(campusId);
        if (!active || sequence !== request) return;
        clearTimeout(timer);
        if (campus?.id === campusId) publish({ campusId, campus });
        else publish({ error: "Campus details are unavailable. Try again." });
      } catch {
        if (active && sequence === request) fail("Could not load campus details. Try again.");
      }
    }

    if (initialCampusId) {
      void loadMetadata(initialCampusId);
    } else {
      startTimeout("Could not confirm your campus. Check your connection and try again.");
      try {
        unsubscribe = onSnapshot(userDocRef(uid), { includeMetadataChanges: true }, (snapshot) => {
          if (!active || profileTerminated) return;
          // On a new account, a cached or pending profile cannot establish
          // campus identity. A previously confirmed identity remains unchanged
          // until the next server-confirmed profile arrives.
          if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) return;
          if (!snapshot.exists()) {
            fail("Your campus profile isn't ready yet. Try again.");
            return;
          }
          void loadMetadata(snapshot.data()?.campusId || null);
        }, () => {
          profileTerminated = true;
          fail("Could not load your campus profile. Check your connection and try again.");
        });
      } catch {
        fail("Could not load your campus profile. Check your connection and try again.");
      }
    }

    return () => {
      active = false;
      sequence++;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [uid, initialCampusId, hasTarget, scope]);

  const current = hasTarget && state?.scope === scope ? state : { ...EMPTY, loading: hasTarget };
  return { campus: current.campus, campusId: current.campusId, loading: current.loading,
    error: current.error, refreshCampus };
}
