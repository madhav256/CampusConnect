import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getCountFromServer, collection, query, where } from "firebase/firestore";
import { closeTestEnvironment, resetFirestore, testEnvironment } from "./testEnv.js";
import { userFixture, communityMemberFixture, postFixture, TEST_UIDS } from "./fixtures.js";
import { APEX_CAMPUS_ID, ST_JUDE_CAMPUS_ID } from "../../src/constants.js";

const club = "apex-ai-club";
const otherClub = "st-jude-med";
const readAs = (uid) => testEnvironment.authenticatedContext(uid).firestore();
const aggregate = (db, collectionId, campusId, communityId, activeOnly = false) =>
  getCountFromServer(query(collection(db, collectionId), where("campusId", "==", campusId), where("communityId", "==", communityId), ...(activeOnly ? [where("status", "==", "active")] : [])));

beforeEach(async () => {
  await resetFirestore();
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = db.batch();
    batch.set(db.collection("users").doc(TEST_UIDS.alice), userFixture(TEST_UIDS.alice, { campusId: APEX_CAMPUS_ID }));
    batch.set(db.collection("users").doc(TEST_UIDS.bob), userFixture(TEST_UIDS.bob, { campusId: ST_JUDE_CAMPUS_ID }));
    for (const [uid, status] of [["active-a", "active"], ["active-b", "active"], ["pending", "pending"], ["removed", "removed"]]) {
      batch.set(db.collection("communityMembers").doc(`${club}_${uid}`), communityMemberFixture(club, uid, { status }));
    }
    batch.set(db.collection("communityMembers").doc(`${otherClub}_other`), communityMemberFixture(otherClub, "other", { campusId: ST_JUDE_CAMPUS_ID }));
    for (const [id, campusId, communityId] of [["p1", APEX_CAMPUS_ID, club], ["p2", APEX_CAMPUS_ID, club], ["p3", APEX_CAMPUS_ID, "another-club"], ["p4", ST_JUDE_CAMPUS_ID, otherClub]]) {
      batch.set(db.collection("posts").doc(id), postFixture(id, TEST_UIDS.alice, { campusId, communityId }));
    }
    await batch.commit();
  });
});
afterAll(closeTestEnvironment);

describe("Tenant-scoped community count queries", () => {
  it("counts only active memberships and only the selected community's posts", async () => {
    const db = readAs(TEST_UIDS.alice);
    expect((await aggregate(db, "communityMembers", APEX_CAMPUS_ID, club, true)).data().count).toBe(2);
    expect((await aggregate(db, "posts", APEX_CAMPUS_ID, club)).data().count).toBe(2);
    expect((await aggregate(db, "posts", APEX_CAMPUS_ID, "empty-club")).data().count).toBe(0);
  });
  it("denies both other-campus aggregate queries", async () => {
    const db = readAs(TEST_UIDS.alice);
    await expect(aggregate(db, "communityMembers", ST_JUDE_CAMPUS_ID, otherClub, true)).rejects.toMatchObject({ code: "permission-denied" });
    await expect(aggregate(db, "posts", ST_JUDE_CAMPUS_ID, otherClub)).rejects.toMatchObject({ code: "permission-denied" });
  });
});
