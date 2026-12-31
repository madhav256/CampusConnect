import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AuthContext } from "./authContextValue";
import {
  configureAuthPersistence,
  getAuthErrorMessage,
  loginWithEmail,
  logoutUser,
  sendPasswordReset,
  signUpWithEmail,
  subscribeToAuthChanges,
  toAuthUser,
} from "../services/authService";
import { createUserProfile } from "../services/userService";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [initializationError, setInitializationError] = useState(null);
  const [initializationAttempt, setInitializationAttempt] = useState(0);
  const isSigningUpRef = useRef(false);

  useEffect(() => {
    let unsubscribe = () => {};
    let isMounted = true;
    const reportInitializationFailure = (error) => {
      if (!isMounted) return;
      isMounted = false;
      clearTimeout(startupTimer);
      unsubscribe();
      unsubscribe = () => {};
      if (import.meta.env.DEV) console.error("Authentication initialization failed:", error);
      setUser(null);
      setInitializationError("We couldn't start sign-in. Check your connection and try again.");
      setLoading(false);
    };
    const startupTimer = setTimeout(() => {
      reportInitializationFailure(new Error("Authentication startup timed out"));
    }, 15000);

    async function initializeAuth() {
      try {
        await configureAuthPersistence();
        // StrictMode and retries can clean up while persistence is pending.
        if (!isMounted) return;
        unsubscribe = subscribeToAuthChanges((firebaseUser) => {
          if (isMounted) {
            clearTimeout(startupTimer);
            const authUser = toAuthUser(firebaseUser);
            setUser(authUser);
            setInitializationError(null);
            setLoading(false);
            if (authUser && !isSigningUpRef.current) {
              createUserProfile({
                uid: authUser.uid,
                displayName: authUser.name,
                email: authUser.email,
                photoURL: authUser.photoURL,
              }).catch(() => {});
            }
          }
        });
      } catch (error) {
        reportInitializationFailure(error);
      }
    }

    initializeAuth();

    return () => {
      isMounted = false;
      clearTimeout(startupTimer);
      unsubscribe();
    };
  }, [initializationAttempt]);

  const retryInitialization = useCallback(() => {
    setUser(null);
    setInitializationError(null);
    setLoading(true);
    setInitializationAttempt((attempt) => attempt + 1);
  }, []);

  const login = useCallback(async (credentials) => {
    setAuthError("");

    try {
      const loggedInUser = await loginWithEmail(credentials);
      setUser(loggedInUser);
      return loggedInUser;
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      throw new Error(message, { cause: error });
    }
  }, []);

  const signup = useCallback(async (credentials) => {
    setAuthError("");
    isSigningUpRef.current = true;

    try {
      const createdUser = await signUpWithEmail(credentials);
      await createUserProfile({
        uid: createdUser.uid,
        displayName: createdUser.name,
        email: createdUser.email,
        photoURL: createdUser.photoURL,
        ...(credentials.campusId ? { campusId: credentials.campusId } : {}),
      });
      setUser(createdUser);
      return createdUser;
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      throw new Error(message, { cause: error });
    } finally {
      isSigningUpRef.current = false;
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError("");

    try {
      await logoutUser();
      setUser(null);
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      throw new Error(message, { cause: error });
    }
  }, []);

  const resetPassword = useCallback(async (email) => {
    setAuthError("");

    try {
      await sendPasswordReset(email);
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      throw new Error(message, { cause: error });
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      authError,
      initializationError,
      retryInitialization,
      login,
      signup,
      logout,
      resetPassword,
    }),
    [authError, initializationError, retryInitialization, loading, login, logout, resetPassword, signup, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
