import { expect, test } from '@playwright/test';

test('the campaign keeps its artwork when motion preferences change', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const gallery = page.getByRole('region', { name: 'Campaign example' });
  await gallery.scrollIntoViewIfNeeded();
  const canvas = gallery.locator('canvas');
  const art = gallery.getByRole('img');
  const accelerated = await page.evaluate(() =>
    Boolean(document.createElement('canvas').getContext('webgl2')),
  );
  if (!isMobile && accelerated) {
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute('aria-hidden', 'true');
    await gallery.hover();
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(canvas).toHaveCount(0);
  await expect(art).toHaveCSS('opacity', '1');
  await expect(art.locator('svg')).toHaveCount(3);
});
