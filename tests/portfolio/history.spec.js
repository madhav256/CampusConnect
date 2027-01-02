import { expect, test } from "@playwright/test";
import { ADDITIONAL_PORTFOLIO_STUDENTS } from "../../src/portfolio/portfolioStudents.js";

test.describe.configure({ timeout: 90000 });

test("the larger campus directory is browsable, searchable and contains detailed fictional profiles", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/discover");
  await expect(page.getByText("126 students to explore")).toBeVisible();
  await expect(page.getByText("Showing 12 of 126 students")).toBeVisible();
  await page.getByRole("button", { name: "Show more students" }).click();
  await expect(page.getByText("Showing 24 of 126 students")).toBeVisible();

  const lateProfile = ADDITIONAL_PORTFOLIO_STUDENTS[119];
  await page.getByRole("textbox", { name: "Search students" }).fill(lateProfile.displayName);
  await expect(page.getByRole("heading", { name: lateProfile.displayName, exact: true })).toBeVisible();
  await page.getByRole("link", { name: "View Profile", exact: true }).click();
  await expect(page.getByRole("heading", { name: lateProfile.displayName, exact: true })).toBeVisible();
  await expect(page.getByText(lateProfile.bio, { exact: true })).toBeVisible();
  await expect(page.getByText(lateProfile.skills[0], { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.goto("/#/discover");
  const south = ADDITIONAL_PORTFOLIO_STUDENTS[120];
  await page.getByRole("textbox", { name: "Search students" }).fill(south.displayName);
  await expect(page.getByRole("heading", { name: "No students found" })).toBeVisible();
});

test("feed pagination reaches more than a year of activity; messages and connections have genuine history", async ({ page }) => {
  await page.goto("/#/dashboard");
  await expect(page.getByText(/portfolio critique this Friday/)).toBeVisible();
  await expect(page.getByText(/study notes into a small visual map/)).toBeVisible();
  const firstYear = page.getByText(/First study group of the year today/);
  for (let i = 0; i < 9 && await firstYear.count() === 0; i++) {
    await page.getByRole("button", { name: "Load more", exact: true }).click();
  }
  await expect(firstYear).toBeVisible();
  const historicYear = String(new Date(Date.now() - 380 * 86400000).getFullYear());
  await expect(firstYear.locator("..")).toHaveText(new RegExp(historicYear));

  await page.goto("/#/connections");
  await expect(page.locator("#tab-connections")).toContainText("37");
  await expect(page.locator("#tab-requests")).toContainText("7");
  await page.goto("/#/messages");
  await expect(page.getByText("22 threads")).toBeVisible();
  await page.goto("/#/messages/e2e-student-a_e2e-student-b");
  await expect(page.getByText("Hey Alex! Are you joining the campus design sprint?", { exact: true }).last()).toBeVisible();
  await page.getByRole("button", { name: "Load older messages" }).click();
  await expect(page.getByText("Hey Jordan! Nice meeting you at the campus welcome event.", { exact: true })).toBeVisible();
});

test("historical and forthcoming event photos load locally, with detailed event pages", async ({ page }) => {
  const external = [];
  await page.route("**/*", route => {
    if (new URL(route.request().url()).origin !== "http://localhost:4173") {
      external.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  await page.goto("/#/events");
  const upcoming = page.getByTestId("event-card-demo-event-career-fair");
  await upcoming.scrollIntoViewIfNeeded();
  const photo = upcoming.locator("img");
  await expect.poll(() => photo.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await upcoming.click();
  await expect(page.getByTestId("event-detail-title")).toHaveText("Student Projects & Career Fair");
  await expect(page.getByTestId("event-detail-description")).toContainText("project", { ignoreCase: true });
  await expect.poll(() => page.getByTestId("event-hero-card").locator("img").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);

  await page.goto("/#/events");
  await page.getByTestId("time-tab-past").click();
  const old = page.getByTestId("event-card-demo-event-winter-welcome");
  await old.scrollIntoViewIfNeeded();
  await expect(old.getByTestId("event-card-going-badge")).toContainText("Went");
  await expect(old.getByTestId("event-card-date")).toContainText(String(new Date(Date.now() - 374 * 86400000).getFullYear()));
  await expect.poll(() => old.locator("img").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(external).toEqual([]);
});
