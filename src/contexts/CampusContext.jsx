/**
 * Milestone 18 — Unit 18.3: Client Services & Campus Context
 *
 * Client-side CampusContext and CampusProvider.
 * Provides the current authenticated user's campus identity and metadata to the application.
 */

import { useMemo } from "react";
import { CampusContext } from "./campusContextValue";
import { useAuth } from "../hooks/useAuth";
import { useCampusIdentity } from "../hooks/useCampusIdentity";

export { CampusContext };

export function CampusProvider({ children, value, initialCampusId = null }) {
  if (value) {
    return <CampusContext.Provider value={value}>{children}</CampusContext.Provider>;
  }

  return (
    <CampusProviderInternal initialCampusId={initialCampusId}>
      {children}
    </CampusProviderInternal>
  );
}

function CampusProviderInternal({ children, initialCampusId }) {
  let authUser = null;
  let authLoading = false;

  try {
    const auth = useAuth();
    authUser = auth?.user || null;
    authLoading = Boolean(auth?.loading);
  } catch {
    // Graceful fallback when rendered outside AuthProvider (e.g. standalone tests)
  }

  const { campus, campusId, loading, error, refreshCampus } =
    useCampusIdentity(authLoading ? null : authUser?.uid, initialCampusId);
  const contextValue = useMemo(
    () => ({ campus, campusId, loading: authLoading || loading, error, refreshCampus }),
    [campus, campusId, loading, error, refreshCampus, authLoading]
  );

  return <CampusContext.Provider value={contextValue}>{children}</CampusContext.Provider>;
}
