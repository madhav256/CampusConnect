import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Users, UserPlus } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useUserRelationships } from "../hooks/useUserRelationships";
import Navbar from "../components/layout/Navbar";
import PageContainer from "../components/layout/PageContainer";
import {
  acceptConnectionRequest,
  rejectConnectionRequest,
  cancelConnectionRequest,
  removeConnection,
} from "../services/connectionService";
import { getCanonicalConversationId } from "../services/messageService";
import { fetchUserById } from "../services/userService";
import Avatar from "../components/ui/Avatar";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import EmptyState from "../components/ui/EmptyState";


// ── Person card shared by all three tabs ─────────────────────────────────────

function PersonCard({ doc, currentUid, profileCache }) {
  const [isBusy, setIsBusy] = useState(false);
  const [err, setErr] = useState(null);

  // Derive the "other" participant's UID from the relationship doc
  const otherUid =
    doc.senderId === currentUid ? doc.receiverId : doc.senderId;

  async function act(fn) {
    if (isBusy) return;
    setIsBusy(true);
    setErr(null);
    try {
      await fn(currentUid, otherUid);
    } catch (e) {
      setErr(e.message || "An error occurred.");
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <PersonCardInner
      doc={doc}
      currentUid={currentUid}
      otherUid={otherUid}
      isBusy={isBusy}
      err={err}
      act={act}
      profileCache={profileCache}
    />
  );
}

function PersonCardInner({ doc, currentUid, otherUid, isBusy, err, act, profileCache }) {
  const [profile, setProfile] = useState(() => profileCache.get(otherUid) || null);
  const [isLoading, setIsLoading] = useState(() => !profileCache.has(otherUid));
  const [loadErr, setLoadErr] = useState(null);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [isConfirmingRemove, setIsConfirmingRemove] = useState(false);
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false);

  // Fetch the other user's profile once or reuse cache
  useEffect(() => {
    if (profileCache.has(otherUid)) {
      return;
    }

    let alive = true;
    fetchUserById(otherUid)
      .then((p) => {
        if (alive) {
          // Keep successful profiles only within this mounted, campus-scoped page.
          if (p) profileCache.set(otherUid, p);
          setProfile(p);
          setIsLoading(false);
        }
      })
      .catch((e) => {
        if (alive) {
          setLoadErr(e.message);
          setIsLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [otherUid, profileCache, profileAttempt]);

  if (isLoading) {
    // Skeleton
    return (
      <div className="animate-pulse rounded-2xl border border-border-warm bg-surface p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-stone-200" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-3/4 rounded bg-stone-200" />
            <div className="h-3 w-1/2 rounded bg-stone-200" />
          </div>
        </div>
      </div>
    );
  }

  const isConnected = doc.status === "accepted";
  const isIncoming = doc.status === "pending" && doc.receiverId === currentUid;
  const isOutgoing = doc.status === "pending" && doc.senderId === currentUid;

  const displayProfile = profile || {
    displayName: "Student unavailable",
    department: "",
    year: "",
    photoURL: null,
  };

  return (
    <div data-testid="relationship-card" className="min-w-0 rounded-2xl border border-border-warm bg-surface p-4 shadow-xs transition hover:border-stone-300">
      <div className="flex items-start gap-3">
        <Avatar name={displayProfile.displayName} photoURL={displayProfile.photoURL} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{displayProfile.displayName}</p>
          <p className="truncate text-sm text-ink-muted">
            {[displayProfile.department, displayProfile.year].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      {loadErr && (
        <p role="alert" className="mt-2 text-xs text-rose-700">
          Could not load student info.{" "}
          <button type="button" onClick={() => { setLoadErr(null); setIsLoading(true); setProfileAttempt((previous) => previous + 1); }}
            className="font-semibold underline">Try again</button>
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {profile && <Link
          to={`/users/${otherUid}`}
          className="inline-flex items-center justify-center rounded-xl border border-border-warm bg-surface px-3 py-1.5 text-sm font-medium text-ink transition hover:border-stone-300 hover:text-terracotta-700 hover:bg-stone-50"
        >
          View Profile
        </Link>}

        {isConnected && profile && (
          <Link
            to={`/messages/${getCanonicalConversationId(currentUid, otherUid)}`}
            id={`btn-message-${otherUid}`}
            className="inline-flex items-center justify-center rounded-xl bg-terracotta-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-terracotta-700 shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
          >
            Message
          </Link>
        )}

        {isConnected && (
          isConfirmingRemove ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-muted font-medium">Remove connection?</span>
              <button
                type="button"
                id={`btn-confirm-remove-${otherUid}`}
                disabled={isBusy}
                onClick={async () => {
                  await act(removeConnection);
                  setIsConfirmingRemove(false);
                }}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {isBusy ? "Removing…" : "Remove"}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setIsConfirmingRemove(false)}
                className="rounded-lg border border-border-warm bg-surface px-2 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>
          ) : (
            <Button
              id={`btn-remove-${otherUid}`}
              variant="danger"
              size="sm"
              disabled={isBusy}
              onClick={() => setIsConfirmingRemove(true)}
            >
              Remove
            </Button>
          )
        )}

        {isIncoming && (
          <>
            <Button
              id={`btn-accept-${otherUid}`}
              variant="primary"
              size="sm"
              disabled={isBusy || !profile}
              loading={isBusy}
              loadingText="Accepting…"
              onClick={() => act(acceptConnectionRequest)}
            >
              Accept
            </Button>
            <Button
              id={`btn-decline-${otherUid}`}
              variant="outline"
              size="sm"
              disabled={isBusy}
              loading={isBusy}
              loadingText="Declining…"
              onClick={() => act(rejectConnectionRequest)}
            >
              Decline
            </Button>
          </>
        )}

        {isOutgoing && (
          isConfirmingCancel ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-muted font-medium">Cancel request?</span>
              <button
                type="button"
                id={`btn-confirm-cancel-${otherUid}`}
                disabled={isBusy}
                onClick={async () => {
                  await act(cancelConnectionRequest);
                  setIsConfirmingCancel(false);
                }}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {isBusy ? "Cancelling…" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setIsConfirmingCancel(false)}
                className="rounded-lg border border-border-warm bg-surface px-2 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-50"
              >
                Keep
              </button>
            </div>
          ) : (
            <Button
              id={`btn-cancel-${otherUid}`}
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={() => setIsConfirmingCancel(true)}
            >
              Cancel Request
            </Button>
          )
        )}
      </div>

      {err && (
        <p className="mt-2 text-xs text-rose-600" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}


// ── Tab bar ───────────────────────────────────────────────────────────────────

function Tab({ id, label, count, active, onClick }) {
  return (
    <button
      id={id}
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`relative flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition ${
        active
          ? "border-terracotta-600 text-terracotta-700 font-semibold"
          : "border-transparent text-ink-muted hover:text-ink"
      }`}
    >
      {label}
      {count > 0 && (
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            active ? "bg-terracotta-100 text-terracotta-800" : "bg-stone-100 text-stone-600"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

const PROFILE_PAGE_SIZE = 12;

function RelationshipList({ docs, currentUid, profileCache }) {
  const [visibleCount, setVisibleCount] = useState(PROFILE_PAGE_SIZE);
  const visibleDocs = docs.slice(0, visibleCount);

  return (
    <div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visibleDocs.map((doc) => (
          <PersonCard key={doc.id} doc={doc} currentUid={currentUid} profileCache={profileCache} />
        ))}
      </div>
      {docs.length > visibleCount && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-ink-muted">Showing {visibleDocs.length} of {docs.length}</span>
          <Button variant="outline" onClick={() => setVisibleCount((previous) => previous + PROFILE_PAGE_SIZE)}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function Connections() {
  const { user: authUser } = useAuth();
  const currentUid = authUser?.uid;

  const {
    connections,
    incomingRequests,
    outgoingRequests,
    isLoading,
    error,
    retry,
  } = useUserRelationships();

  // ProtectedRoute remounts the page on account/campus changes; no global cache.
  const [profileCache] = useState(() => new Map());
  const [activeTab, setActiveTab] = useState("connections");

  const tabs = [
    { id: "tab-connections", key: "connections", label: "My Connections", count: connections.length },
    {
      id: "tab-requests",
      key: "requests",
      label: "Requests",
      count: incomingRequests.length + outgoingRequests.length,
    },
  ];

  return (
    <div className="min-h-screen bg-paper text-ink">
      <Navbar />

      <PageContainer>
        {/* Page title */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-serif text-3xl font-bold tracking-tight text-ink">Connections</h1>
            <p className="mt-1 text-ink-muted">Manage your campus network and pending requests.</p>
          </div>
          <Link to="/discover" className="inline-flex w-fit shrink-0 items-center gap-2 rounded-xl bg-terracotta-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-terracotta-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500">
            <UserPlus className="h-4 w-4" aria-hidden="true" /> Find students
          </Link>
        </div>

        {!error && !isLoading && activeTab === "connections" && incomingRequests.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-terracotta-200/60 bg-terracotta-50/50 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-terracotta-700 border border-terracotta-200/60">
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink">{incomingRequests.length} incoming {incomingRequests.length === 1 ? "request" : "requests"}</p>
                <p className="text-xs text-ink-muted">Classmates are waiting to connect with you.</p>
              </div>
            </div>
            <Button variant="outline" onClick={() => setActiveTab("requests")}>
              Review requests
            </Button>
          </div>
        )}

        {/* Error state */}
        {error && (
          <Card className="mb-6 text-center" role="alert">
            <p className="text-sm text-rose-700">{error}</p>
            <Button className="mt-3" onClick={retry}>Try again</Button>
          </Card>
        )}

        {/* Tab bar */}
        <div className="mb-6 flex gap-6 border-b border-border-warm">
          {tabs.map((t) => (
            <Tab
              key={t.key}
              id={t.id}
              label={t.label}
              count={t.count}
              active={activeTab === t.key}
              onClick={() => setActiveTab(t.key)}
            />
          ))}
        </div>

        {/* Loading skeletons */}
        {isLoading && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-2xl border border-border-warm bg-surface p-4 shadow-xs"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-stone-200" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-3/4 rounded bg-stone-200" />
                    <div className="h-3 w-1/2 rounded bg-stone-200" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Connections Tab */}
        {!error && !isLoading && activeTab === "connections" && (
          <div>
            {connections.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No connections yet"
                description="Visit student profiles on Discover to connect with your campus peers."
                action={
                  <Link
                    to="/discover"
                    className="inline-flex items-center justify-center rounded-xl bg-terracotta-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-terracotta-700"
                  >
                    Discover Students
                  </Link>
                }
              />
            ) : (
              <RelationshipList key="connections" docs={connections} currentUid={currentUid} profileCache={profileCache} />
            )}
          </div>
        )}

        {/* Requests Tab */}
        {!error && !isLoading && activeTab === "requests" && (
          <div>
            <div className="space-y-8">
              {/* Incoming */}
              <div>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Incoming ({incomingRequests.length})
                </h2>
                {incomingRequests.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No incoming requests"
                    description="When students send you a connection request, you'll see them here."
                    compact
                  />
                ) : (
                  <RelationshipList key="incomingRequests" docs={incomingRequests} currentUid={currentUid} profileCache={profileCache} />
                )}
              </div>

              {/* Outgoing */}
              <div>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Sent ({outgoingRequests.length})
                </h2>
                {outgoingRequests.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No sent requests"
                    description="You have not sent any pending connection requests."
                    compact
                  />
                ) : (
                  <RelationshipList key="outgoingRequests" docs={outgoingRequests} currentUid={currentUid} profileCache={profileCache} />
                )}
              </div>
            </div>
          </div>
        )}
      </PageContainer>

    </div>
  );
}
