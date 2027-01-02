import { expect, test } from '@playwright/test';

test.describe('Phase 3: Job Cards, Production & Verified Dispatch E2E', () => {
  test('owner creates job card, logs and verifies production, and posts outward challan within verified qty', async ({
    page,
  }) => {
    const ts = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const ownerEmail = `p3-e2e-${ts}@example.com`;

    // 1. Register Owner
    await page.goto('/register');
    await page.locator('input').nth(0).fill('Vikram Shah');
    await page.locator('input[type="email"]').fill(ownerEmail);
    await page.locator('input[type="password"]').fill('StrongPassword123!');
    await page.locator('input').nth(3).fill('Shah CNC Works');
    await page.getByRole('button', { name: /create workshop/i }).click();
    await expect(page).toHaveURL(/\/users/);

    // 2. Create Machine
    await page.goto('/machines');
    await page.getByRole('button', { name: /\+ new machine/i }).click();
    await page.getByPlaceholder('CNC-01').fill(`M-${ts}`);
    await page.getByPlaceholder('Mazak QuickTurn 200').fill('Mazak Lathe');
    await page.getByRole('button', { name: /save machine/i }).click();
    await expect(page.getByText('Mazak Lathe')).toBeVisible();

    // 3. Create Customer, Part, and Confirm Order (100 pcs)
    await page.goto('/customers');
    await page.getByRole('button', { name: /\+ new customer/i }).click();
    await page.getByPlaceholder('CUST-001').fill(`C-${ts}`);
    await page.getByPlaceholder('Bharat Auto Components').fill('Narmada Valves');
    await page.getByRole('button', { name: /save customer/i }).click();
    await expect(page.getByText('Narmada Valves')).toBeVisible();

    await page.goto('/parts');
    await page.getByRole('button', { name: /\+ new part/i }).click();
    await page.locator('form select').first().selectOption({ index: 1 });
    await page.getByPlaceholder('PN-1001').fill(`P-${ts}`);
    await page.getByPlaceholder('CNC Flanged Shaft').fill('Valve Body');
    await page.getByRole('button', { name: /save part/i }).click();
    await expect(page.getByText('Valve Body')).toBeVisible();

    await page.goto('/orders/new');
    await page.locator('select').first().selectOption({ index: 1 });
    await page.locator('select').nth(1).selectOption({ index: 1 });
    await page.locator('input[type="number"]').first().fill('100');
    await page.getByRole('button', { name: /save & confirm order/i }).click();
    await expect(page).toHaveURL(/\/orders\/(?!new).+/);
    await expect(page.getByText('confirmed')).toBeVisible();

    // 4. Create Job Card (100 pcs)
    await page.goto('/job-cards/new');
    await page.locator('select').first().selectOption({ index: 1 });
    await page.locator('select').nth(1).selectOption({ index: 1 });
    await page.locator('input[type="number"]').first().fill('100');
    await page.getByRole('button', { name: /create job card/i }).click();
    await expect(page).toHaveURL(/\/job-cards\/(?!new).+/);
    await expect(page.getByText('JC-0001')).toBeVisible();

    // 5. Log Production (80 pcs) & Inspect/Verify
    await page.getByRole('link', { name: /log \/ verify production/i }).click();
    await expect(page).toHaveURL(/\/job-cards\/.+\/production/);
    await page.locator('input[type="number"]').first().fill('80');
    await page.getByRole('button', { name: /submit production entry/i }).click();
    await expect(page.getByText('Production entry recorded.')).toBeVisible();

    await page.getByRole('button', { name: /inspect & verify/i }).click();
    await expect(page.getByText('Verified', { exact: true })).toBeVisible();

    // 6. Outward Challan (50 pcs <= 80 verified) posts cleanly
    await page.goto('/challans/new');
    await page.locator('select').first().selectOption('outward');
    await page.locator('select').nth(1).selectOption({ index: 1 });
    await page.locator('select').nth(2).selectOption({ index: 1 });
    await page.locator('select').nth(3).selectOption({ index: 1 });
    await page.locator('select').nth(4).selectOption({ index: 1 });
    await page.locator('input[type="number"]').first().fill('50');
    await page.getByRole('button', { name: /create challan draft/i }).click();
    await expect(page).toHaveURL(/\/challans\/(?!new).+/);
    await page.getByRole('button', { name: /post challan/i }).click();
    await expect(page.getByText(/outward Delivery Challan \(posted\)/i)).toBeVisible();
  });
});
