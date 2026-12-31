import { test, expect } from "@playwright/test";
import { E2E_USERS } from "./fixtures/testUsers.js";
import { loginAs } from "./helpers/auth.js";
import {
  resetCleanPair,
  resetMessagingPairAB,
  createPendingRequest,
  db,
} from "./helpers/firestoreState.js";

test.describe("Connections & Relationships Regression (Unit 17.3)", () => {
  test.beforeEach(async () => {
    // Ensure clean state between A and C before each test in this suite
    await resetCleanPair(E2E_USERS.studentA.uid, E2E_USERS.studentC.uid);
  });

  test("A1: Send connection request from student profile", async ({ page }) => {
    await loginAs(page, E2E_USERS.studentA);

    await page.goto(`/users/${E2E_USERS.studentC.uid}`);
    await expect(page.getByRole("heading", { name: E2E_USERS.studentC.displayName })).toBeVisible();

    const connectBtn = page.locator("#btn-connect");
    await expect(connectBtn).toBeVisible();
    await expect(connectBtn).toHaveText("Connect");

    await connectBtn.click();

    // Verify transition to pending request state
    await expect(page.getByText("Request Sent")).toBeVisible();
    await expect(page.locator("#btn-cancel-request")).toBeVisible();
    await expect(connectBtn).not.toBeVisible();
  });

  test("A2: View pending outgoing request in Connections page", async ({ page }) => {
    await loginAs(page, E2E_USERS.studentA);

    // Send request to Student C first
    await page.goto(`/users/${E2E_USERS.studentC.uid}`);
    await page.locator("#btn-connect").click();
    await expect(page.getByText("Request Sent")).toBeVisible();

    // Navigate to Connections page
    await page.goto("/connections");
    await expect(page.getByRole("heading", { name: "Connections", exact: true })).toBeVisible();

    // Switch to Requests tab
    await page.locator("#tab-requests").click();

    // Outgoing request to Casey Morgan should be listed
    await expect(page.getByRole("heading", { name: /sent \(1\)/i })).toBeVisible();
    await expect(page.getByText(E2E_USERS.studentC.displayName)).toBeVisible();
    await expect(page.locator(`#btn-cancel-${E2E_USERS.studentC.uid}`)).toBeVisible();
  });

  test("A3: Cancel pending outgoing request from Connections page", async ({ page }) => {
    await loginAs(page, E2E_USERS.studentA);

    // Send request to Student C first
    await page.goto(`/users/${E2E_USERS.studentC.uid}`);
    await page.locator("#btn-connect").click();
    await expect(page.getByText("Request Sent")).toBeVisible();

    // Navigate to Connections page
    await page.goto("/connections");
    await page.locator("#tab-requests").click();

    const cancelBtn = page.locator(`#btn-cancel-${E2E_USERS.studentC.uid}`);
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.click();

    const confirmCancelBtn = page.locator(`#btn-confirm-cancel-${E2E_USERS.studentC.uid}`);
    await expect(confirmCancelBtn).toBeVisible();
    await confirmCancelBtn.click();

    // Should now show empty sent requests state
    await expect(page.getByText("No sent requests")).toBeVisible();
    await expect(page.getByRole("heading", { name: /sent \(0\)/i })).toBeVisible();
  });

  test("highlights incoming requests and links directly to student discovery", async ({ page }) => {
    await createPendingRequest(E2E_USERS.studentC, E2E_USERS.studentA);
    await loginAs(page, E2E_USERS.studentA);
    await page.goto("/connections");
    await expect(page.getByText("1 incoming request", { exact: true })).toBeVisible();
    await expect(page.getByText(E2E_USERS.studentC.displayName, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Review requests" }).click();
    await expect(page.getByText(E2E_USERS.studentC.displayName, { exact: true })).toBeVisible();
    await expect(page.locator(`#btn-accept-${E2E_USERS.studentC.uid}`)).toBeVisible();
    await page.getByRole("link", { name: "Find students" }).click();
    await expect(page.getByRole("heading", { name: "Discover Students" })).toBeVisible();
  });

  test("loads profile cards in pages instead of mounting every relationship", async ({ page }) => {
    await resetMessagingPairAB();
    const student = E2E_USERS.studentA;
    const ids = Array.from({ length: 13 }, (_, i) => `e2e-network-page-${String(i).padStart(2, "0")}`);
    const batch = db.batch();
    for (const uid of ids) {
      const users = [student.uid, uid].sort();
      batch.set(db.collection("publicProfiles").doc(uid), {
        uid, campusId: student.campusId, displayName: `Network Student ${uid.slice(-2)}`,
        department: "Computer Science", year: "Senior", skills: [],
      });
      batch.set(db.collection("connections").doc(users.join("_")), {
        users, senderId: student.uid, receiverId: uid, status: "accepted", campusId: student.campusId,
        createdAt: new Date(), updatedAt: new Date(),
      });
    }
    await batch.commit();
    try {
      await loginAs(page, student);
      await page.goto("/connections");
      await expect(page.getByTestId("relationship-card")).toHaveCount(12);
      await page.getByRole("button", { name: "Show more" }).click();
      await expect(page.getByTestId("relationship-card")).toHaveCount(14);
      await expect(page.getByRole("button", { name: "Show more" })).toHaveCount(0);
    } finally {
      const cleanup = db.batch();
      for (const uid of ids) {
        cleanup.delete(db.collection("publicProfiles").doc(uid));
        cleanup.delete(db.collection("connections").doc([student.uid, uid].sort().join("_")));
      }
      await cleanup.commit();
    }
  });

  test("quick connect opens one classmate panel, sends only on explicit click and shows current status", async ({ page }) => {
    const a = E2E_USERS.studentA;
    const c = E2E_USERS.studentC;
    await resetMessagingPairAB();
    try {
      await loginAs(page, a);
      await page.goto("/discover");
      await expect(page.getByRole("heading", { name: c.displayName })).toBeVisible();
      await expect(page.getByRole("button", { name: `Connect with ${a.displayName}` })).toHaveCount(0);
      await page.getByRole("button", { name: `Connect with ${c.displayName}` }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("button", { name: "Send connection request" })).toBeVisible();
      expect((await db.collection("connections").doc([a.uid,c.uid].sort().join("_")).get()).exists).toBe(false);
      await dialog.getByRole("button", { name: "Send connection request" }).click();
      await expect(dialog.getByText("Request sent", { exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole("button", { name: `Connect with ${c.displayName}` })).toBeFocused();
      await page.getByRole("button", { name: `Connect with ${E2E_USERS.studentB.displayName}` }).click();
      await expect(dialog.getByText("Connected", { exact: true })).toBeVisible();
      await expect(dialog.getByRole("link", { name: "Message student" })).toHaveAttribute("href", `/messages/${a.uid}_${E2E_USERS.studentB.uid}`);
      await dialog.getByRole("button", { name: "Done" }).click();
      await page.getByRole("button", { name: `Connect with ${c.displayName}` }).click();
      await expect(dialog.getByText("Request sent", { exact: true })).toBeVisible();
    } finally {
      await resetCleanPair(a.uid,c.uid);
    }
  });

  test("quick connect accepts an existing incoming request from the directory", async ({ page }) => {
    const a = E2E_USERS.studentA;
    const c = E2E_USERS.studentC;
    await createPendingRequest(c, a);
    try {
      await loginAs(page, a);
      await page.goto("/discover");
      await page.getByRole("button", { name: `Connect with ${c.displayName}` }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByText("Incoming request", { exact: true })).toBeVisible();
      await dialog.getByRole("button", { name: "Accept request" }).click();
      await expect(dialog.getByText("Connected", { exact: true })).toBeVisible();
      expect((await db.collection("connections").doc([a.uid,c.uid].sort().join("_")).get()).data().status).toBe("accepted");
    } finally {
      await resetCleanPair(a.uid,c.uid);
    }
  });

  test("A4: View accepted connection and message link", async ({ page }) => {
    // Restore deterministic A-B accepted connection
    await resetMessagingPairAB();

    await loginAs(page, E2E_USERS.studentA);

    // Verify in Connections page
    await page.goto("/connections");
    await page.locator("#tab-connections").click();

    await expect(page.getByText(E2E_USERS.studentB.displayName)).toBeVisible();
    const messageLink = page.locator(`#btn-message-${E2E_USERS.studentB.uid}`);
    await expect(messageLink).toBeVisible();
    await expect(messageLink).toHaveAttribute(
      "href",
      `/messages/${E2E_USERS.studentA.uid}_${E2E_USERS.studentB.uid}`
    );

    // Verify on Jordan Taylor's public profile
    await page.goto(`/users/${E2E_USERS.studentB.uid}`);
    await expect(page.getByText("Connected")).toBeVisible();
    const profileMessageBtn = page.locator("#btn-message-student");
    await expect(profileMessageBtn).toBeVisible();
    await expect(profileMessageBtn).toHaveAttribute(
      "href",
      `/messages/${E2E_USERS.studentA.uid}_${E2E_USERS.studentB.uid}`
    );
  });
});
