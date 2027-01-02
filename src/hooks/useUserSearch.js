import { useState, useEffect, useCallback } from "react";
import { fetchAllUsers } from "../services/userService";

// The static portfolio uses a local in-memory directory, not a Firestore read.
export const DIRECTORY_LIMIT = import.meta.env.MODE === "portfolio" ? 200 : 100;

export function useUserSearch(searchTerm = "", options = {}) {
  const campusId = typeof options === "string" ? options : options?.campusId || null;
  const [debouncedTerm, setDebouncedTerm] = useState(searchTerm);
  const [retryTrigger, setRetryTrigger] = useState(0);
  const [scope, setScope] = useState(() => ({ campusId }));
  const [directory, setDirectory] = useState(null);

  // A → B → A must not reuse the previous A request or results.
  if (scope.campusId !== campusId) {
    setScope({ campusId });
  }

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedTerm(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const retry = useCallback(() => setRetryTrigger((prev) => prev + 1), []);

  // Legacy profiles retain the previous search-only behavior.
  const enabled = Boolean(campusId) || debouncedTerm.trim().length >= 2;

  // One bounded directory read for this mounted campus, not one per keystroke.
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchAllUsers(DIRECTORY_LIMIT, { campusId: scope.campusId })
      .then((users) => {
        if (active) setDirectory({ scope, retryTrigger, users, error: null });
      })
      .catch((err) => {
        if (active) setDirectory({
          scope, retryTrigger, users: [],
          error: err.message || "Failed to load students. Please try again.",
        });
      });
    return () => { active = false; };
  }, [scope, retryTrigger, enabled]);

  const isCurrent = directory?.scope === scope && scope.campusId === campusId
    && directory.retryTrigger === retryTrigger;
  const students = enabled && isCurrent ? directory.users : [];
  const term = debouncedTerm.trim().toLowerCase();
  const pendingSearch = searchTerm.trim() !== debouncedTerm.trim();
  const results = pendingSearch || term.length === 1 ? [] : students.filter((user) =>
    !term || [user.displayName, user.department, user.year, ...(Array.isArray(user.skills) ? user.skills : [])]
      .some((value) => typeof value === "string" && value.toLowerCase().includes(term))
  );

  return {
    results,
    students,
    isLoading: (enabled && !isCurrent) || pendingSearch,
    error: enabled && isCurrent ? directory.error : null,
    debouncedTerm,
    retry,
  };
}
