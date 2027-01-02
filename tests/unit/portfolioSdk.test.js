import { describe, it, expect } from "vitest";
import * as sdk from "../../src/portfolio/localSdk.js";
import { CAMPUS_LIST } from "../../src/data/campuses.js";
import { buildPortfolioFixtures } from "../../src/portfolio/fixtures.js";
import { resolveFirebaseClientConfig } from "../../src/firebase/clientConfig.js";

const db = sdk.getFirestore();
describe("isolated portfolio adapter", () => {
  it("ignores all cloud values, only exposes fictional identities", () => {
    expect(resolveFirebaseClientConfig({ MODE: "portfolio", VITE_FIREBASE_PROJECT_ID: "real" })).toEqual({
      isEmulator: false, config: {}, missing: [], isConfigured: true,
    });
    const fixtures = buildPortfolioFixtures(1000000000000);
    expect([...fixtures].filter(([key]) => key.startsWith("users/") && key.split("/").length === 2).every(([, value]) => value.email.endsWith(".example"))).toBe(true);
    expect(fixtures.get("posts/demo-post-1").createdAt).toEqual(new Date(1000000000000 - 24 * 60000));
    expect(sdk.getAuth().currentUser.email).toBe("alex@demo.example");
  });

  it("uses the fictional campus registry and consistent community/event labels without changing shared fixture IDs", () => {
    const fixtures = buildPortfolioFixtures(1000000000000);
    const campuses = CAMPUS_LIST.map(campus => fixtures.get("campuses/" + campus.id));
    expect(campuses.map(campus => campus.name)).toEqual(["North Campus", "South Campus"]);
    expect(campuses.every(campus => campus.domain.endsWith(".example"))).toBe(true);
    expect(campuses.map(campus => campus.id)).toEqual(CAMPUS_LIST.map(campus => campus.id));
    expect(fixtures.get("publicProfiles/e2e-student-st-jude").campusId).toBe(CAMPUS_LIST[1].id);
    for (const [path, record] of fixtures) {
      if (!/^(campuses|communities|events)\//.test(path)) continue;
      expect([record.name, record.title, record.description, record.organizerName, record.location?.city, typeof record.location === "string" && record.location].join(" ")).not.toMatch(/Apex|St\. Jude|Bengaluru|Mumbai/);
      if (path.startsWith("events/")) {
        expect(record.organizerName).toBe(fixtures.get("communities/" + record.communityId).name);
      }
    }
    expect(CAMPUS_LIST[0].name).toBe("Apex Institute of Technology");
  });

  it("refreshes the fictional identity on profile edits and respects unsubscribe", async () => {
    const auth = sdk.getAuth();
    const previous = auth.currentUser.displayName;
    const names = [];
    const stop = sdk.onAuthStateChanged(auth, (user) => names.push(user.displayName));
    try {
      await Promise.resolve();
      await sdk.updateProfile(auth.currentUser, { displayName: "Avery Chen" });
      await sdk.updateProfile(auth.currentUser, { displayName: "Avery Chen" });
      expect(names).toEqual([previous, "Avery Chen"]);
    } finally {
      stop();
      await sdk.updateProfile(auth.currentUser, { displayName: previous });
    }
    expect(names).toEqual([previous, "Avery Chen"]);
  });

  it("rejects real account and callable operations", async () => {
    await expect(sdk.createUserWithEmailAndPassword()).rejects.toThrow("Portfolio demo");
    await expect(sdk.signInWithEmailAndPassword()).rejects.toThrow("Portfolio demo");
    await expect(sdk.sendPasswordResetEmail()).rejects.toThrow("Portfolio demo");
    await expect(sdk.httpsCallable()()).rejects.toThrow("Portfolio demo");
  });

  it("filters direct children, sorts equal timestamps and preserves cursor boundaries", async () => {
    const col = sdk.collection(db, "testPagination");
    for (const id of ["a", "b", "c"]) await sdk.setDoc(sdk.doc(col, id), { campusId: "a", createdAt: new Date(1234) });
    await sdk.setDoc(sdk.doc(col, "other"), { campusId: "b", createdAt: new Date(1234) });
    await sdk.setDoc(sdk.doc(db, "testPagination", "a", "children", "sub"), { campusId: "a", createdAt: new Date(1234) });
    const base = sdk.query(col, sdk.where("campusId", "==", "a"), sdk.orderBy("createdAt", "desc"));
    const first = await sdk.getDocs(sdk.query(base, sdk.limit(2)));
    expect(first.docs.map(d => d.id)).toEqual(["c", "b"]);
    expect((await sdk.getDocs(sdk.query(base, sdk.startAfter(first.docs[1])))).docs.map(d => d.id)).toEqual(["a"]);
    expect((await sdk.getDocs(sdk.query(base, sdk.endBefore(first.docs[1])))).docs.map(d => d.id)).toEqual(["c"]);
    expect((await sdk.getCountFromServer(base)).data()).toEqual({ count: 3 });
  });

  it("commits atomically, serializes transactions and notifies only changed snapshots", async () => {
    const col = sdk.collection(db, "testTx");
    const a = sdk.doc(col, "a"), b = sdk.doc(col, "b");
    await sdk.setDoc(a, { count: 0, nested: { a: 0, b: 3 } });
    const changes = [];
    const stop = sdk.onSnapshot(a, (snapshot) => changes.push(snapshot.data().count));
    await Promise.resolve();
    const batch = sdk.writeBatch();
    batch.update(a, { count: sdk.increment(1) });
    batch.update(b, { count: 1 });
    await expect(batch.commit()).rejects.toThrow("not found");
    expect((await sdk.getDoc(a)).data().count).toBe(0);
    await Promise.all([1, 2].map(() => sdk.runTransaction(db, async tx => {
      const snapshot = await tx.get(a);
      tx.update(a, { count: snapshot.data().count + 1, "nested.a": sdk.increment(1), updatedAt: sdk.serverTimestamp() });
    })));
    await sdk.setDoc(b, { count: 4 });
    expect(changes).toEqual([0, 1, 2]);
    const result = (await sdk.getDoc(a)).data();
    expect(result.nested).toEqual({ a: 2, b: 3 });
    expect(result.updatedAt).toBeInstanceOf(Date);
    stop();
    await sdk.updateDoc(a, { count: 3 });
    expect(changes).toEqual([0, 1, 2]);
  });
});
