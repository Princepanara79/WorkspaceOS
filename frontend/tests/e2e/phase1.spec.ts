import { expect, test } from '@playwright/test';

test.describe('Phase 1: Auth, Invitations, and Workshop Settings', () => {
  test('owner registers, updates settings, invites user, logs out, and logs back in', async ({
    page,
  }) => {
    const ts = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const ownerEmail = `e2e-owner-${ts}@example.com`;
    const inviteEmail = `e2e-office-${ts}@example.com`;

    // 1. Register Owner
    await page.goto('/register');
    await page.locator('input').nth(0).fill('Aarav Patel');
    await page.locator('input[type="email"]').fill(ownerEmail);
    await page.locator('input[type="password"]').fill('StrongPassword123!');
    await page.locator('input').nth(3).fill('Patel Precision CNC');
    await page.getByRole('button', { name: /create workshop/i }).click();

    await expect(page).toHaveURL(/\/users/);

    // 2. Invite Office user
    await page.locator('input[type="email"]').fill(inviteEmail);
    await page.getByRole('button', { name: /send invitation/i }).click();
    await expect(page.getByText(inviteEmail)).toBeVisible();

    // 3. Update Workshop Settings
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: /workshop settings/i })).toBeVisible();
    await page.getByRole('button', { name: /save settings/i }).click();
    await expect(page.getByText(/saved/i)).toBeVisible();

    // 4. Logout & Login
    const toggleMenu = page.getByRole('button', { name: /toggle menu/i });
    if (await toggleMenu.isVisible()) {
      await toggleMenu.click();
    }
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.locator('input[type="text"]').fill(ownerEmail);
    await page.locator('input[type="password"]').fill('StrongPassword123!');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/users/);
  });
});
