import { describe, expect, it } from "vitest";
import { LOCAL_PROJECT_ID, resolveFirebaseClientConfig } from "../../src/firebase/clientConfig.js";

const cloud = {
  VITE_FIREBASE_API_KEY: "test-cloud-web-api-key",
  VITE_FIREBASE_AUTH_DOMAIN: "test-cloud.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "test-cloud",
  VITE_FIREBASE_APP_ID: "1:123:web:cloudapp",
  VITE_FIREBASE_STORAGE_BUCKET: "test-cloud.firebasestorage.app",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "123",
};

describe("public Firebase configuration isolation", () => {
  it("always selects the synthetic project and credentials in emulator mode", () => {
    const r = resolveFirebaseClientConfig({...cloud,VITE_USE_FIREBASE_EMULATOR:"true"});
    expect(r.isConfigured).toBe(true);
    expect(r.isEmulator).toBe(true);
    expect(r.config.projectId).toBe(LOCAL_PROJECT_ID);
    expect(r.config.authDomain).toBe(`${LOCAL_PROJECT_ID}.firebaseapp.com`);
    expect(r.config.apiKey).not.toBe(cloud.VITE_FIREBASE_API_KEY);
    expect(r.config.appId).not.toBe(cloud.VITE_FIREBASE_APP_ID);
    expect(r.config.storageBucket).not.toBe(cloud.VITE_FIREBASE_STORAGE_BUCKET);
  });
  it("keeps explicit E2E mode local even if a parent environment sets the cloud flag", () => {
    const r = resolveFirebaseClientConfig({...cloud, MODE:"e2e", VITE_USE_FIREBASE_EMULATOR:"false"});
    expect(r.isEmulator).toBe(true);
    expect(r.config.projectId).toBe(LOCAL_PROJECT_ID);
  });
  it("fails closed for missing API key or app ID instead of using emulator values", () => {
    const r = resolveFirebaseClientConfig({...cloud,VITE_FIREBASE_API_KEY:" ",VITE_FIREBASE_APP_ID:undefined});
    expect(r.isConfigured).toBe(false);
    expect(r.missing).toEqual(["apiKey","appId"]);
    expect(r.config.apiKey).toBe("");
    expect(r.config.appId).toBe("");
  });
  it("rejects example values and fake emulator credentials outside emulator mode", () => {
    expect(resolveFirebaseClientConfig({...cloud,VITE_FIREBASE_API_KEY:"your_api_key_here"}).isConfigured).toBe(false);
    expect(resolveFirebaseClientConfig({...cloud,VITE_FIREBASE_APP_ID:"1:123456789:web:fakeAppId"}).isConfigured).toBe(false);
    expect(resolveFirebaseClientConfig({...cloud,VITE_FIREBASE_API_KEY:"AIzaSyFakeKeyForLocalEmulatorTestingOnly"}).isConfigured).toBe(false);
    expect(resolveFirebaseClientConfig({...cloud,VITE_FIREBASE_PROJECT_ID:LOCAL_PROJECT_ID}).isConfigured).toBe(false);
  });
  it("accepts explicitly supplied complete cloud configuration without contacting Firebase", () => {
    const r = resolveFirebaseClientConfig(cloud);
    expect(r.isConfigured).toBe(true);
    expect(r.missing).toEqual([]);
    expect(r.config.projectId).toBe(cloud.VITE_FIREBASE_PROJECT_ID);
    expect(r.config.apiKey).toBe(cloud.VITE_FIREBASE_API_KEY);
  });
});
