import { expect, test } from "@playwright/test";

test.describe.configure({ timeout: 60000 });

const routes = [
  ["dashboard", "Welcome back, Alex!"],
  ["profile", "My Profile"],
  ["discover", "Discover Students"],
  ["users/e2e-student-b", "Jordan Taylor"],
  ["communities", "Campus Communities"],
  ["communities/apex-ai-club", "North Campus AI & Robotics Society"],
  ["communities/apex-design-collective", "North Campus Design & Creative Arts"],
  ["events", "Discover Campus Events"],
  ["events/e2e-event-design-sprint", "Campus UI/UX Design Sprint & Workshop"],
  ["events/portfolio-waitlist-workshop", "AI Product Design Studio"],
  ["connections", "Connections"],
  ["notifications", "Notifications"],
  ["messages", "Messages"],
  ["messages/e2e-student-a_e2e-student-b", "Messages"],
  ["settings", "Settings"],
];

for (const width of [320, 390, 768, 1440]) {
  test(`all main portfolio routes fit a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const errors = [];
    const external = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      if (new URL(route.request().url()).origin !== "http://localhost:4173") {
        external.push(route.request().url());
        return route.abort();
      }
      return route.continue();
    });
    for (const [path, heading] of routes) {
      await page.goto("/#/" + path);
      await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible();
      await expect(page.locator("header")).toBeVisible();
      if (path === "communities") {
        await expect(page.getByTestId("community-grid")).toBeVisible();
        if (width < 640) {
          const category = page.getByLabel("Category", { exact: true });
          await expect(category).toBeVisible();
          await category.selectOption({ label: "Cultural & Arts" });
          await expect(page.getByTestId("community-card-apex-design-collective")).toBeVisible();
          await expect(page.getByTestId("community-card-apex-ai-club")).toHaveCount(0);
          await page.getByRole("button", { name: "Clear all filters" }).click();
          await expect(page.getByTestId("community-card-apex-ai-club")).toBeVisible();
        }
      }
      if (path === "events") await expect(page.getByTestId("event-card-e2e-event-design-sprint")).toBeVisible();
      if (path === "settings") await expect(page.getByRole("heading", { name: "Privacy & Visibility" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });
}

test("short mobile navigation scrolls within the viewport, then closes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/#/messages/e2e-student-a_e2e-student-b");
  await expect(page.getByRole("textbox", { name: "Write a message" })).toBeVisible();
  await page.getByRole("button", { name: "Toggle navigation menu" }).click();
  const nav = page.getByRole("navigation", { name: "Mobile Navigation" });
  await expect(nav).toBeVisible();
  expect(await page.locator("header").evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(568);
  await nav.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page.getByRole("heading", { name: "My Profile" })).toBeVisible();
  await expect(nav).toHaveCount(0);
  await page.goto("/#/messages/e2e-student-a_e2e-student-b");
  await expect(page.getByRole("textbox", { name: "Write a message" })).toBeVisible();
  await page.getByRole("link", { name: "Skip to main content" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
});

test("profile editing and notification preference changes stay local and reactive", async ({ page }) => {
  await page.goto("/#/profile");
  await page.getByRole("button", { name: "Edit profile" }).click();
  await page.locator('input[name="displayName"]').fill("Avery Chen");
  await page.getByLabel("Bio", { exact: true }).fill("Fictional updated bio");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile updated successfully.")).toBeVisible();
  await expect(page.getByText("Fictional updated bio", { exact: true })).toBeVisible();
  await page.goto("/#/dashboard");
  await expect(page.getByRole("heading", { name: "Welcome back, Avery!" })).toBeVisible();
  await page.goto("/#/settings");
  const pref = page.locator("#toggle-notif-req");
  await expect(pref).toHaveAttribute("aria-checked", "true");
  await pref.click();
  await expect(pref).toHaveAttribute("aria-checked", "false");
  await page.goto("/#/notifications");
  await expect(page.getByText("Rhea Kapoor", { exact: false })).toHaveCount(0);
  await page.goto("/#/settings");
  await expect(pref).toHaveAttribute("aria-checked", "false");
  await pref.click();
  await expect(pref).toHaveAttribute("aria-checked", "true");
  await page.goto("/#/notifications");
  await expect(page.getByText("Rhea Kapoor", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Mark loaded as read" }).click();
  await expect(page.getByRole("button", { name: "Mark as read", exact: true })).toHaveCount(0);
});

test("local community membership, post, and roster changes update the UI", async ({ page }) => {
  await page.goto("/#/communities/apex-design-collective");
  const members = page.getByTestId("community-stat-members");
  await expect(members).toHaveText(/^\d+$/);
  const originalMembers = Number(await members.textContent());
  const posts = page.getByTestId("community-stat-posts");
  await expect(posts).toHaveText(/^\d+$/);
  const originalPosts = Number(await posts.textContent());
  await page.getByTestId("join-community-button").click();
  await expect(members).toHaveText(String(originalMembers + 1));
  await page.locator("#community-post-content").fill("Fictional creative project");
  await page.getByTestId("community-post-submit").click();
  await expect(page.getByTestId("community-feed").getByText("Fictional creative project")).toBeVisible();
  await expect(posts).toHaveText(String(originalPosts + 1));
  await page.getByTestId("leave-community-button").click();
  await expect(members).toHaveText(String(originalMembers));
  await expect(page.locator("#community-post-content")).toHaveCount(0);
  await page.goto("/#/communities/apex-ai-club");
  const panel = page.getByTestId("community-moderation-panel");
  await panel.getByRole("searchbox", { name: "Search members" }).fill("Jordan");
  const promote = panel.getByTestId("promote-moderator-e2e-student-b");
  await promote.click();
  const demote = panel.getByTestId("demote-member-e2e-student-b");
  await expect(demote).toBeVisible();
  await demote.click();
  await expect(promote).toBeVisible();
});

test("local event organizer can edit, cancel and republish a fictional event", async ({ page }) => {
  await page.goto("/#/events/e2e-event-ai-hackathon");
  await page.getByTestId("manage-edit-btn").click();
  await page.getByTestId("edit-title-input").fill("Fictional revised hackathon");
  await page.getByTestId("edit-submit-btn").click();
  await expect(page.getByTestId("event-detail-title")).toHaveText("Fictional revised hackathon");
  await page.getByTestId("manage-cancel-btn").click();
  await page.getByTestId("cancel-confirm-btn").click();
  await expect(page.getByTestId("event-cancelled-banner")).toBeVisible();
  await page.getByTestId("manage-republish-btn").click();
  await page.getByTestId("republish-confirm-btn").click();
  await expect(page.getByTestId("event-cancelled-banner")).toHaveCount(0);
});

test("mobile event composer stays within viewport and creates an open-registration event", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/#/events");
  await page.getByTestId("create-event-btn").click();
  const dialog = page.getByTestId("event-composer-modal");
  await expect(dialog).toBeVisible();
  const panel = dialog.locator(":scope > div").first();
  const rect = await panel.boundingBox();
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.y + rect.height).toBeLessThanOrEqual(568);
  await expect(dialog.getByTestId("composer-capacity-input")).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "AI Product Design Studio" })).toBeVisible();
  const localDate = (days) => {
    const day = new Date();
    day.setDate(day.getDate() + days);
    day.setHours(14, 0, 0, 0);
    return new Date(day - day.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  await dialog.getByTestId("composer-title-input").fill("Fictional campus workshop");
  await dialog.getByTestId("composer-location-input").fill("Studio 1");
  await dialog.getByTestId("composer-start-at-input").fill(localDate(4));
  await dialog.getByTestId("composer-end-at-input").fill(localDate(5));
  await dialog.getByTestId("composer-description-input").fill("A fictional event for the portfolio.");
  await dialog.getByTestId("composer-submit-btn").click();
  await expect(page.getByTestId("event-detail-title")).toHaveText("Fictional campus workshop");
  await page.getByTestId("manage-cancel-btn").click();
  await page.getByTestId("cancel-confirm-btn").click();
  await expect(page.getByTestId("event-cancelled-banner")).toBeVisible();
  await page.getByTestId("manage-republish-btn").click();
  await page.getByTestId("republish-confirm-btn").click();
  await expect(page.getByTestId("event-cancelled-banner")).toHaveCount(0);
});

test("feed comment and quick connect interactions remain available from a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/dashboard");
  const originalPost = page.getByText(/portfolio critique this Friday/).locator("..");
  await originalPost.getByRole("button", { name: "1 Comment", exact: true }).click();
  await expect(page.getByText(/Count me in!/)).toBeVisible();
  const comment = page.getByPlaceholder("Write a comment...");
  await comment.fill("Fictional feedback");
  await comment.press("Enter");
  await expect(page.getByText("Fictional feedback", { exact: true })).toBeVisible();
  await page.getByTitle("Delete comment", { exact: true }).click();
  await expect(page.getByText("Fictional feedback", { exact: true })).toHaveCount(0);
  await page.goto("/#/discover");
  await page.getByRole("button", { name: "Connect with Casey Morgan" }).click();
  const dialog = page.getByRole("dialog", { name: "Casey Morgan" });
  await dialog.getByRole("button", { name: "Send connection request" }).click();
  await expect(dialog.getByText("Request sent", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto("/#/connections");
  await page.locator("#tab-requests").click();
  await expect(page.getByText("Casey Morgan", { exact: true }).first()).toBeVisible();
});

test("short mobile waitlist dialog supports leaving, rejoining, declining and RSVP cancellation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/#/events/portfolio-waitlist-workshop");
  const rsvp = page.getByTestId("event-rsvp-button").first();
  await expect(rsvp).toHaveText("Join Waitlist");
  await rsvp.click();
  const dialog = page.getByTestId("waitlist-modal");
  await expect(dialog).toBeVisible();
  const box = await dialog.locator(":scope > div").boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(568);
  await dialog.getByTestId("join-waitlist-button").click();
  await expect(rsvp).toHaveText("On Waitlist (#1)");
  await rsvp.click();
  await dialog.getByTestId("leave-waitlist-button").click();
  await dialog.getByTestId("confirm-leave-waitlist-button").click();
  await expect(rsvp).toHaveText("Join Waitlist");
  if (await dialog.isVisible()) await dialog.getByTestId("waitlist-modal-close").click();
  await rsvp.click();
  await dialog.getByTestId("join-waitlist-button").click();
  await page.getByRole("button", { name: "Simulate a seat opening" }).click();
  const banner = page.getByTestId("seat-claim-banner");
  await banner.getByRole("button", { name: "Decline", exact: true }).click();
  await banner.getByRole("button", { name: "Yes, Decline", exact: true }).click();
  await expect(banner).toHaveCount(0);
  await expect(rsvp).toHaveText("RSVP");
  await rsvp.click();
  await expect(rsvp).toHaveText("Cancel RSVP");
  await rsvp.click();
  await expect(rsvp).toHaveText("RSVP");
});

test("community event composer opens above the sticky header after scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 568 });
  await page.goto("/#/communities/apex-ai-club");
  await page.getByTestId("community-tab-events").click();
  await page.getByTestId("community-create-event-btn").click();
  const dialog = page.getByTestId("event-composer-modal");
  await expect(dialog).toBeVisible();
  const rect = await dialog.locator(":scope > div").boundingBox();
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.y + rect.height).toBeLessThanOrEqual(568);
  await dialog.getByTestId("composer-close-btn").click();
  await expect(dialog).toHaveCount(0);
});
