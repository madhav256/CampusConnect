import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Check, Clock, MessageSquare, UserPlus, X } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useConnectionState } from "../../hooks/useConnectionState";
import { getCanonicalConversationId } from "../../services/messageService";
import Avatar from "../ui/Avatar";
import Button from "../ui/Button";

export default function QuickConnectDialog({ student, onClose }) {
  const dialogRef = useRef(null);
  const { user } = useAuth();
  const {
    connectionState, isConnLoading, isPending, connError, loadError,
    retryConnection, handleConnect, handleAccept,
  } = useConnectionState(student.uid);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby="quick-connect-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-border-warm bg-surface p-5 text-ink shadow-xl backdrop:bg-stone-900/50 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={student.displayName} photoURL={student.photoURL} size="lg" />
          <div className="min-w-0">
            <h2 id="quick-connect-title" className="font-serif text-xl font-bold leading-tight text-ink">{student.displayName}</h2>
            <p className="mt-1 text-sm text-ink-muted">{[student.department, student.year].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close connection panel"
          className="shrink-0 rounded-lg p-2 text-ink-muted hover:bg-stone-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-5 rounded-xl border border-border-warm bg-paper/60 p-4" aria-live="polite">
        {isConnLoading ? (
          <p className="text-sm text-ink-muted" role="status">Checking connection…</p>
        ) : loadError ? (
          <div role="alert">
            <p className="text-sm text-rose-700">{loadError}</p>
            <Button className="mt-3" variant="outline" onClick={retryConnection}>Try again</Button>
          </div>
        ) : (
          <>
            {connectionState === "none" && (
              <>
                <div className="flex items-center gap-2 font-semibold text-ink"><UserPlus className="h-4 w-4 text-terracotta-700" aria-hidden="true" /> Connect with this student</div>
                <p className="mt-2 text-sm text-ink-muted">Send a request. Once accepted, you can message each other.</p>
                <Button className="mt-4 w-full" loading={isPending} loadingText="Sending…" onClick={handleConnect}>Send connection request</Button>
              </>
            )}
            {connectionState === "outgoing_pending" && (
              <>
                <div className="flex items-center gap-2 font-semibold text-amber-800"><Clock className="h-4 w-4" aria-hidden="true" /> Request sent</div>
                <p className="mt-2 text-sm text-ink-muted">Your request is waiting for a response. Manage it from Connections or the student profile.</p>
              </>
            )}
            {connectionState === "incoming_pending" && (
              <>
                <div className="flex items-center gap-2 font-semibold text-ink"><UserPlus className="h-4 w-4 text-terracotta-700" aria-hidden="true" /> Incoming request</div>
                <p className="mt-2 text-sm text-ink-muted">This student has already sent you a request. Accept it to connect.</p>
                <Button className="mt-4 w-full" loading={isPending} loadingText="Accepting…" onClick={handleAccept}>Accept request</Button>
              </>
            )}
            {connectionState === "connected" && (
              <>
                <div className="flex items-center gap-2 font-semibold text-emerald-700"><Check className="h-4 w-4" aria-hidden="true" /> Connected</div>
                <p className="mt-2 text-sm text-ink-muted">You're already connected. Start a conversation.</p>
                <Link to={`/messages/${getCanonicalConversationId(user.uid, student.uid)}`}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-terracotta-600 px-4 py-2 text-sm font-medium text-white hover:bg-terracotta-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
                  <MessageSquare className="h-4 w-4" aria-hidden="true" /> Message student
                </Link>
              </>
            )}
            {connError && <p className="mt-2 text-sm text-rose-700" role="alert">{connError}</p>}
          </>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Link to={`/users/${student.uid}`} className="text-sm font-medium text-terracotta-700 hover:underline">View full profile</Link>
        <Button variant="outline" onClick={onClose}>Done</Button>
      </div>
    </dialog>
  );
}
