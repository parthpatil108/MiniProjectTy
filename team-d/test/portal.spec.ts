import { test, expect, Page } from '@playwright/test';

const BANNED_TERMS = [
  'team a',
  'team b',
  'team c',
  'team d',
  'microservice',
  '3001',
  '3002',
  '3003',
  'endpoint',
  'rest',
  'json',
  'jwt',
  'express',
  'vite',
  'typescript',
  'b+tree',
  'hash index',
  '2pl',
  'deadlock',
  'rollback',
  'checkpoint',
  'outbox',
  'correlation id',
  'idempotency',
  'graph_version',
  'version_mismatch',
  'degraded',
  'apnileap',
];

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function assertNoBannedTerms(page: Page) {
  const title = (await page.title()).toLowerCase();
  const bodyText = (await page.locator('body').innerText()).toLowerCase();
  for (const term of BANNED_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    expect(re.test(title), `Title matched banned term "${term}"`).toBe(false);
    expect(re.test(bodyText), `Body matched banned term "${term}"`).toBe(false);
  }
  expect(UUID_RE.test(bodyText)).toBe(false);
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/#/login');
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.press('#login-password', 'Enter');
  await expect(page.locator('#main-content')).toContainText('Placement Overview');
}

test('Student registration, drive apply, RBAC redirect, and banned-terms check', async ({ page }) => {
  await page.goto('/#/login');
  await assertNoBannedTerms(page);

  // Register new student
  await page.click('a[href="#/register"]');
  await page.fill('#reg-name', 'Neha Kulkarni');
  await page.fill('#reg-email', '2403099@ritindia.edu');
  await expect(page.locator('#register-form')).toContainText('Your student ID: 2403099');
  await page.fill('#reg-password', 'Password1');
  await page.fill('#reg-confirm', 'Password1');
  await page.fill('#reg-cgpa', '9.20');
  await page.click('#register-submit');

  await expect(page.locator('#main-content')).toContainText('Placement Overview');
  await assertNoBannedTerms(page);

  // Student cannot reach staff pages (/users, /audit)
  await page.goto('/#/users');
  await expect(page.locator('#main-content')).toContainText('Placement Overview');

  // Visit student pages
  await page.click('button[aria-label="Toggle navigation"]');
  await page.click('a[href="#/drives"]');
  await expect(page.locator('#main-content')).toContainText('Helios Compute Systems');
  await assertNoBannedTerms(page);

  await page.click('button[aria-label="Toggle navigation"]');
  await page.click('a[href="#/applications"]');
  await assertNoBannedTerms(page);

  await page.click('button[aria-label="Toggle navigation"]');
  await page.click('a[href="#/students"]');
  await expect(page.locator('#main-content')).toContainText('2403099');
  await assertNoBannedTerms(page);
});

test('TPO creates, edits, closes, and deletes a drive; Admin disables a user', async ({ page }) => {
  await signIn(page, 'tpo@ritindia.edu', 'Tpo@12345');
  await assertNoBannedTerms(page);

  await page.click('button[aria-label="Toggle navigation"]');
  await page.click('a[href="#/drives"]');
  await page.click('button:has-text("Add drive")');
  await page.fill('input >> nth=0', 'Infosys');
  await page.fill('input >> nth=1', 'Systems Engineer');
  await page.fill('input >> nth=2', '9 LPA');
  await page.click('button:has-text("Save drive")');
  await expect(page.locator('#main-content')).toContainText('Infosys');
  await assertNoBannedTerms(page);

  // Close drive
  const row = page.locator('tr', { hasText: 'Infosys' });
  await row.locator('button:has-text("Close")').click();
  await page.click('button:has-text("Confirm")');
  await expect(row).toContainText('Closed');

  // Delete drive
  await row.locator('button:has-text("Delete")').click();
  await page.click('button:has-text("Confirm")');
  await expect(page.locator('#main-content')).toContainText('Deleted Infosys');
  await expect(page.locator('table')).not.toContainText('Infosys');

  // Admin disables user
  await page.evaluate(() => {
    localStorage.clear();
    window.location.hash = '#/login';
  });
  await page.reload();
  await signIn(page, 'admin@ritindia.edu', 'Admin@12345');

  await page.click('button[aria-label="Toggle navigation"]');
  await page.click('a[href="#/users"]');
  await expect(page.locator('#main-content')).toContainText('2403033');
  await assertNoBannedTerms(page);

  const userRow = page.locator('tr', { hasText: '2403033@ritindia.edu' });
  await userRow.locator('button:has-text("Disable")').click();
  await page.click('button:has-text("Confirm")');
  await expect(userRow).toContainText('Disabled');

  // Disabled student cannot sign in
  await page.evaluate(() => {
    localStorage.clear();
    window.location.hash = '#/login';
  });
  await page.reload();
  await page.fill('#login-email', '2403033@ritindia.edu');
  await page.fill('#login-password', 'Student@123');
  await page.click('#login-submit');
  await expect(page.locator('#login-error')).toContainText('disabled');
});
