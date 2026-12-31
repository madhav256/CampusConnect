import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeTestEnvironment, resetFirestore, testEnvironment } from "./testEnv.js";
import { notificationFixture, TEST_UIDS } from "./fixtures.js";

const timestamp = firebase.firestore.Timestamp.fromMillis(1_700_000_000_000);
const recipient = TEST_UIDS.bob;
const inbox = (context) => context.firestore().collection("users").doc(recipient).collection("notifications");

beforeEach(async () => {
  await resetFirestore();
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const ref = inbox(context);
    await Promise.all(["history-a", "history-b", "history-c"].map((id) =>
      ref.doc(id).set(notificationFixture(recipient, TEST_UIDS.alice, { id, createdAt: timestamp }))));
  });
});
afterAll(closeTestEnvironment);

describe("Notification history queries", () => {
  it("paginates equal timestamps without allowing another user's inbox page", async () => {
    const query = (uid) => inbox(testEnvironment.authenticatedContext(uid)).orderBy("createdAt", "desc");
    const first = await query(recipient).limit(2).get();
    const second = await query(recipient).startAfter(first.docs.at(-1)).limit(2).get();
    expect([...first.docs, ...second.docs].map((doc) => doc.id)).toEqual(["history-c", "history-b", "history-a"]);
    await expect(query(TEST_UIDS.alice).startAfter(timestamp).limit(2).get()).rejects.toMatchObject({ code: "permission-denied" });
  });
});
