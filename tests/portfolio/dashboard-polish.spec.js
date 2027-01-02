import { expect, test } from "@playwright/test";
import { buildPortfolioFixtures, PORTFOLIO_USER } from "../../src/portfolio/fixtures.js";
import { getEventTemporalState } from "../../src/data/events.js";

test("dashboard summarizes genuine upcoming public events and the user's current activity", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const external = [];
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin !== new URL(baseURL).origin) {
      external.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });

  const now = new Date();
  const fixtures = buildPortfolioFixtures(now.getTime());
  const upcoming = [...fixtures]
    .filter(([path, event]) => /^events\/[^/]+$/.test(path)
      && event.campusId === "apex-university"
      && event.status === "published"
      && event.visibility === "campus_public"
      && getEventTemporalState(event, now) === "upcoming")
    .map(([, event]) => event)
    .sort((a, b) => a.startAt - b.startAt);
  const attendeeRsvps = new Set([...fixtures]
    .filter(([path, rsvp]) => /^eventRsvps\/[^/]+$/.test(path) && rsvp.userId === PORTFOLIO_USER.uid)
    .map(([, rsvp]) => rsvp.eventId));

  await page.goto("/#/dashboard");
  const panel = page.getByTestId("dashboard-snapshot-desktop");
  await expect(panel.getByTestId("dashboard-connection-count")).toHaveText("37");
  await expect(panel.getByTestId("dashboard-rsvp-count")).toHaveText(String(upcoming.filter(event => attendeeRsvps.has(event.id)).length));
  const nextEvents = panel.getByTestId("dashboard-upcoming-event");
  await expect(nextEvents).toHaveCount(2);
  await expect(nextEvents.first()).toContainText(upcoming[0].title);
  await expect(nextEvents.nth(1)).toContainText(upcoming[1].title);
  await nextEvents.first().click();
  await expect(page.getByTestId("event-detail-title")).toHaveText(upcoming[0].title);

  await page.goto("/#/connections");
  await page.locator("#tab-requests").click();
  await page.locator("#btn-accept-demo-rhea").click();
  await page.goto("/#/dashboard");
  await expect(panel.getByTestId("dashboard-connection-count")).toHaveText("38");

  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const snapshot = page.getByTestId("dashboard-snapshot-mobile");
    await expect(snapshot).toBeVisible();
    await expect(snapshot.getByRole("region", { name: "Upcoming campus events" })).not.toBeVisible();
    await snapshot.locator("summary").click();
    await expect(snapshot.getByRole("region", { name: "Upcoming campus events" })).toBeVisible();
    await expect(snapshot.getByTestId("dashboard-connection-count")).toHaveText("38");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await snapshot.locator("summary").click();
  }
  expect(external).toEqual([]);
});

test("compact feed preserves writing, profile and community context, likes, and history", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/dashboard");
  const composer = page.getByRole("textbox", { name: "Write a campus post" });
  await expect(composer).toBeVisible();
  const cards = page.getByTestId("post-card");
  await expect(cards).toHaveCount(10);
  const jordan = cards.filter({ hasText: /portfolio critique this Friday/ });
  await expect(jordan.getByRole("link", { name: "Jordan Taylor" })).toBeVisible();
  await expect(jordan.getByRole("link", { name: "Community post" })).toHaveAttribute("href", "#/communities/apex-design-collective");
  await jordan.getByRole("link", { name: "Jordan Taylor" }).click();
  await expect(page.getByRole("heading", { name: "Jordan Taylor", exact: true })).toBeVisible();

  await page.goto("/#/dashboard");
  await composer.fill("A new campus dashboard post");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  const created = cards.filter({ hasText: "A new campus dashboard post" });
  await expect(created).toBeVisible();
  await expect(created.getByText("Campus update", { exact: true })).toBeVisible();
  await created.getByRole("button", { name: "Like post" }).click();
  await expect(created.getByRole("button", { name: "Unlike post" })).toHaveAttribute("aria-pressed", "true");
  await created.getByRole("button", { name: "0 Comments" }).click();
  await expect(created.getByRole("button", { name: "0 Comments" })).toHaveAttribute("aria-expanded", "true");
  await created.getByPlaceholder("Write a comment...").fill("Nice update!");
  await created.getByRole("button", { name: "Post", exact: true }).click();
  await expect(created.getByText("Nice update!", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Load more", exact: true }).click();
  await expect.poll(() => cards.count()).toBeGreaterThan(11);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
