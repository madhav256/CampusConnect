import { test, expect } from "@playwright/test";

test("directory cards surface fictional bios and maintain search, filters and connection routes", async ({ page, baseURL }) => {
  const cards = page.getByTestId("student-card");
  const search = page.getByRole("textbox", { name: "Search students" });
  const errorMessages = [];
  const externalRequests = [];
  page.on("pageerror", error => errorMessages.push(error.message));
  const origin = new URL(baseURL).origin;
  page.on("request", request => {
    if (new URL(request.url()).origin !== origin) externalRequests.push(request.url());
  });
  await page.goto("/#/discover");
  await expect(page.getByText("126 students to explore")).toBeVisible();
  await expect(cards).toHaveCount(12);
  await expect(cards.first().getByTestId("student-card-bio")).toBeVisible();
  await expect(cards.first().getByRole("group", { name: "Skills" })).toBeVisible();
  await expect(cards.locator('[data-testid="student-card-campus"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Show more students" }).click();
  await expect(cards).toHaveCount(24);

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByLabel("Department", { exact: true }).selectOption("Architecture");
  await expect(cards.first()).toContainText("Architecture");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(cards).toHaveCount(12);

  await search.fill("Jordan Taylor");
  const jordan = cards.filter({ has: page.getByRole("heading", { name: "Jordan Taylor", exact: true }) });
  await expect(jordan).toHaveCount(1);
  await expect(jordan.getByTestId("student-card-bio")).toHaveText("Designing thoughtful interfaces and community experiences.");
  await jordan.getByRole("button", { name: "Connect with Jordan Taylor" }).click();
  const dialog = page.getByRole("dialog", { name: "Jordan Taylor" });
  await expect(dialog.getByText("Connected", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Message student" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(jordan.getByRole("button", { name: "Connect with Jordan Taylor" })).toBeFocused();
  await jordan.getByRole("link", { name: "View Profile" }).click();
  await expect(page.getByRole("heading", { name: "Jordan Taylor", level: 1 })).toBeVisible();
  await page.goto("/#/discover");
  await search.fill("Rohan Varma");
  await expect(page.getByRole("heading", { name: "No students found" })).toBeVisible();
  expect(errorMessages).toEqual([]);
  expect(externalRequests).toEqual([]);
});
