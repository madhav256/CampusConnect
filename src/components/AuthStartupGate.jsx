import { AlertTriangle, Loader2 } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import Button from "./ui/Button";
import Card from "./ui/Card";

export default function AuthStartupGate({ children }) {
  const { loading, initializationError, retryInitialization } = useAuth();

  if (initializationError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-4 py-12 text-ink">
        <Card className="w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-100 bg-amber-50 text-amber-700">
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-2xl font-bold">Unable to connect</h1>
          <p role="alert" className="mt-3 text-sm leading-relaxed text-ink-muted">{initializationError}</p>
          <Button className="mt-6 w-full" onClick={retryInitialization}>Try again</Button>
          <p className="mt-3 text-xs text-ink-muted">Your account has not been changed.</p>
        </Card>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper text-ink">
        <Loader2 className="h-8 w-8 animate-spin text-terracotta-600" aria-hidden="true" />
        <p role="status" className="text-sm font-medium text-ink-muted">Checking your session…</p>
      </main>
    );
  }

  return children;
}
