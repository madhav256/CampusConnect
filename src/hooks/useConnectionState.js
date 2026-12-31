import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./useAuth";
import {
  subscribeToConnectionState,
  sendConnectionRequest,
  cancelConnectionRequest,
  acceptConnectionRequest,
  rejectConnectionRequest,
  removeConnection,
} from "../services/connectionService";

function deriveState(connDoc, currentUid) {
  if (!connDoc) return "none";
  if (connDoc.status === "accepted") return "connected";
  if (connDoc.status === "pending") {
    return connDoc.senderId === currentUid ? "outgoing_pending" : "incoming_pending";
  }
  return "none";
}

/** One real-time pair subscription, scoped to both accounts and its generation. */
export function useConnectionState(targetUid) {
  const { user: authUser } = useAuth();
  const currentUid = authUser?.uid || null;
  const target = targetUid || null;
  const [scope, setScope] = useState(() => ({ currentUid, target }));
  const [snapshot, setSnapshot] = useState(null);
  const [action, setAction] = useState(null);
  const actionLock = useRef(null);

  if (scope.currentUid !== currentUid || scope.target !== target) {
    setScope({ currentUid, target });
  }

  const isValidPair = Boolean(currentUid && target && currentUid !== target);
  const current = snapshot?.scope === scope && scope.currentUid === currentUid && scope.target === target;
  const isConnLoading = !isValidPair || !current;
  const loadError = current ? snapshot.error : null;
  const connectionState = isConnLoading || loadError ? "none" : deriveState(snapshot.doc, currentUid);
  const isPending = action?.scope === scope && action.pending;
  const connError = loadError || (action?.scope === scope ? action.error : null);
  const retryConnection = useCallback(() => setScope((previous) => ({ ...previous })), []);

  useEffect(() => {
    if (!scope.currentUid || !scope.target || scope.currentUid === scope.target) return;
    let active = true;
    const fail = () => {
      if (active) setSnapshot({ scope, doc: null, error: "Failed to load connection status." });
    };
    let unsubscribe;
    try {
      unsubscribe = subscribeToConnectionState(scope.currentUid, scope.target,
        (doc) => {
          if (active) setSnapshot({ scope, doc, error: null });
        }, fail);
    } catch {
      fail();
    }
    return () => { active = false; unsubscribe?.(); };
  }, [scope]);

  async function runAction(fn, expected, resultDoc) {
    if (!isValidPair || isConnLoading || loadError || connectionState !== expected
      || isPending || actionLock.current?.scope === scope) return false;
    const token = { scope };
    actionLock.current = token;
    setAction({ scope, token, pending: true, error: null });
    try {
      await fn(currentUid, target);
      // Acknowledged transaction: reconcile only if the listener has not
      // already delivered a newer snapshot or the pair has been replaced.
      setSnapshot((previous) => previous === snapshot
        ? { scope, doc: resultDoc, error: null }
        : previous);
      return true;
    } catch (err) {
      setAction((previous) => previous?.token === token
        ? { scope, token, pending: false, error: err.message || "An error occurred." }
        : previous);
      return false;
    } finally {
      if (actionLock.current === token) actionLock.current = null;
      setAction((previous) => previous?.token === token
        ? { ...previous, pending: false }
        : previous);
    }
  }

  return {
    connectionState,
    isConnLoading,
    isPending,
    connError,
    loadError,
    retryConnection,
    handleConnect: () => runAction(sendConnectionRequest, "none", { status: "pending", senderId: currentUid, receiverId: target }),
    handleCancel: () => runAction(cancelConnectionRequest, "outgoing_pending", null),
    handleAccept: () => runAction(acceptConnectionRequest, "incoming_pending", { ...snapshot?.doc, status: "accepted" }),
    handleDecline: () => runAction(rejectConnectionRequest, "incoming_pending", null),
    handleRemove: () => runAction(removeConnection, "connected", null),
  };
}
