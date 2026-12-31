import { test, expect } from "@playwright/test";
import { E2E_USERS } from "./fixtures/testUsers.js";
import { loginAs } from "./helpers/auth.js";

test.describe("Milestone 17 — Unit 17.2: Authentication & Route Protection", () => {
  test("Test A: redirects unauthenticated visitor from protected routes to login", async ({ page }) => {
    const protectedRoutes = ["/dashboard", "/discover", "/users/e2e-student-b", "/settings"];

    for (const route of protectedRoutes) {
      await page.goto(route);
      await page.waitForURL((url) => url.pathname === "/" || url.pathname === "");

      await expect(page.getByRole("heading", { name: /sign in to campusconnect/i })).toBeVisible();
      await expect(page.locator("#login-email")).toBeVisible();
      await expect(page.locator("#login-password")).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign In", exact: true })).toBeVisible();
    }
  });

  test("Auth startup recovers from a failed initialization", async ({ page }) => {
    // Inject a one-time service failure in the Vite development module only.
    // No application debug switch or production auth configuration changes.
    await page.addInitScript(() => { window.__testAuthStartupFailure = true; });
    await page.route(/\/src\/services\/authService\.js(?:\?.*)?$/, async (route) => {
      const original = await route.fetch();
      const body = await original.text();
      const marker = "function configureAuthPersistence() {";
      expect(body).toContain(marker);
      await route.fulfill({response: original, body: body.replace(marker,
        marker + ' if (window.__testAuthStartupFailure) { return Promise.reject(new Error("Injected startup failure")); }'),
      });
    });
    await page.goto("/");
    await expect(page.getByRole("heading", {name:"Unable to connect"})).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("Check your connection and try again");
    await expect(page.locator("#login-email")).toHaveCount(0);
    await page.evaluate(() => { window.__testAuthStartupFailure = false; });
    await page.getByRole("button", {name:"Try again"}).click();
    await expect(page.getByRole("heading", {name:/sign in to campusconnect/i})).toBeVisible();
    await expect(page.locator("#login-email")).toBeVisible();
  });

  test("Test B: displays error message and blocks access on invalid credentials", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /sign in to campusconnect/i })).toBeVisible();

    await page.locator("#login-email").fill(E2E_USERS.studentA.email);
    await page.locator("#login-password").fill("InvalidPasswordXYZ999!");
    await page.getByRole("button", { name: "Sign In", exact: true }).click();

    // Verify error banner is rendered and user remains on login route
    await expect(page.locator(".border-rose-200")).toBeVisible();
    expect(page.url()).not.toContain("/dashboard");
    await expect(page.getByRole("heading", { name: /sign in to campusconnect/i })).toBeVisible();
  });

  test("Password recovery validates input and hides account existence", async ({ page, request }) => {
    await page.goto("/");
    await page.locator("#login-email").fill(E2E_USERS.studentA.email);
    await page.locator("#login-password").fill("temporary-password");
    await page.getByRole("button", { name: "Forgot your password?" }).click();

    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    const email = page.locator("#recovery-email");
    const submit = page.getByRole("button", { name: "Send reset link" });
    await expect(email).toBeFocused();
    await expect(email).toHaveValue(E2E_USERS.studentA.email);
    await expect(page.locator("#login-password")).toHaveCount(0);

    await email.fill("");
    await submit.click();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Enter your email before requesting a reset link.")).toBeVisible();
    await email.fill("not-an-email");
    await submit.click();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();

    // Real Auth emulator request. The emulator never emails real users.
    await email.fill(E2E_USERS.studentA.email);
    await submit.click();
    const confirmation = page.getByRole("status");
    const expected = "If an account exists for that email, a password reset link will arrive shortly. Check your inbox and spam folder.";
    await expect(confirmation).toHaveText(expected);
    const codes = await request.get("http://localhost:9099/emulator/v1/projects/demo-campusconnect-rules-test/oobCodes");
    expect(codes.ok()).toBe(true);
    const { oobCodes } = await codes.json();
    expect(oobCodes.some((code) => code.email === E2E_USERS.studentA.email && code.requestType === "PASSWORD_RESET")).toBe(true);

    // Unknown addresses get exactly the same confirmation in the application.
    await email.fill("nonexistent-recovery-user@example.test");
    await submit.click();
    await expect(confirmation).toHaveText(expected);
    await page.getByRole("button", { name: "Back to sign in" }).click();
    await expect(page.getByRole("heading", { name: /sign in to campusconnect/i })).toBeVisible();
    await expect(page.locator("#login-password")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Forgot your password?" })).toBeFocused();
  });

  test("Test C: successfully signs out through settings and clears authenticated session", async ({ page }) => {
    // 1. Authenticate as student A
    await loginAs(page, E2E_USERS.studentA);
    expect(page.url()).toContain("/dashboard");

    // 2. Navigate to Settings page
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();

    // 3. Click the Sign Out button
    const signOutBtn = page.locator("#btn-settings-signout");
    await expect(signOutBtn).toBeVisible();
    await signOutBtn.click();

    // 4. Verify redirected to login and login UI is visible
    await page.waitForURL((url) => url.pathname === "/" || url.pathname === "");
    await expect(page.getByRole("heading", { name: /sign in to campusconnect/i })).toBeVisible();

    // 5. Verify session is cleared by attempting to navigate back to /dashboard
    await page.goto("/dashboard");
    await page.waitForURL((url) => url.pathname === "/" || url.pathname === "");
    await expect(page.getByRole("heading", { name: /sign in to campusconnect/i })).toBeVisible();
  });
});
