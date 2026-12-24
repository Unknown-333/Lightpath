import { expect, test } from '@lightpath-dev/playwright';

test('Mark as paid moves Kestrel Labs to paid', async ({ page }) => {
  await page.goto('/');
  const row = page.getByRole('row').filter({ hasText: 'Kestrel Labs' });
  await row.getByRole('button', { name: 'Mark as paid' }).click();
  await expect(page.getByText('INV-2041 marked as paid')).toBeVisible();
  await expect(row.getByText('Paid', { exact: true })).toBeVisible();
});
