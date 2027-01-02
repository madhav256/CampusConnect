import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CheckCircle2, Clock3, MessageCircle, UserPlus, Users } from "lucide-react";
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
      <Card padding="sm" shadow="sm" className="animate-pulse" aria-hidden="true">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 shrink-0 rounded-full bg-stone-200" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-3/4 rounded bg-stone-200" />
            <div className="h-3 w-1/2 rounded bg-stone-200" />
          </div>
        </div>
        <div className="mt-4 space-y-2">
          <div className="h-3 w-full rounded bg-stone-100" />
          <div className="h-3 w-3/4 rounded bg-stone-100" />
          <div className="h-6 w-1/2 rounded bg-stone-100" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border-warm pt-3">
          <div className="h-10 rounded-xl bg-stone-100" />
          <div className="h-10 rounded-xl bg-stone-100" />
        </div>
      </Card>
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

  const visibleSkills = (profile?.skills || []).filter((skill) => typeof skill === "string" && skill.trim()).slice(0, 2);
  const status = isConnected ? "Connected" : isIncoming ? "Incoming request" : "Request sent";
  const StatusIcon = isConnected ? CheckCircle2 : isIncoming ? UserPlus : Clock3;
  const NameHeading = isConnected ? "h2" : "h3";
  const actionLink = "inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500 focus-visible:ring-offset-2";

  return (
    <Card padding="sm" shadow="sm" hoverable data-testid="relationship-card" className="flex h-full min-w-0 flex-col">
      <div className="flex items-start gap-3">
        <Avatar name={displayProfile.displayName} photoURL={displayProfile.photoURL} size="lg" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <NameHeading className="break-words text-base font-semibold leading-tight text-ink">{displayProfile.displayName}</NameHeading>
          {displayProfile.department && <p className="mt-1 break-words text-sm leading-snug text-ink-muted">{displayProfile.department}</p>}
          {displayProfile.year && <p className="mt-0.5 text-xs leading-snug text-ink-muted">{displayProfile.year}</p>}
        </div>
      </div>

      {profile && (
        <div className="mt-4 flex-1">
          {profile.bio && (
            <p data-testid="relationship-bio" className="line-clamp-2 break-words text-sm leading-relaxed text-ink-muted">{profile.bio}</p>
          )}
          {visibleSkills.length > 0 && (
            <div className="mt-3 flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="Skills">
              {visibleSkills.map((skill, index) => (
                <span key={index} title={skill} className="max-w-full truncate rounded-md border border-border-warm bg-paper-warm px-2 py-0.5 text-xs font-medium text-ink-muted">{skill}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {loadErr && (
        <p role="alert" className="mt-3 text-xs text-rose-700">
          Could not load student info.{" "}
          <button type="button" onClick={() => { setLoadErr(null); setIsLoading(true); setProfileAttempt((previous) => previous + 1); }}
            className="font-semibold underline">Try again</button>
        </p>
      )}

      <div className="mt-4 border-t border-border-warm pt-3">
        <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className={`inline-flex min-w-0 items-center gap-1.5 text-xs font-medium ${isConnected ? "text-emerald-700" : "text-ink-muted"}`}>
            <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {status}
          </span>
          {isConnected && (
            <button
              type="button"
              id={`btn-remove-${otherUid}`}
              disabled={isBusy || isConfirmingRemove}
              onClick={() => setIsConfirmingRemove(true)}
              className="rounded-md px-2 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-rose-50 hover:text-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-50"
            >
              Remove
            </button>
          )}
        </div>

        <div className={`grid gap-2 ${profile && isConnected ? "grid-cols-2" : "grid-cols-1"}`}>
          {isConnected && profile && (
            <Link
              to={`/messages/${getCanonicalConversationId(currentUid, otherUid)}`}
              id={`btn-message-${otherUid}`}
              className={`${actionLink} bg-terracotta-600 text-white shadow-xs hover:bg-terracotta-700`}
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Message
            </Link>
          )}
          {isIncoming && (
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <Button id={`btn-accept-${otherUid}`} className="min-h-10 min-w-0" size="sm"
                disabled={isBusy || !profile} loading={isBusy} loadingText="Accepting…" onClick={() => act(acceptConnectionRequest)}>
                Accept
              </Button>
              <Button id={`btn-decline-${otherUid}`} className="min-h-10 min-w-0" variant="outline" size="sm"
                disabled={isBusy} loading={isBusy} loadingText="Declining…" onClick={() => act(rejectConnectionRequest)}>
                Decline
              </Button>
            </div>
          )}
          {profile && (
            <Link to={`/users/${otherUid}`}
              className={`${actionLink} border border-border-warm bg-surface text-ink hover:bg-stone-50 hover:border-stone-300`}>
              View Profile
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          )}
          {isOutgoing && !isConfirmingCancel && (
            <Button id={`btn-cancel-${otherUid}`} className="min-h-10 text-ink-muted" variant="ghost" size="sm"
              disabled={isBusy} onClick={() => setIsConfirmingCancel(true)}>
              Cancel Request
            </Button>
          )}
        </div>

        {(isConfirmingRemove || isConfirmingCancel) && (
          <div className="mt-3 rounded-xl border border-rose-100 bg-rose-50/60 p-3">
            <p className="text-sm font-medium text-ink">{isConfirmingRemove ? "Remove connection?" : "Cancel request?"}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button size="sm" variant="danger" className="min-w-0"
                id={isConfirmingRemove ? `btn-confirm-remove-${otherUid}` : `btn-confirm-cancel-${otherUid}`}
                disabled={isBusy}
                onClick={async () => {
                  await act(isConfirmingRemove ? removeConnection : cancelConnectionRequest);
                  setIsConfirmingRemove(false);
                  setIsConfirmingCancel(false);
                }}>
                {isConfirmingRemove ? (isBusy ? "Removing…" : "Remove") : (isBusy ? "Cancelling…" : "Cancel")}
              </Button>
              <Button size="sm" variant="outline" className="min-w-0" disabled={isBusy}
                onClick={() => { setIsConfirmingRemove(false); setIsConfirmingCancel(false); }}>
                {isConfirmingRemove ? "Cancel" : "Keep"}
              </Button>
            </div>
          </div>
        )}
      </div>

      {err && (
        <p className="mt-2 break-words text-xs text-rose-600" role="alert">
          {err}
        </p>
      )}
    </Card>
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
