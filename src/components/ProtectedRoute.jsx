import { Fragment, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useOptionalCampus } from "../hooks/useCampus";
import Button from "./ui/Button";
import Card from "./ui/Card";
import { AlertTriangle, Loader2 } from "lucide-react";

export default function ProtectedRoute({ children }) {
  const { user, loading, logout } = useAuth();
  const campus = useOptionalCampus();
  const location = useLocation();
  const [signOutError, setSignOutError] = useState(null);
  const [signingOut, setSigningOut] = useState(false);

  if (loading || (user && campus?.loading)) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper px-4 text-ink">
        <Loader2 className="h-8 w-8 animate-spin text-terracotta-600" aria-hidden="true" />
        <p role="status" className="text-sm text-ink-muted">{loading ? "Checking authentication..." : "Loading your campus…"}</p>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/" replace state={{ from: location }} />;
  }

  if (campus?.error) {
    const handleSignOut = async () => {
      setSigningOut(true);
      setSignOutError(null);
      try {
        await logout();
      } catch {
        setSignOutError("Could not sign out. Try again.");
      } finally {
        setSigningOut(false);
      }
    };
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-4 text-ink">
        <Card className="w-full max-w-md text-center p-8">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
          <h1 className="mt-4 font-serif text-2xl font-bold">Unable to load your campus</h1>
          <p role="alert" className="mt-3 text-sm text-ink-muted">{campus.error}</p>
          {signOutError && <p role="alert" className="mt-2 text-sm text-rose-700">{signOutError}</p>}
          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={campus.refreshCampus} disabled={signingOut}>Try again</Button>
            <Button variant="outline" onClick={handleSignOut} loading={signingOut}>Sign out</Button>
          </div>
        </Card>
      </main>
    );
  }

  // Isolate mounted page state when either the authenticated user or their
  // confirmed campus changes. Firestore rules remain the authority boundary.
  return <Fragment key={JSON.stringify([user.uid, campus?.campusId || null])}>{children}</Fragment>;
}
