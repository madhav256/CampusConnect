/**
 * Milestone 19 — Unit 19.7: Community Feed & Content UI E2E Test Suite
 *
 * Validates community discovery, detail navigation, member-gated posting,
 * and real-time community feed updates.
 */

import { test, expect } from "@playwright/test";
import { E2E_USERS } from "./fixtures/testUsers.js";
import { loginAs } from "./helpers/auth.js";

test.describe("Milestone 19 — Unit 19.7: Community Discovery & Feed Interactions", () => {
  test("Active member discovers community, creates a community post, and views it in the community feed", async ({
    page,
  }) => {
    // 1. Log in as studentA (active admin/member of Apex AI club)
    await loginAs(page, E2E_USERS.studentA);

    // 2. Open /communities discovery page
    await page.goto("/communities");
    await expect(page.getByRole("heading", { name: "Campus Communities" })).toBeVisible();

    // 3. Click the Apex AI & Robotics Society card to navigate to detail
    const aiClubCard = page.locator("[data-testid='community-card-apex-ai-club']");
    await expect(aiClubCard).toBeVisible();
    await expect(aiClubCard.getByTestId("community-card-members")).toHaveText(/^[0-9]+ members?$/);
    await expect(aiClubCard.getByTestId("community-card-posts")).toHaveText(/^[0-9]+ posts?$/);
    await aiClubCard.click();

    // 4. Verify landing on /communities/apex-ai-club
    await page.waitForURL("**/communities/apex-ai-club");
    await expect(page.locator("[data-testid='community-hero-name']")).toContainText("Apex AI & Robotics Society");

    // 5. Verify active member sees the post composer
    const composerTextarea = page.locator("#community-post-content");
    await expect(composerTextarea).toBeVisible();

    // Count before creation, from the server rather than seeded metadata.
    const memberCount = page.getByTestId("community-stat-members");
    const postCount = page.getByTestId("community-stat-posts");
    await expect(memberCount).toHaveText(/^\d+$/);
    await expect(postCount).toHaveText(/^\d+$/);
    const previousPosts = Number(await postCount.textContent());

    // 6. Submit a unique community post
    const uniqueCommunityPost = `Robotics Autonomous Rover Update - ${Date.now()}`;
    await composerTextarea.fill(uniqueCommunityPost);

    const submitBtn = page.locator("[data-testid='community-post-submit']");
    await submitBtn.click();

    // 7. Verify post appears in the community feed
    const communityFeed = page.locator("[data-testid='community-feed']");
    await expect(communityFeed.getByText(uniqueCommunityPost)).toBeVisible();
    await expect(postCount).toHaveText(String(previousPosts + 1));

    // 8. Verify composer resets to empty
    await expect(page.locator("#community-post-content")).toHaveValue("");
  });

  test("Community summary uses a single desktop row and mobile header stays at the viewport top", async ({ page }) => {
    await loginAs(page, E2E_USERS.studentA);
    await page.setViewportSize({width:1440, height:960});
    await page.goto("/communities/apex-ai-club");
    const about = page.getByTestId("community-about-card");
    const stats = page.getByTestId("community-stats-card");
    const members = page.getByTestId("community-members-preview");
    await expect(about).toBeVisible();
    await expect(members).toBeVisible();
    const [a,b,c] = await Promise.all([about.boundingBox(), stats.boundingBox(), members.boundingBox()]);
    expect(Math.abs(a.y-b.y)).toBeLessThan(2);
    expect(Math.abs(a.y-c.y)).toBeLessThan(2);
    expect(b.x).toBeGreaterThan(a.x);
    expect(c.x).toBeGreaterThan(b.x);
    // No horizontal overflow at narrow phone, phone, or tablet sizes.
    for (const width of [320,390,768,1024]) {
      await page.setViewportSize({width,height:844});
      await expect(page.getByRole("button",{name:"Toggle navigation menu"})).toBeVisible();
      const header = page.locator("header").first();
      expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (width < 640) {
        const boxes = await Promise.all([about.boundingBox(), stats.boundingBox(), members.boundingBox()]);
        expect(boxes[1].y).toBeGreaterThan(boxes[0].y + boxes[0].height - 1);
        expect(boxes[2].y).toBeGreaterThan(boxes[1].y + boxes[1].height - 1);
      }
      await page.evaluate(() => window.scrollTo(0, 500));
      await expect.poll(async () => Math.round((await header.boundingBox()).y)).toBe(0);
      await page.evaluate(() => window.scrollTo(0, 0));
    }
  });

  test("Non-member views community detail without posting capability", async ({ page }) => {
    // 1. Log in as studentC (student at Apex University, but NOT a member of Apex AI club)
    await loginAs(page, E2E_USERS.studentC);

    // 2. Navigate directly to /communities/apex-ai-club
    await page.goto("/communities/apex-ai-club");
    await expect(page.locator("[data-testid='community-hero-name']")).toContainText("Apex AI & Robotics Society");

    // 3. Verify Join Community button is available
    await expect(page.locator("[data-testid='join-community-button']")).toBeVisible();

    // 4. Verify post composer and moderation panel are strictly hidden for non-member
    await expect(page.locator("#community-post-content")).not.toBeVisible();
    await expect(page.locator("[data-testid='community-post-composer']")).not.toBeVisible();
    await expect(page.locator("[data-testid='community-moderation-panel']")).not.toBeVisible();
  });

  test("Admin views community moderation panel and manages member role", async ({ page }) => {
    // 1. Log in as studentA (active admin of Apex AI club)
    await loginAs(page, E2E_USERS.studentA);

    // 2. Navigate to /communities/apex-ai-club
    await page.goto("/communities/apex-ai-club");
    await expect(page.locator("[data-testid='community-hero-name']")).toContainText("Apex AI & Robotics Society");

    // 3. Verify moderation panel is visible with Admin badge
    const modPanel = page.locator("[data-testid='community-moderation-panel']");
    await expect(modPanel).toBeVisible();
    await expect(page.locator("[data-testid='moderation-role-badge']")).toHaveText("Admin");

    // 4. Verify member e2e-student-b is listed
    const memberRow = page.locator("[data-testid='moderation-member-row-e2e-student-b']");
    await expect(memberRow).toBeVisible();
    await expect(memberRow.getByTestId("moderation-member-name-e2e-student-b")).toHaveText(E2E_USERS.studentB.displayName);
    await expect(page.getByTestId("member-row-e2e-student-b")).toContainText(E2E_USERS.studentB.displayName);

    // 5. Admin promotes student-b to moderator
    const promoteBtn = page.locator("[data-testid='promote-moderator-e2e-student-b']");
    await expect(promoteBtn).toBeVisible();
    await promoteBtn.click();

    // 6. Verify success banner appears and demote button is now shown
    await expect(page.locator("[data-testid='moderation-success']")).toBeVisible();
    const demoteBtn = page.locator("[data-testid='demote-member-e2e-student-b']");
    await expect(demoteBtn).toBeVisible();

    // 7. Admin demotes student-b back to regular member
    await demoteBtn.click();
    await expect(page.locator("[data-testid='moderation-success']")).toBeVisible();
    await expect(page.locator("[data-testid='promote-moderator-e2e-student-b']")).toBeVisible();
  });

  test("Admin searches and filters the existing roster on mobile without clipping actions", async ({ page }) => {
    await loginAs(page, E2E_USERS.studentA);
    await page.goto("/communities/apex-ai-club");
    const panel = page.getByTestId("community-moderation-panel");
    const member = panel.getByTestId(`moderation-member-row-${E2E_USERS.studentB.uid}`);
    await expect(member).toContainText(E2E_USERS.studentB.displayName);
    await panel.getByRole("searchbox", {name: "Search members"}).fill(E2E_USERS.studentB.displayName.toUpperCase());
    await expect(member).toBeVisible();
    await expect(panel.getByTestId(`moderation-member-row-${E2E_USERS.studentA.uid}`)).toHaveCount(0);
    await panel.getByLabel("Role", { exact: true }).selectOption("moderator");
    await expect(panel.getByTestId("moderation-no-matches")).toBeVisible();
    await panel.getByRole("button", {name: "Clear filters"}).click();
    await panel.getByLabel("Status", { exact: true }).selectOption("removed");
    await expect(member).toHaveCount(0);
    await panel.getByRole("button", {name: "Clear filters"}).click();
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const bounds = await member.boundingBox();
      const action = await member.getByTestId(`remove-member-${E2E_USERS.studentB.uid}`).boundingBox();
      expect(action.x + action.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
    }
  });

  test("Ordinary community member does not see moderation panel or post moderation on others' posts", async ({
    page,
  }) => {
    // 1. Log in as studentB (regular member)
    await loginAs(page, E2E_USERS.studentB);

    // 2. Navigate to /communities/apex-ai-club
    await page.goto("/communities/apex-ai-club");
    await expect(page.locator("[data-testid='community-hero-name']")).toContainText("Apex AI & Robotics Society");

    // 3. Moderation panel is strictly hidden for regular members
    await expect(page.locator("[data-testid='community-moderation-panel']")).not.toBeVisible();

    // 4. Moderate post button is strictly hidden for regular members
    await expect(page.locator("[data-testid='moderate-post-button']")).not.toBeVisible();
  });
});
