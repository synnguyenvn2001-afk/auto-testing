import { test as setup, expect } from '@playwright/test';
import path from 'node:path';
import { skipOnboardingTour } from './helpers';
import { AUTH_STATE_PATH } from './paths';

const authFile = AUTH_STATE_PATH;

setup('authenticate user once and save storage state', async ({ page }) => {
  setup.setTimeout(60000);

  const baseUrl = process.env.BASE_URL || (
    process.env.TEST_ENV === 'ppe'
      ? 'https://laand.vn'
      : (process.env.TEST_ENV === 'dr' ? 'https://dr.landbase.vn' : 'https://landbase.vn')
  );
  const isDev = (process.env.TEST_ENV === 'dev') || baseUrl.includes('dev');
  const isDr = (process.env.TEST_ENV === 'dr') || baseUrl.includes('dr.landbase.vn');
  const isPpe = (process.env.TEST_ENV === 'ppe') || (baseUrl.includes('laand.vn') && !baseUrl.includes('dev'));
  const defaultUsername = (isDev || isPpe || isDr) ? 'usert1' : 'user';
  const defaultPassword = (isDev || isPpe || isDr) ? 'Enao@123' : 'Enao@1234';
  const username = process.env.TEST_USERNAME || defaultUsername;
  const password = process.env.TEST_PASSWORD || defaultPassword;

  const envLabel = isDev ? 'DEV' : (isDr ? 'DR' : (isPpe ? 'PPE' : 'PROD'));
  console.log(`Navigating to ${baseUrl} [${envLabel}]...`);
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);
  await skipOnboardingTour(page);

  // 1. Tìm nút Đăng nhập góc trên phải & mở Modal Đăng nhập (thử lại nếu tour vừa đóng)
  const loginTrigger = page.locator('#login-trigger-btn, button:has-text("Đăng nhập")').first();
  const dialogModal = page.locator('div[role="dialog"]:not(#driver-popover-content)').first();
  await expect(loginTrigger).toBeVisible({ timeout: 15000 });
  console.log('Clicking login button...');

  for (let attempt = 0; attempt < 3; attempt++) {
    await skipOnboardingTour(page);
    await loginTrigger.click({ force: true });
    if (await dialogModal.isVisible({ timeout: 3500 }).catch(() => false)) {
      break;
    }
    await page.waitForTimeout(800);
  }

  // 2. Chờ Modal Popup Đăng nhập
  await expect(dialogModal).toBeVisible({ timeout: 10000 });

  const usernameInput = dialogModal.locator('input[placeholder*="tên đăng nhập"i], #login-username, input:not([type="password"])').first();
  const passwordInput = dialogModal.locator('#login-password, input[type="password"]').first();
  const submitBtn = dialogModal.locator('button').filter({ hasText: /^đăng nhập$/i }).or(dialogModal.locator('button[type="submit"]:not(:has-text("Google"))')).last();

  await expect(usernameInput).toBeVisible({ timeout: 10000 });
  console.log(`Filling credentials: ${username} / ${password}...`);
  await usernameInput.fill(username);
  await passwordInput.fill(password);

  // Đợi phản hồi API callback / session
  const authResponsePromise = page.waitForResponse(
    (res) => res.url().includes('/api/auth/callback/credentials') || res.url().includes('/api/auth/session'),
    { timeout: 15000 }
  ).catch(() => null);

  await submitBtn.click({ force: true });
  const authRes = await authResponsePromise;
  if (authRes) {
    console.log(`Auth API response: ${authRes.status()} ${authRes.url()}`);
  }

  await page.waitForTimeout(3000);
  await skipOnboardingTour(page);
  await dialogModal.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});

  // Kiểm tra bắt buộc đã có session cookie trước khi lưu (tránh lưu nhầm phiên Guest khi sai mật khẩu)
  const cookies = await page.context().cookies();
  const hasSessionCookie = cookies.some((c) => /session-token/i.test(c.name));
  expect(
    hasSessionCookie,
    `Đăng nhập thất bại trên ${envLabel} với tài khoản ${username} (không nhận được session-token cookie). Hãy kiểm tra lại mật khẩu tài khoản test.`
  ).toBe(true);

  // 3. Lưu toàn bộ Cookies, LocalStorage và Session Tokens vào file
  await page.context().storageState({ path: authFile });
  console.log(`✅ Saved storage state to ${authFile}`);
  if (!isDev && !isPpe && !isDr) {
    const legacyPath = path.join(path.dirname(authFile), 'user.json');
    await page.context().storageState({ path: legacyPath }).catch(() => {});
  }
});
