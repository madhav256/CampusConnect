import { expect, test } from "@playwright/test";

test("mobile event discovery keeps compact filters and clear date, time, and past status", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/#/events");
  const filters = page.getByTestId("event-filter-bar");
  await expect(filters).toBeVisible();
  await expect(page.getByTestId("mobile-category-select")).toBeVisible();
  await expect(page.getByTestId("community-filter-select")).toBeVisible();
  expect(await filters.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect((await filters.boundingBox()).height).toBeLessThan(145);

  await page.getByTestId("mobile-category-select").selectOption("career");
  const career = page.getByTestId("event-card-demo-event-career-fair");
  await career.scrollIntoViewIfNeeded();
  await expect(career.getByTestId("event-card-date").locator("time")).toBeVisible();
  expect(await career.getByTestId("event-card-date").locator("time").getAttribute("datetime")).toBeTruthy();
  await expect(career.getByTestId("event-card-date")).toContainText(/AM|PM/);
  await expect(career.getByTestId("event-card-location")).toContainText("Main Convocation Hall");
  await expect(career.getByText("Details", { exact: true })).toBeVisible();
  await expect.poll(() => career.locator("img").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.getByTestId("reset-filters-btn").click();
  await expect(page.getByTestId("mobile-category-select")).toHaveValue("all");
  await page.getByTestId("time-tab-past").click();
  const past = page.getByTestId("event-card-demo-event-winter-welcome");
  await past.scrollIntoViewIfNeeded();
  await expect(past.getByTestId("event-status-badge")).toContainText("Completed");
  await expect(past.getByTestId("event-card-going-badge")).toContainText("Went");
  await expect(past.getByTestId("event-card-date")).toContainText(String(new Date(Date.now() - 374 * 86400000).getFullYear()));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("event detail makes the schedule prominent and keeps a responsive registration action", async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/#/events/demo-event-career-fair");
    const hero = page.getByTestId("event-hero-card");
    await expect(hero.getByTestId("event-detail-title")).toHaveText("Student Projects & Career Fair");
    await expect(hero.getByTestId("event-detail-organizer")).toBeVisible();
    await expect(hero.getByTestId("event-detail-date")).toBeVisible();
    await expect(hero.getByTestId("event-detail-time")).toBeVisible();
    await expect.poll(() => hero.locator("img").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    const registration = page.getByTestId("event-rsvp-card");
    await expect(registration.getByTestId("event-rsvp-button")).toBeVisible();
    if (width < 1024) {
      const bar = page.getByTestId("event-rsvp-mobile-bar");
      await expect(bar.getByText("Registration", { exact: true })).toBeVisible();
      await expect(bar.getByTestId("event-rsvp-button")).toBeVisible();
      const description = await page.getByTestId("event-description-card").boundingBox();
      const registrationRect = await registration.boundingBox();
      expect(registrationRect.y).toBeLessThan(description.y);
      const barRect = await bar.boundingBox();
      expect(barRect.width).toBeLessThanOrEqual(width);
      expect(barRect.y + barRect.height).toBeLessThanOrEqual(845);
    } else {
      await expect(page.getByTestId("event-rsvp-mobile-bar")).toBeHidden();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("compact mobile registration bar reflects waitlist, offer and confirmed states", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/#/events/portfolio-waitlist-workshop");
  const bar = page.getByTestId("event-rsvp-mobile-bar");
  const action = bar.getByTestId("event-rsvp-button");
  await expect(bar).toContainText("Waitlist available");
  await expect(action).toHaveText("Join Waitlist");
  await action.click();
  await page.getByTestId("join-waitlist-button").click();
  await expect(action).toHaveText("On Waitlist (#1)");
  await expect(bar).toContainText("On the waitlist");
  await page.getByRole("button", { name: "Simulate a seat opening" }).click();
  await expect(bar).toContainText("Seat offered");
  await expect(action).toHaveText("Claim Seat");
  const banner = page.getByTestId("seat-claim-banner");
  await expect(banner.getByTestId("seat-claim-countdown")).toBeVisible();
  await banner.getByRole("button", { name: "Claim Seat" }).click();
  await expect(action).toHaveText("Cancel RSVP");
  await expect(bar.getByTestId("rsvp-status-badge")).toHaveText("Going");
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("button", { name: "Reset demo", exact: true }).click();
  await expect(action).toHaveText("Join Waitlist");
});
