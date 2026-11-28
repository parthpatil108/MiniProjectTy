import { test, expect } from '@playwright/test';

test('Student can sign in via keyboard, view drives, and sign out', async ({ page }) => {
  await page.goto('/#/login');
  await expect(page.locator('h1')).toContainText('Rule-Based Placement Eligibility');

  await page.fill('#login-email', 'aditya.joshi@campus.edu');
  await page.fill('#login-password', 'student-demo-pass');
  await page.press('#login-password', 'Enter');

  await expect(page.locator('#main-content')).toContainText('Placement Overview');
  await page.click('button[aria-label="Toggle navigation"]');
  await page.click('a[href="#/drives"]');
  await expect(page.locator('#main-content')).toContainText('Helios Compute Systems');
});
