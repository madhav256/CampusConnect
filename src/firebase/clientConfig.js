/** Resolve only the public Firebase web configuration, never server credentials. */
export const LOCAL_PROJECT_ID = "demo-campusconnect-rules-test";

const EMULATOR_CONFIG = Object.freeze({
  apiKey: "AIzaSyFakeKeyForLocalEmulatorTestingOnly",
  authDomain: `${LOCAL_PROJECT_ID}.firebaseapp.com`,
  projectId: LOCAL_PROJECT_ID,
  storageBucket: `${LOCAL_PROJECT_ID}.firebasestorage.app`,
  messagingSenderId: "123456789",
  appId: "1:123456789:web:fakeAppId",
});

const REQUIRED = ["apiKey", "authDomain", "projectId", "appId"];
const isPlaceholder = (value) => !value || /^your_/i.test(value) ||
  /fake(?:key|appid)/i.test(value);

function readValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * In emulator mode, ignore all cloud project values, including inherited env
 * variables. In cloud mode, never silently substitute emulator credentials.
 */
export function resolveFirebaseClientConfig(env = {}) {
  if (env.MODE === "portfolio") return { isEmulator: false, config: {}, missing: [], isConfigured: true };
  const isEmulator = env.MODE === "e2e" || env.VITE_USE_FIREBASE_EMULATOR === "true";
  if (isEmulator) {
    return { isEmulator, config: { ...EMULATOR_CONFIG }, missing: [], isConfigured: true };
  }

  const config = {
    apiKey: readValue(env.VITE_FIREBASE_API_KEY),
    authDomain: readValue(env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: readValue(env.VITE_FIREBASE_PROJECT_ID),
    storageBucket: readValue(env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: readValue(env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    appId: readValue(env.VITE_FIREBASE_APP_ID),
  };
  const missing = REQUIRED.filter((name) => isPlaceholder(config[name]));
  if (config.projectId.startsWith("demo-")) missing.push("non-emulator projectId");
  return { isEmulator, config, missing, isConfigured: missing.length === 0 };
}
