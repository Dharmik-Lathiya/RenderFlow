import { expect, test } from '@playwright/test';

test.use({ javaScriptEnabled: false, reducedMotion: 'reduce' });

test('the sample planner and public pages work without hydration', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('article', { name: 'Amalfi sample post' })).toBeVisible();
  const wednesday = page.getByText('Wednesday', { exact: true });
  if (test.info().project.use.hasTouch) {
    await wednesday.tap();
  } else {
    await wednesday.click();
  }
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article')).toContainText('Scheduled for Wednesday at 07:30');
  await expect(page.getByRole('article', { name: 'Fuji sample post' })).toBeVisible();
  await page.getByRole('radio', { name: /Wednesday/ }).press('ArrowRight');
  await expect(page.getByRole('article', { name: 'Sahara sample post' })).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Primary' });
  for (const [name, path] of [
    ['Examples', '/examples'],
    ['How it works', '/how-it-works'],
    ['FAQ', '/faq'],
  ] as const) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});
