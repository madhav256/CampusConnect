import { expect, test } from "@playwright/test";

test.describe.configure({ timeout: 90000 });

test("inbox search, unread filter and selected-thread continuity use loaded conversation previews", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/messages");
  const search = page.getByRole("searchbox", { name: "Search conversations" });
  const jordan = page.locator('a[href*="/messages/e2e-student-a_e2e-student-b"]');
  await expect(page.getByText("22 threads")).toBeVisible();

  await search.fill("jordan");
  await expect(jordan).toBeVisible();
  await expect(page.getByText("1 match", { exact: true })).toBeVisible();
  await search.fill("campus design sprint");
  await expect(jordan).toBeVisible();
  await search.fill("nothing-matches-this-query");
  await expect(page.getByRole("heading", { name: "No matching conversations" })).toBeVisible();
  await page.getByRole("button", { name: "Show all conversations" }).click();
  await expect(search).toHaveValue("");

  await page.getByRole("button", { name: "Unread", exact: true }).click();
  await expect(jordan).toBeVisible();
  await jordan.click();
  await expect(page.getByRole("heading", { name: "Jordan Taylor" })).toBeVisible();
  await expect(jordan.getByLabel(/unread messages/i)).toHaveCount(0);
  await expect(jordan).toHaveAttribute("aria-current", "page");
  await expect(page.getByText(/Open conversation kept visible/)).toBeVisible();
  await search.fill("not-a-match");
  await expect(jordan).toBeVisible();
  await expect(page.getByRole("heading", { name: "Jordan Taylor" })).toBeVisible();
});

test("320px chat shows local calendar day labels, loads history and sends without losing mobile back navigation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/#/messages");
  const search = page.getByRole("searchbox", { name: "Search conversations" });
  await search.fill("Jordan");
  await page.locator('a[href*="/messages/e2e-student-a_e2e-student-b"]').click();
  await expect(search).not.toBeVisible();
  const dates = page.getByTestId("message-date-separator").locator("time");
  await expect.poll(() => dates.count()).toBeGreaterThan(1);
  const previousDays = await dates.evaluateAll(items => items.map(item => item.getAttribute("datetime")));
  expect(previousDays.every(Boolean)).toBe(true);
  expect(new Set(previousDays).size).toBe(previousDays.length);
  expect(previousDays).toEqual([...previousDays].sort());
  await page.getByRole("button", { name: "Load older messages" }).click();
  await expect(page.getByText("Hey Jordan! Nice meeting you at the campus welcome event.", { exact: true })).toBeVisible();
  const loadedDays = await dates.evaluateAll(items => items.map(item => item.getAttribute("datetime")));
  expect(loadedDays.length).toBeGreaterThan(previousDays.length);
  expect(new Set(loadedDays).size).toBe(loadedDays.length);
  await page.getByRole("textbox", { name: "Write a message" }).fill("Polished inbox mobile check");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Polished inbox mobile check", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("button", { name: "Back to conversations list" }).click();
  await expect(search).toBeVisible();
  // Returning to the inbox retains the user's name search.
  await expect(search).toHaveValue("Jordan");
  await expect(page.locator('a[href*="/messages/e2e-student-a_e2e-student-b"]')).toBeVisible();
});
