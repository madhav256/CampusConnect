import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { testEnvironment, resetFirestore, closeTestEnvironment } from "./testEnv.js";
import { campusFixture, userFixture, publicProfileFixture, directoryIndexFixture } from "./fixtures.js";
import { APEX_CAMPUS_ID as A, ST_JUDE_CAMPUS_ID as B } from "../../src/constants.js";

const uid = "scope-student";
const ts = () => firebase.firestore.FieldValue.serverTimestamp();
const removeField = () => firebase.firestore.FieldValue.delete();
const authDb = (id = uid) =>
  testEnvironment.authenticatedContext(id, { email: `${id}@example.test` }).firestore();
const doc = (db, collection, id = uid) => db.collection(collection).doc(id);
const campus = (value) => value ? { campusId: value } : {};

async function seedProfile({ accountCampus = A, publicCampus = accountCampus, indexCampus = publicCampus, discoverable = true } = {}) {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = db.batch();
    batch.set(doc(db, "users"), userFixture(uid, { ...campus(accountCampus), isDiscoverable: discoverable }));
    batch.set(doc(db, "publicProfiles"), publicProfileFixture(uid, campus(publicCampus)));
    if (discoverable) batch.set(doc(db, "directoryIndex"), directoryIndexFixture(uid, campus(indexCampus)));
    await batch.commit();
  });
}

function signup(accountCampus, publicCampus, indexCampus, discoverable = true) {
  const db = authDb();
  const batch = db.batch();
  batch.set(doc(db,"users"),userFixture(uid,{...campus(accountCampus),isDiscoverable:discoverable,createdAt:ts(),updatedAt:ts()}));
  batch.set(doc(db,"publicProfiles"),publicProfileFixture(uid,campus(publicCampus)));
  if (discoverable) batch.set(doc(db,"directoryIndex"),directoryIndexFixture(uid,{...campus(indexCampus),updatedAt:ts()}));
  return batch.commit();
}

function updateProjection(db, pubChanges, dirChanges) {
  const batch = db.batch();
  batch.update(doc(db,"publicProfiles"),pubChanges);
  batch.update(doc(db,"directoryIndex"),{...dirChanges,updatedAt:ts()});
  return batch.commit();
}

beforeEach(async () => {
  await resetFirestore();
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await doc(db,"campuses",A).set(campusFixture(A));
    await doc(db,"campuses",B).set(campusFixture(B));
  });
});
afterAll(closeTestEnvironment);

describe("Campus consistency across own profile projections", () => {
  it("accepts valid scoped registration and matched profile edits", async () => {
    await assertSucceeds(signup(A,A,A));
    const db = authDb();
    await assertSucceeds(updateProjection(db,{displayName:"Updated Name"},{displayName:"Updated Name"}));
    expect((await doc(db,"publicProfiles").get()).data().campusId).toBe(A);
  });
  it("allows intentionally unscoped legacy registrations and ordinary matched edits", async () => {
    await assertSucceeds(signup(null,null,null));
    const db = authDb();
    await assertSucceeds(updateProjection(db,{displayName:"Legacy Name"},{displayName:"Legacy Name"}));
    expect((await doc(db,"directoryIndex").get()).data()).not.toHaveProperty("campusId");
  });
  it.each([[A,B,B],[A,null,null],[null,A,A],[A,A,B],[A,A,null],[null,null,B]])(
    "rejects inconsistent account/public/directory campus at registration (%s / %s / %s)", async (a,b,c) => {
      await assertFails(signup(a,b,c));
    }
  );
  it("rejects a scoped profile and directory campus change or removal after registration", async () => {
    await seedProfile();
    const db = authDb();
    await assertFails(updateProjection(db,{campusId:B},{campusId:B}));
    await assertFails(updateProjection(db,{campusId:removeField()},{campusId:removeField()}));
    await assertFails(doc(db,"directoryIndex").update({campusId:B,updatedAt:ts()}));
    await assertFails(doc(db,"directoryIndex").update({campusId:removeField(),updatedAt:ts()}));
    expect((await doc(db,"users").get()).data().campusId).toBe(A);
  });
  it("prevents a legacy unscoped account from adding scope only to projections", async () => {
    await seedProfile({accountCampus:null});
    const db = authDb();
    await assertFails(updateProjection(db,{campusId:A},{campusId:A}));
    await assertFails(doc(db,"directoryIndex").update({campusId:A,updatedAt:ts()}));
  });
  it("repairs missing legacy projection scope using the existing authoritative account campus", async () => {
    await seedProfile({accountCampus:A,publicCampus:null,indexCampus:null});
    const db = authDb();
    await assertSucceeds(updateProjection(db,{campusId:A},{campusId:A}));
    expect((await doc(db,"directoryIndex").get()).data().campusId).toBe(A);
  });
  it("preserves undiscoverable profiles and blocks a hidden profile campus mutation", async () => {
    await assertSucceeds(signup(A,A,null,false));
    const db = authDb();
    await assertSucceeds(doc(db,"publicProfiles").update({bio:"Legitimate update"}));
    await assertFails(doc(db,"publicProfiles").update({campusId:B}));
    await assertFails(doc(db,"publicProfiles").update({campusId:removeField()}));
    await assertFails(doc(db,"directoryIndex").set(directoryIndexFixture(uid,{campusId:A,updatedAt:ts()})));
  });
  it("permits disabling and re-enabling discoverability with the correct campus", async () => {
    await seedProfile();
    const db = authDb();
    let batch = db.batch();
    batch.update(doc(db,"users"),{isDiscoverable:false,updatedAt:ts()});
    batch.delete(doc(db,"directoryIndex"));
    await assertSucceeds(batch.commit());
    batch = db.batch();
    batch.update(doc(db,"users"),{isDiscoverable:true,updatedAt:ts()});
    batch.set(doc(db,"directoryIndex"),directoryIndexFixture(uid,{campusId:A,updatedAt:ts()}));
    await assertSucceeds(batch.commit());
    expect((await doc(db,"directoryIndex").get()).data().campusId).toBe(A);
  });
});
