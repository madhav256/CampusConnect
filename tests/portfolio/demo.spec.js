import { expect, test } from "@playwright/test";

test.describe.configure({ timeout: 60000 });

test("portfolio build is local-only, interactive and resets without real accounts", async ({ page }) => {
  const external = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    if (new URL(route.request().url()).origin !== "http://localhost:4173") {
      external.push(route.request().url());
      await route.abort();
    } else await route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back, Alex!" })).toBeVisible();
  await expect(page.getByText("Portfolio demo", { exact: true })).toBeVisible();
  await expect(page.getByText(/happening at North Campus/)).toBeVisible();
  await expect(page.getByText(/portfolio critique this Friday/)).toBeVisible();
  await expect(page.getByText(/robotics team just completed/)).toBeVisible();

  await page.getByPlaceholder("What's on your mind?").fill("A fictional portfolio test post");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByText("A fictional portfolio test post")).toBeVisible();
  await page.getByRole("button", { name: "Like post" }).first().click();
  await expect(page.getByRole("button", { name: "Unlike post" }).first()).toBeVisible();

  await page.goto("/#/register");
  await expect(page.getByRole("heading", { name: "Welcome back, Alex!" })).toBeVisible();
  await page.goto("/#/discover");
  await expect(page.getByText("Jordan Taylor", { exact: true }).first()).toBeVisible();
  await page.getByPlaceholder("Name, department, year or skill").fill("robotics");
  await expect(page.getByText("Rhea Kapoor", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Rohan Varma", { exact: true })).toHaveCount(0);
  await page.goto("/#/users/e2e-student-b");
  await expect(page.locator("#public-profile-campus-badge")).toHaveText("North");
  await expect(page.locator("body")).not.toContainText(/Apex|St\. Jude/);

  await page.goto("/#/communities");
  await expect(page.getByText("North Campus AI & Robotics Society", { exact: true }).first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/Apex|St\. Jude/);
  await page.goto("/#/communities/apex-ai-club");
  await expect(page.getByTestId("community-detail-campus")).toHaveText("North Campus");
  await expect(page.locator("body")).not.toContainText(/Apex|St\. Jude/);
  await page.goto("/#/events");
  await expect(page.getByText(/UI\/UX Design Sprint/).first()).toBeVisible();
  await expect(page.getByText(/North Campus Annual AI & Robotics Hackathon/).first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/Apex|St\. Jude/);
  await page.goto("/#/events/e2e-event-design-sprint");
  const rsvp = page.getByTestId("event-rsvp-card").getByTestId("event-rsvp-button");
  await expect(rsvp).toHaveText(/RSVP/);
  await rsvp.click();
  await expect(rsvp).toHaveText(/Cancel RSVP/);
  await rsvp.click();
  await expect(rsvp).toHaveText(/^RSVP$/);
  await page.goto("/#/connections");
  await expect(page.getByTestId("relationship-card").first()).toBeVisible();
  for (let i = 0; i < 4 && await page.getByText("Jordan Taylor", { exact: true }).count() === 0; i++) {
    await page.getByRole("button", { name: "Show more", exact: true }).click();
  }
  await expect(page.getByText("Jordan Taylor", { exact: true }).first()).toBeVisible();
  await page.locator("#tab-requests").click();
  await page.locator("#btn-accept-demo-rhea").click();
  await expect(page.locator("#btn-accept-demo-rhea")).toHaveCount(0);
  await page.goto("/#/messages");
  await expect(page.getByText(/joining the campus design sprint/).first()).toBeVisible();
  await page.goto("/#/messages/e2e-student-a_e2e-student-b");
  await page.getByRole("textbox", { name: "Write a message" }).fill("I'll join the fictional sprint!");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("I'll join the fictional sprint!").last()).toBeVisible();
  await page.goto("/#/dashboard");
  await expect(page.getByText("A fictional portfolio test post")).toBeVisible();
  await page.getByRole("button", { name: "Reset demo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome back, Alex!" })).toBeVisible();
  await expect(page.getByText("A fictional portfolio test post")).toHaveCount(0);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test("mobile dashboard and discovery stay inside a real 390px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back, Alex!" })).toBeVisible();
  await expect(page.getByText("Portfolio demo", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(await page.locator("header").evaluate(node => Math.round(node.getBoundingClientRect().top))).toBe(0);
  await page.getByRole("link", { name: "Students: Find classmates" }).click();
  await expect(page.getByText("Jordan Taylor", { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("fictional capped event exercises real waitlist controls and simulated offer", async ({ page }) => {
  const external = [];
  await page.route("**/*", async route => {
    if (new URL(route.request().url()).origin !== "http://localhost:4173") {
      external.push(route.request().url());
      await route.abort();
    } else await route.continue();
  });
  await page.goto("/#/events/portfolio-waitlist-workshop");
  await expect(page.getByRole("heading", { name: "AI Product Design Studio" })).toBeVisible();
  await expect(page.getByText("North Campus Design & Creative Arts").first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/Apex|St\. Jude/);
  const rsvp = page.getByTestId("event-rsvp-card").getByTestId("event-rsvp-button");
  await expect(rsvp).toHaveText("Join Waitlist");
  await rsvp.click();
  await page.getByTestId("join-waitlist-button").click();
  await expect(rsvp).toHaveText("On Waitlist (#1)");
  await page.getByRole("button", { name: "Simulate a seat opening" }).click();
  const banner = page.getByTestId("seat-claim-banner");
  await expect(banner).toBeVisible();
  const countdown = banner.getByTestId("seat-claim-countdown");
  await expect(countdown).toBeVisible();
  const [hours, minutes, seconds] = (await countdown.innerText()).split(":").map(Number);
  expect(hours * 3600 + minutes * 60 + seconds).toBeLessThanOrEqual(86400);
  await banner.getByRole("button", { name: "Claim Seat" }).click();
  await expect(rsvp).toHaveText("Cancel RSVP");
  await expect(banner).toHaveCount(0);
  await expect(page.getByText(/Seat confirmed!/)).toBeVisible();
  await page.getByRole("button", { name: "Reset demo", exact: true }).click();
  await expect(rsvp).toHaveText("Join Waitlist");
  expect(external).toEqual([]);
});
