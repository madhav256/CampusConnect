import { useEffect, useState, useMemo, useCallback } from "react";
import { useAuth } from "./useAuth";
import { subscribeToUserRelationships } from "../services/connectionService";

const EMPTY_DOCS = [];

/** One relationship stream, scoped to the active authenticated account. */
export function useUserRelationships() {
  const { user: authUser } = useAuth();
  const currentUid = authUser?.uid || null;
  const [scope, setScope] = useState(() => ({ uid: currentUid }));
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);

  if (scope.uid !== currentUid) setScope({ uid: currentUid });

  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);

  useEffect(() => {
    if (!scope.uid) return;
    let active = true;
    const onError = () => {
      if (active) setSnapshot({
        scope, attempt, docs: EMPTY_DOCS, error: "Failed to load your connections.",
      });
    };
    let unsubscribe;
    try {
      unsubscribe = subscribeToUserRelationships(scope.uid,
        (docs) => {
          if (active) setSnapshot({ scope, attempt, docs, error: null });
        }, onError);
    } catch {
      onError();
    }
    return () => { active = false; unsubscribe?.(); };
  }, [scope, attempt]);

  const current = snapshot?.scope === scope && scope.uid === currentUid && snapshot?.attempt === attempt;
  const docs = current ? snapshot.docs : EMPTY_DOCS;
  const connections = useMemo(() => docs.filter((d) => d.status === "accepted"), [docs]);
  const incomingRequests = useMemo(() => docs.filter((d) => d.status === "pending" && d.receiverId === currentUid), [docs, currentUid]);
  const outgoingRequests = useMemo(() => docs.filter((d) => d.status === "pending" && d.senderId === currentUid), [docs, currentUid]);

  return {
    connections, incomingRequests, outgoingRequests,
    isLoading: Boolean(currentUid) && !current,
    error: current ? snapshot.error : null,
    retry,
  };
}
