import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { extname } from "node:path";

// Mount the compiled files exactly as a static project site would, without
// Vite fallback routing or any access to the normal Firebase build.
const mount = "/CampusConnect/";
const output = new URL("../../dist-portfolio/", import.meta.url);
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};
let server;
let origin;

test.beforeAll(async () => {
  const files = new Set((await readdir(output, { recursive: true })).map(file => file.replaceAll("\\", "/")));
  server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const file = url.pathname.startsWith(mount)
      ? url.pathname.slice(mount.length) || "index.html"
      : "";
    if (request.method !== "GET" || !files.has(file) || !types[extname(file)]) {
      response.writeHead(404).end();
      return;
    }
    try {
      const content = await readFile(new URL(file, output));
      response.writeHead(200, { "Content-Type": types[extname(file)] }).end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  if (!server) return;
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`static subpath serves and resets a direct event link at ${viewport.width}px`, async ({ page }) => {
    const unexpected = [];
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.status() >= 400) unexpected.push(`${response.status()} ${response.url()}`);
    });
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || !url.pathname.startsWith(mount)) {
        unexpected.push(url.href);
        await route.abort();
      } else {
        await route.continue();
      }
    });
    await page.setViewportSize(viewport);
    const eventUrl = `${origin}${mount}#/events/portfolio-waitlist-workshop`;
    await page.goto(eventUrl);
    await expect(page.getByRole("heading", { name: "AI Product Design Studio" })).toBeVisible();
    await expect(page.getByText("North Campus Design & Creative Arts").first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/Apex|St\. Jude/);
    const loadedAssets = await page.evaluate(async () => {
      const stylesheet = document.querySelector('link[rel="stylesheet"]');
      const favicon = document.querySelector('link[rel="icon"]');
      return {
        stylesheet: Boolean(stylesheet?.sheet?.cssRules.length),
        favicon: favicon && (await fetch(favicon.href)).ok,
      };
    });
    expect(loadedAssets).toEqual({ stylesheet: true, favicon: true });
    const photo = page.getByTestId("event-hero-card").locator("img");
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    const rsvp = page.getByTestId("event-rsvp-card").getByTestId("event-rsvp-button");
    await expect(rsvp).toHaveText("Join Waitlist");
    await rsvp.click();
    await page.getByTestId("join-waitlist-button").click();
    await expect(rsvp).toHaveText("On Waitlist (#1)");
    await page.getByRole("button", { name: "Simulate a seat opening" }).click();
    await page.getByTestId("seat-claim-banner").getByRole("button", { name: "Claim Seat" }).click();
    await expect(rsvp).toHaveText("Cancel RSVP");
    await page.reload();
    await expect(rsvp).toHaveText("Join Waitlist");
    await expect(page).toHaveURL(eventUrl);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("fictional portraits and community covers render at the GitHub Pages subpath", async ({ page }) => {
  const bad = [];
  page.on("pageerror", error => bad.push(error.message));
  page.on("response", response => { if (response.status() >= 400) bad.push(response.url()); });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || !url.pathname.startsWith(mount)) {
      bad.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}${mount}#/users/e2e-student-b`);
  const portrait = page.getByAltText("Jordan Taylor avatar").first();
  await portrait.scrollIntoViewIfNeeded();
  await expect.poll(() => portrait.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  const portraitPath = await portrait.evaluate(img => new URL(img.src).pathname);
  expect(portraitPath).toMatch(/^\/CampusConnect\/portfolio-portraits\/[^/]+\.webp$/);

  await page.goto(`${origin}${mount}#/communities`);
  const cover = page.getByTestId("community-card-apex-ai-club").locator("img").first();
  await cover.scrollIntoViewIfNeeded();
  await expect.poll(() => cover.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await cover.evaluate(img => new URL(img.src).pathname)).toMatch(/^\/CampusConnect\/portfolio-communities\/[^/]+\.webp$/);
  await page.getByTestId("community-card-apex-ai-club").click();
  const hero = page.getByTestId("community-hero").locator("img").first();
  await expect.poll(() => hero.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(bad).toEqual([]);
});

test("an unavailable portrait falls back to the existing initials", async ({ page }) => {
  await page.route("**/portfolio-portraits/*.webp", route => route.abort());
  await page.goto(`${origin}${mount}#/users/e2e-student-b`);
  await expect(page.locator('[aria-label="Jordan Taylor avatar"]')).toHaveText("JT");
});
