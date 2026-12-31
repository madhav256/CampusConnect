import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getFunctions, connectFunctionsEmulator } from "firebase/functions";

import { resolveFirebaseClientConfig } from "./clientConfig.js";

const resolved = resolveFirebaseClientConfig(import.meta.env);
const { isEmulator } = resolved;

export const firebaseConfig = resolved.config;
export const isFirebaseConfigured = resolved.isConfigured;

export const firebaseApp = isFirebaseConfigured
  ? initializeApp(firebaseConfig)
  : null;

export const auth = firebaseApp ? getAuth(firebaseApp) : null;

export const db = firebaseApp ? getFirestore(firebaseApp) : null;

export const functions = firebaseApp ? getFunctions(firebaseApp) : null;

if (firebaseApp && isEmulator) {
  if (db && !db._emulatorConfigured) {
    try {
      connectFirestoreEmulator(db, "localhost", 8080);
      db._emulatorConfigured = true;
    } catch {
      // Ignore if already connected in hot reload
    }
  }
  if (auth && !auth._emulatorConfigured) {
    try {
      connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
      auth._emulatorConfigured = true;
    } catch {
      // Ignore if already connected in hot reload
    }
  }
  if (functions && !functions._emulatorConfigured) {
    try {
      connectFunctionsEmulator(functions, "localhost", 5001);
      functions._emulatorConfigured = true;
    } catch {
      // Ignore if already connected in hot reload
    }
  }
}
