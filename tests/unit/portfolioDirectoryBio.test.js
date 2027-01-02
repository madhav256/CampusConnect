import { describe, expect, it } from "vitest";
import * as sdk from "../../src/portfolio/localSdk.js";

describe("fictional directory bio join", () => {
  const db = sdk.getFirestore();
  const north = "apex-university";
  const south = "st-jude-university";
  const uid = "e2e-student-a";

  it("retrieves current bio only for active-campus directory members", async () => {
    const profileRef = sdk.doc(db, "publicProfiles", uid);
    const directoryRef = sdk.doc(db, "directoryIndex", uid);
    const accountRef = sdk.doc(db, "users", uid);
    const originalAccount = (await sdk.getDoc(accountRef)).data();
    const originalProfile = (await sdk.getDoc(profileRef)).data();
    const originalDirectory = (await sdk.getDoc(directoryRef)).data();
    expect(sdk.getPortfolioDirectoryBio(uid, north)).toBe(originalProfile.bio);
    expect(sdk.getPortfolioDirectoryBio("demo-student-001", north)).toBeTruthy();

    try {
      await sdk.updateDoc(profileRef, { bio: "Updated portfolio-only bio." });
      expect(sdk.getPortfolioDirectoryBio(uid, north)).toBe("Updated portfolio-only bio.");
      await sdk.deleteDoc(directoryRef);
      expect(sdk.getPortfolioDirectoryBio(uid, north)).toBe("");
      await sdk.setDoc(directoryRef, originalDirectory);
      await sdk.updateDoc(accountRef, { isDiscoverable: false });
      expect(sdk.getPortfolioDirectoryBio(uid, north)).toBe("");
      await sdk.setDoc(accountRef, originalAccount);
      await sdk.updateDoc(profileRef, { campusId: south });
      expect(sdk.getPortfolioDirectoryBio(uid, north)).toBe("");
    } finally {
      await sdk.setDoc(accountRef, originalAccount);
      await sdk.setDoc(directoryRef, originalDirectory);
      await sdk.setDoc(profileRef, originalProfile);
    }
  });

  it("returns no bio for another campus, a missing student, or legacy scope", () => {
    expect(sdk.getPortfolioDirectoryBio("e2e-student-st-jude", south)).toBe("");
    expect(sdk.getPortfolioDirectoryBio("e2e-student-st-jude", north)).toBe("");
    expect(sdk.getPortfolioDirectoryBio("missing-student", north)).toBe("");
    expect(sdk.getPortfolioDirectoryBio(uid, null)).toBe("");
  });
});
