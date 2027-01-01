import { expect, test } from '@playwright/test';

test.describe('Phase 2: Commercial Workflow E2E', () => {
  test('owner completes customer, contact, part, revision, multi-line order, inward post/reverse, and outward guard', async ({
    page,
  }) => {
    const ts = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const ownerEmail = `p2-e2e-${ts}@example.com`;

    // 1. Register Owner
    await page.goto('/register');
    await page.locator('input').nth(0).fill('Kiran Patel');
    await page.locator('input[type="email"]').fill(ownerEmail);
    await page.locator('input[type="password"]').fill('StrongPassword123!');
    await page.locator('input').nth(3).fill('Kiran CNC Works');
    await page.getByRole('button', { name: /create workshop/i }).click();
    await expect(page).toHaveURL(/\/users/);

    // 2. Create Customer
    await page.goto('/customers');
    await page.getByRole('button', { name: /\+ new customer/i }).click();
    await page.getByPlaceholder('CUST-001').fill(`C-${ts}`);
    await page.getByPlaceholder('Bharat Auto Components').fill('Gujarat Gears Ltd');
    await page.getByRole('button', { name: /save customer/i }).click();
    await expect(page.getByText('Gujarat Gears Ltd')).toBeVisible();

    // 3. Add Customer Contact
    await page.getByRole('link', { name: 'Gujarat Gears Ltd' }).click();
    await expect(page).toHaveURL(/\/customers\/.+/);
    await page.getByPlaceholder('Contact name').fill('Suresh Mehta');
    await page.getByRole('button', { name: /\+ add contact/i }).click();
    await expect(page.getByText('Suresh Mehta')).toBeVisible();

    // 4. Create Two Parts
    await page.goto('/parts');
    await page.getByRole('button', { name: /\+ new part/i }).click();
    await page.locator('form select').first().selectOption({ index: 1 });
    await page.getByPlaceholder('PN-1001').fill(`PN-A-${ts}`);
    await page.getByPlaceholder('CNC Flanged Shaft').fill('Precision Shaft');
    await page.getByRole('button', { name: /save part/i }).click();
    await expect(page.getByText(`PN-A-${ts}`)).toBeVisible();

    await page.getByRole('button', { name: /\+ new part/i }).click();
    await page.locator('form select').first().selectOption({ index: 1 });
    await page.getByPlaceholder('PN-1001').fill(`PN-B-${ts}`);
    await page.getByPlaceholder('CNC Flanged Shaft').fill('Drive Flange');
    await page.getByRole('button', { name: /save part/i }).click();
    await expect(page.getByText(`PN-B-${ts}`)).toBeVisible();

    // 5 & 6. Create Part Revision with Drawing Upload and verify download
    await page.getByRole('link', { name: new RegExp(`PN-A-${ts}`, 'i') }).click();
    await expect(page).toHaveURL(/\/parts\/.+/);
    await page.getByPlaceholder(/updated bore tolerance/i).fill('Initial drawing release');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'shaft.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\n1 0 obj\n%%EOF'),
    });
    await page.getByRole('button', { name: /add revision/i }).click();
    await expect(page.getByText(/Current Revision: R1/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /download drawing/i })).toBeVisible();

    // 7 & 8. Multi-line Order Creation & Confirmation
    await page.goto('/orders/new');
    await page.locator('select').first().selectOption({ index: 1 });
    await page.locator('select').nth(1).selectOption({ index: 1 });
    await page.getByRole('button', { name: /\+ add line/i }).click();
    await page.locator('select').nth(2).selectOption({ index: 2 });
    await page.getByRole('button', { name: /save & confirm order/i }).click();
    await expect(page).toHaveURL(/\/orders\/.+/);
    await expect(page.getByText('confirmed')).toBeVisible();

    // 9 & 10. Inward Challan Create, Post, and Reverse
    await page.goto('/challans/new');
    await page.locator('select').nth(1).selectOption({ index: 1 });
    await page.locator('select').nth(3).selectOption({ index: 1 });
    await page.getByRole('button', { name: /create challan draft/i }).click();
    await expect(page).toHaveURL(/\/challans\/.+/);
    await expect(page.getByText('Operational Delivery Challan — Not a GST Tax Invoice')).toBeVisible();
    await page.getByRole('button', { name: /post challan/i }).click();
    await expect(page.getByText(/inward Delivery Challan \(posted\)/i)).toBeVisible();

    await page.getByPlaceholder(/reason for reversing/i).fill('E2E reversal test');
    await page.getByRole('button', { name: /reverse challan/i }).click();
    await expect(page.getByText(/inward Delivery Challan \(reversed\)/i)).toBeVisible();

    // 11 & 12. Outward Challan Draft & Blocked Posting (DISPATCH_QUANTITY_NOT_VERIFIED)
    await page.goto('/challans/new');
    await page.locator('select').first().selectOption('outward');
    await page.locator('select').nth(1).selectOption({ index: 1 });
    await page.locator('select').nth(2).selectOption({ index: 1 });
    await page.locator('select').nth(3).selectOption({ index: 1 });
    const orderLineLabel = await page
      .locator('select')
      .nth(4)
      .locator('option', { hasText: new RegExp(`PN-A-${ts}`, 'i') })
      .textContent();
    await page.locator('select').nth(4).selectOption({ label: orderLineLabel! });
    await page.getByRole('button', { name: /create challan draft/i }).click();
    await expect(page).toHaveURL(/\/challans\/.+/);
    await page.getByRole('button', { name: /post challan/i }).click();
    await expect(page.getByText(/verified production good quantity/i)).toBeVisible();
  });
});
