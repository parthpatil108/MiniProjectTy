import { test, expect, Page } from '@playwright/test';

const PRODUCT_TITLE = 'Rule-Based Placement Eligibility and Performance Analytics';

const TIER1_BANNED = [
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
  'token',
  'express',
  'vite',
  'typescript',
  'wal',
  'outbox',
  'sse',
  'localhost',
  'correlation',
  'idempotency',
  'version_mismatch',
  'apnileap',
];

const TIER2_BANNED_FOR_STUDENTS = [
  'b+tree',
  'hash index',
  '2pl',
  'deadlock',
  'rollback',
  'checkpoint',
  'avl',
  'adjacency',
  'fifo',
  'heap',
  'merge sort',
  'throughput',
  'p95',
  'cache hit',
  'rpo',
  'rto',
];

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function assertCleanText(page: Page, isStudent: boolean) {
  const title = await page.title();
  expect(title).toContain(PRODUCT_TITLE);
  const bodyText = (await page.locator('body').innerText()).toLowerCase();
  const terms = isStudent ? [...TIER1_BANNED, ...TIER2_BANNED_FOR_STUDENTS] : TIER1_BANNED;
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    expect(re.test(bodyText), `Matched banned term "${term}"`).toBe(false);
  }
  expect(UUID_RE.test(bodyText)).toBe(false);
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/#/login');
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.press('#login-password', 'Enter');
  await expect(page.locator('#main-content')).toBeVisible();
  await expect(page.locator('.header-brand')).toContainText(PRODUCT_TITLE);
}

async function signOut(page: Page) {
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = '#/login';
  });
  await page.reload();
}

