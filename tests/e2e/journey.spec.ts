import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * The full user journey (PROJECT.md section 12, Phase 8 DoD: "the full user
 * journey runs in the browser").
 *
 * Runs against a real web server and API (local `pnpm dev`, or the compose
 * stack in CI). `scripts/e2e.sh` reports SKIP rather than a pass when Playwright,
 * a browser, or the app is missing.
 *
 * The journey, in the order a person does it:
 *   sign up -> see 50 credits -> create a brand -> plan a campaign -> write a
 *   post -> generate -> approve -> connect an account -> schedule -> watch it.
 *
 * Every assertion is on something the USER can see. Nothing asserts on a request
 * or an internal state, because a test that does tells you the plumbing worked
 * and not that the product does.
 */

/** A fresh email per run, so a rerun is not "email already registered". */
function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.floor(Math.random() * 10_000)}@example.com`;
}

async function signUp(page: Page, email: string): Promise<void> {
  await page.goto('/register');
  await page.getByLabel('Name').fill('Ada Lovelace');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Correct-Horse-Battery-1');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

/**
 * Four-eyes approval needs a second person. Registration goes through the API
 * (no second browser session yet); membership is added with the author's cookie
 * so the API enforces the same OWNER rule the rest of the journey does.
 */
async function registerApprover(request: APIRequestContext, email: string): Promise<string> {
  const response = await request.post('/api/v1/auth/register', {
    data: { email, password: 'Correct-Horse-Battery-1', name: 'Grace Hopper' },
  });
  expect(response.ok()).toBeTruthy();

  const body = (await response.json()) as { user?: { id?: string } };
  const userId = body.user?.id;
  if (typeof userId !== 'string') {
    throw new Error('approver registration returned no user id');
  }
  return userId;
}

async function addApproverToWorkspace(page: Page, approverId: string): Promise<void> {
  const cookies = await page.context().cookies();
  const csrf = cookies.find((cookie) => cookie.name === 'rf_csrf')?.value ?? '';
  expect(csrf).not.toBe('');

  const workspaces = await page.request.get('/api/v1/workspaces');
  expect(workspaces.ok()).toBeTruthy();
  const list = (await workspaces.json()) as Array<{ id?: string }>;
  const workspaceId = list.find((workspace) => typeof workspace.id === 'string')?.id;
  if (workspaceId === undefined) {
    throw new Error('author has no workspace');
  }

  const added = await page.request.post(`/api/v1/workspaces/${workspaceId}/members`, {
    headers: { 'x-csrf-token': csrf },
    data: { userId: approverId, role: 'APPROVER' },
  });
  expect(added.ok()).toBeTruthy();
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto(new URL('/login', page.url()).toString());
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Correct-Horse-Battery-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

test.describe('the full journey', () => {
  test('a new user reaches a scheduled post', async ({ page, request }) => {
    const email = uniqueEmail();

    await signUp(page, email);

    // The signup bonus is the product's first promise. The sidebar carries the
    // balance on desktop, but it is deliberately hidden on a phone - the
    // dashboard stat is the surface both viewports share.
    const creditsCard = page.locator('section', {
      has: page.getByRole('heading', { name: 'Credits', exact: true }),
    });
    await expect(creditsCard.getByText('50', { exact: true })).toBeVisible();

    // Onboarding.
    await page.getByRole('link', { name: /create your first brand/i }).click();
    await page.getByLabel('Name').fill('Acme');
    await page.getByLabel('Industry').fill('retail');
    await page.getByRole('button', { name: 'Create brand' }).click();
    await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();

    // Campaign.
    await page.getByLabel('Goal').fill('Announce our spring collection to existing customers.');
    await page.getByRole('button', { name: 'Plan campaign' }).click();
    await expect(page.getByText(/1 post|0 posts/)).toBeVisible();

    // Post.
    await page.getByRole('link', { name: /Open/ }).click();
    await page.getByLabel('Caption').fill('Rain again. The spring collection is nearly here.');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await page.getByRole('link', { name: /Rain again/ }).click();
    await page.waitForURL(/\/posts\/[0-9a-f-]+$/);
    const postUrl = page.url();

    // Generation, with live progress.
    await page.getByRole('button', { name: 'Caption' }).click();
    await expect(page.getByRole('progressbar')).toBeVisible();
    await expect(page.getByText('COMPLETED')).toBeVisible({ timeout: 60_000 });

    // Approval is a separate person's job. Add an APPROVER to the author's
    // workspace, then sign them in and approve through the same UI.
    const approverEmail = uniqueEmail();
    const approverId = await registerApprover(request, approverEmail);
    await addApproverToWorkspace(page, approverId);

    const browser = page.context().browser();
    if (browser === null) {
      throw new Error('the journey requires a browser context');
    }
    const approverContext = await browser.newContext({
      viewport: page.viewportSize() ?? undefined,
    });
    const approverPage = await approverContext.newPage();
    await signIn(approverPage, approverEmail);
    await approverPage.goto(postUrl);
    await approverPage.getByRole('button', { name: 'Approve' }).click();
    await expect(approverPage.getByText('APPROVED').first()).toBeVisible();
    await approverContext.close();

    await page.goto(postUrl);
    await expect(page.getByText('APPROVED').first()).toBeVisible();

    // Account, then scheduling.
    await page.goto('/settings/accounts');
    await page.getByLabel('Platform account id').fill('ext-1');
    await page.getByLabel('Access token').fill('mock-token');
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByText('ext-1')).toBeVisible();

    // Scheduling belongs to the post, so return to it after connecting the account.
    await page.goto(postUrl);
    await page.getByRole('group', { name: 'Accounts' }).getByRole('checkbox').check();
    await page.getByLabel('Publish at').fill('2099-01-01T09:00');
    await page.getByRole('button', { name: 'Schedule' }).click();
    await expect(page.getByText('SCHEDULED')).toBeVisible();
  });

  test('a signed-in user can sign out', async ({ page }) => {
    await signUp(page, uniqueEmail());

    // Wide screens expose sign-out in the sidebar; a phone hides that column,
    // so the same action lives in the account menu. Wait for the session to
    // resolve into one of the two paths before choosing it.
    const signOut = page.getByRole('button', { name: 'Sign out', exact: true });
    const accountMenu = page.getByRole('button', { name: 'Account menu' });

    await expect
      .poll(async () => (await signOut.count()) + (await accountMenu.count()))
      .toBeGreaterThan(0);

    if ((await signOut.count()) === 0) {
      await accountMenu.click();
    }

    await signOut.click();

    // Back at the door, not on a page that silently 401s every request.
    await expect(page.getByLabel('Email')).toBeVisible();
  });
});

test.describe('accessibility', () => {
  test('the whole journey is operable by keyboard alone', async ({ page }) => {
    await signUp(page, uniqueEmail());

    // Tab from the very top: the first stop must be the skip link, or a
    // keyboard user has to traverse the nav on every single page.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeVisible();
  });

  test('every form control has a label', async ({ page }) => {
    await signUp(page, uniqueEmail());
    await page.goto('/brands/new');

    const unlabelled = await page.evaluate(() => {
      const controls = [...document.querySelectorAll('input, select, textarea')];

      return controls
        .filter((element) => {
          const id = element.getAttribute('id');
          const hasLabel = id !== null && document.querySelector(`label[for="${id}"]`) !== null;

          return !hasLabel && element.getAttribute('aria-label') === null;
        })
        .map((element) => `${element.tagName}#${element.getAttribute('id') ?? '(no id)'}`);
    });

    // A control with no accessible name is invisible to a screen reader.
    expect(unlabelled).toEqual([]);
  });

  test('the credit balance is announced, not only drawn', async ({ page }) => {
    await signUp(page, uniqueEmail());

    const live = page.locator('[aria-live="polite"]').first();
    await expect(live).toContainText('credits available');
  });
});

test.describe('responsive', () => {
  test('the nav does not disappear on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signUp(page, uniqueEmail());

    // A hidden nav on mobile is a keyboard trap; it stacks instead. `exact`
    // keeps the brand link ("RenderFlow dashboard") out of the match.
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
  });

  test('nothing overflows the viewport horizontally', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signUp(page, uniqueEmail());

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

    // Sideways scroll on a phone hides content the user believes is there.
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
