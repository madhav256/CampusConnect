import { test, expect } from "@playwright/test";
import { E2E_USERS } from "./fixtures/testUsers.js";
import { loginAs } from "./helpers/auth.js";

test("E2E browser authenticates and reads from local Firebase emulators only", async ({page}) => {
  const remote = [];
  const local = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      if (["8080","9099","5001"].includes(url.port)) local.push(url.port);
    } else if (/firebase|googleapis\.com|cloudfunctions\.net|synthetic-campus/i.test(url.hostname) && !/^fonts\./.test(url.hostname)) {
      remote.push(url.hostname);
      await route.abort();
      return;
    }
    await route.continue();
  });
  await loginAs(page, E2E_USERS.studentA);
  await page.goto("/dashboard");
  await expect(page.locator("#post-content")).toBeVisible();
  await expect.poll(() => local.includes("9099") && local.includes("8080")).toBe(true);
  expect(remote).toEqual([]);
});
