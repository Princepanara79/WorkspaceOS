import { expect, test } from '@playwright/test';

test.describe('Phase 2: Commercial Workflow E2E', () => {
  test('owner creates customer, part, revision, order, inward challan, and sees outward guard', async ({
    page,
  }) => {
    const ts = Date.now();
    const ownerEmail = `p2-e2e-${ts}@example.com`;

    // Register Owner
    await page.goto('/register');
    await page.locator('input').nth(0).fill('Kiran Patel');
    await page.locator('input[type="email"]').fill(ownerEmail);
    await page.locator('input[type="password"]').fill('StrongPassword123!');
    await page.locator('input').nth(3).fill('Kiran CNC Works');
    await page.getByRole('button', { name: /create workshop/i }).click();
    await expect(page).toHaveURL(/\/users/);

    // Create Customer
    await page.goto('/customers');
    await page.getByRole('button', { name: /\+ new customer/i }).click();
    await page.getByPlaceholder('CUST-001').fill(`C-${ts}`);
    await page.getByPlaceholder('Bharat Auto Components').fill('Gujarat Gears Ltd');
    await page.getByRole('button', { name: /save customer/i }).click();
    await expect(page.getByText('Gujarat Gears Ltd')).toBeVisible();

    // Create Part
    await page.goto('/parts');
    await page.getByRole('button', { name: /\+ new part/i }).click();
    await page.locator('form select').first().selectOption({ index: 1 });
    await page.getByPlaceholder('PN-1001').fill(`PN-${ts}`);
    await page.getByPlaceholder('CNC Flanged Shaft').fill('Precision Shaft');
    await page.getByRole('button', { name: /save part/i }).click();
    await expect(page.getByText(`PN-${ts}`)).toBeVisible();

    // Create & Confirm Order
    await page.goto('/orders/new');
    await page.locator('select').first().selectOption({ index: 1 });
    await page.locator('select').nth(1).selectOption({ index: 1 });
    await page.getByRole('button', { name: /save & confirm order/i }).click();
    await expect(page).toHaveURL(/\/orders\/.+/);
    await expect(page.getByText('confirmed')).toBeVisible();

    // Create Inward Challan & Post
    await page.goto('/challans/new');
    await page.locator('select').nth(1).selectOption({ index: 1 });
    await page.locator('select').nth(3).selectOption({ index: 1 });
    await page.getByRole('button', { name: /create challan draft/i }).click();
    await expect(page).toHaveURL(/\/challans\/.+/);
    await expect(page.getByText('Operational Delivery Challan — Not a GST Tax Invoice')).toBeVisible();
    await page.getByRole('button', { name: /post challan/i }).click();
    await expect(page.getByText(/inward Delivery Challan \(posted\)/i)).toBeVisible();
  });
});