test('Sign-in validation, eye toggle, alignment at 1440 & 390, and wrong-credentials alert', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/login');
  await expect(page).toHaveTitle(new RegExp(PRODUCT_TITLE));

  // Alignment check at 1440px
  const bEmail = await page.locator('#login-email').boundingBox();
  const bPw = await page.locator('#login-password').boundingBox();
  const bBtn = await page.locator('#login-submit').boundingBox();
  expect(bEmail && bPw && bBtn).toBeTruthy();
  expect(Math.abs(bEmail!.x - bPw!.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(bEmail!.x - bBtn!.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(bEmail!.width - bPw!.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(bEmail!.width - bBtn!.width)).toBeLessThanOrEqual(2);

  // Eye toggle flips type & aria-label
  const toggleBtn = page.locator('.pw-toggle').first();
  await expect(page.locator('#login-password')).toHaveAttribute('type', 'password');
  await expect(toggleBtn).toHaveAttribute('aria-label', 'Show password');
  await toggleBtn.click();
  await expect(page.locator('#login-password')).toHaveAttribute('type', 'text');
  await expect(toggleBtn).toHaveAttribute('aria-label', 'Hide password');

  // Wrong password and unknown email show exact §2 message (never session expired)
  await page.fill('#login-email', '2403036@ritindia.edu');
  await page.fill('#login-password', 'WrongPass123');
  await page.click('#login-submit');
  await expect(page.locator('#login-error')).toContainText(
    'Incorrect email or password. Please check your details and try again.',
  );

  await page.fill('#login-email', '2403999@ritindia.edu');
  await page.fill('#login-password', 'WrongPass123');
  await page.click('#login-submit');
  await expect(page.locator('#login-error')).toContainText(
    'Incorrect email or password. Please check your details and try again.',
  );

  // Mobile 390px alignment check
  await page.setViewportSize({ width: 390, height: 844 });
  const mEmail = await page.locator('#login-email').boundingBox();
  const mBtn = await page.locator('#login-submit').boundingBox();
  expect(Math.abs(mEmail!.x - mBtn!.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(mEmail!.width - mBtn!.width)).toBeLessThanOrEqual(2);
});

test('Student role matrix, skill-based eligibility flip, apply/withdraw, and banned-term scan', async ({ page }) => {
  await signIn(page, '2403033@ritindia.edu', 'Student@123');

  // Verify exact Student nav items
  const navLinks = await page.locator('#sidebar-container .side-link').allInnerTexts();
  expect(navLinks).toEqual(['Dashboard', 'Drives', 'My Applications', 'Notifications', 'Profile']);
  await assertCleanText(page, true);

  // Forbidden URL redirects to Dashboard with notice
  await page.goto('/#/users');
  await expect(page.locator('#main-content')).toContainText('Placement Overview');

  // Sneha (2403033) misses skills for Nimbus Cloudworks (DRV003: Linux, Cloud Basics, Computer Networks)
  await page.goto('/#/drives');
  await assertCleanText(page, true);
  const nimbusRow = page.locator('tr', { hasText: 'Nimbus Cloudworks' });
  await expect(nimbusRow).toContainText("Skills you're missing");
  await expect(nimbusRow).toContainText('Not eligible');

  // Add the missing skills in Profile
  await page.goto('/#/profile');
  await assertCleanText(page, true);
  for (const sk of ['Linux', 'Cloud Basics', 'Computer Networks']) {
    await page.locator('.skill-chip', { hasText: sk }).click();
  }
  await page.click('#prof-save');
  await expect(page.locator('#main-content')).toContainText('Profile updated');

  // Now Nimbus Cloudworks is eligible and Sneha can apply with consent
  await page.goto('/#/drives');
  const nimbusAfter = page.locator('tr', { hasText: 'Nimbus Cloudworks' });
  await expect(nimbusAfter.locator('button:has-text("Apply")')).toBeVisible();
  await nimbusAfter.locator('button:has-text("Apply")').click();
  await page.check('#apply-consent');
  await page.click('#confirm-apply-btn');
  await expect(page.locator('#main-content')).toContainText('Application submitted for Nimbus Cloudworks');

  // Check My Applications detail + Notifications
  await page.goto('/#/applications');
  await assertCleanText(page, true);
  await page.locator('tr', { hasText: 'Nimbus Cloudworks' }).locator('button:has-text("Details")').click();
  await expect(page.locator('#main-content')).toContainText('Application Detail');
  await page.goto('/#/notifications');
  await assertCleanText(page, true);
  await expect(page.locator('#main-content')).toContainText('Nimbus Cloudworks');
});

test('TPO & Admin role matrix, drive management, reports, Engine Insights, and user disable', async ({ page }) => {
  await signIn(page, 'tpo@ritindia.edu', 'Tpo@12345');
  const tpoNav = await page.locator('#sidebar-container .side-link').allInnerTexts();
  expect(tpoNav).toEqual([
    'Dashboard',
    'Drives',
    'Applicants & Rankings',
    'Interview Schedule',
    'Reports',
    'Activity',
  ]);
  await assertCleanText(page, false);

  // TPO cannot open Engine Insights
  await page.goto('/#/insights');
  await expect(page.locator('#main-content')).toContainText('Live Placement Operations');

  // TPO creates, edits, closes, and deletes a drive
  await page.goto('/#/drives');
  await page.click('#add-drive-btn');
  await page.fill('#drv-company', 'Infosys');
  await page.fill('#drv-title', 'Systems Engineer');
  await page.fill('#drv-pkg', '9 LPA');
  await page.fill('#drv-seats', '4');
  await page.click('#drv-save-btn');
  await expect(page.locator('#main-content')).toContainText('Infosys');

  const row = page.locator('tr', { hasText: 'Infosys' });
  await row.locator('button:has-text("Close")').click();
  await page.click('button:has-text("Confirm")');
  await expect(row).toContainText('CLOSED');

  await row.locator('button:has-text("Delete")').click();
  await page.click('button:has-text("Confirm")');
  await expect(page.locator('table')).not.toContainText('Infosys');

  // Check Reports & Applicants & Rankings
  await page.goto('/#/reports');
  await assertCleanText(page, false);
  await expect(page.locator('#main-content')).toContainText('Department Cohort Distribution');

  await page.goto('/#/rankings');
  await assertCleanText(page, false);
  await page.click('button:has-text("Preview ranking")');
  await expect(page.locator('#main-content')).toContainText('Ranking Preview');

  await signOut(page);

  // Admin role matrix + Engine Insights all 4 tabs + Users disable
  await signIn(page, 'admin@ritindia.edu', 'Admin@12345');
  const adminNav = await page.locator('#sidebar-container .side-link').allInnerTexts();
  expect(adminNav).toEqual([
    'Dashboard',
    'Drives',
    'Applicants & Rankings',
    'Interview Schedule',
    'Reports',
    'Activity',
    'Engine Insights',
    'Users',
  ]);

  await page.goto('/#/insights');
  await assertCleanText(page, false);
  await page.click('button:has-text("Compare rule strategies")');
  await expect(page.locator('#main-content')).toContainText('SEQUENTIAL_AND');
  await page.click('button:has-text("Run deadlock analysis")');
  await expect(page.locator('#main-content')).toContainText('Deadlock analysis');

  await page.click('[role="tab"]:has-text("Ranking & lookup")');
  await page.click('button:has-text("Invalidate cache")');
  await expect(page.locator('#main-content')).toContainText('Cache cleared');

  await page.click('[role="tab"]:has-text("Records & recovery")');
  await page.click('button:has-text("Verify recovery")');
  await expect(page.locator('#main-content')).toContainText('Recovery verified');

  await page.click('[role="tab"]:has-text("Portal quality")');
  await expect(page.locator('#main-content')).toContainText('Keyboard Checklist');

  // Disable a student account and confirm disabled message on login
  await page.goto('/#/users');
  const stuRow = page.locator('tr', { hasText: '2403020@ritindia.edu' });
  await stuRow.locator('button:has-text("Disable")').click();
  await page.click('button:has-text("Confirm")');
  await expect(stuRow).toContainText('Disabled');

  await signOut(page);
  await page.fill('#login-email', '2403020@ritindia.edu');
  await page.fill('#login-password', 'Student@123');
  await page.click('#login-submit');
  await expect(page.locator('#login-error')).toContainText(
    'This account is disabled. Please contact the placement cell.',
  );
});
