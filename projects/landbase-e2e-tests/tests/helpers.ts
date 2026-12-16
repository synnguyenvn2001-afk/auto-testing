import { Page, expect, test } from '@playwright/test';
import { AUTH_STATE_PATH } from './paths';

/**
 * Checks if the page or response is returning a Cloudflare 504 Gateway Timeout or 5xx Server Error,
 * and skips the test case with a clear reason.
 */
/**
 * Checks if the page or response is returning a Cloudflare 504 Gateway Timeout or 5xx Server Error.
 */
export async function checkAndSkipIf504(page: Page, response?: any): Promise<boolean> {
  return false;
}

/**
 * Navigates to a URL safely without skipping tests on 504.
 */
export async function gotoAndSkipIf504(page: Page, url: string, options?: Parameters<Page['goto']>[1]) {
  if (page.url() === url) {
    const hasError = await page.locator('text="Đã có lỗi xảy ra"').isVisible({ timeout: 500 }).catch(() => false);
    if (!hasError) {
      return { response: null, skipped: false };
    }
  }

  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000, ...options }).catch(() => null);
  return { response: res, skipped: false };
}

/**
 * Checks if the onboarding tour overlay (driver.js) is visible and skips it cleanly in 0ms.
 */
/**
 * Checks if the onboarding tour overlay (driver.js) is visible and skips it by clicking the 'x' (close) button.
 */
export async function skipOnboardingTour(page: Page) {
  // Đóng đúng cách toàn bộ Driver.js tour (kể cả tour thứ 2 xuất hiện nối tiếp như "Tìm kiếm" / "Bộ lọc tin rao vặt")
  // Dùng Playwright click thật vào nút Close của Driver.js và chờ 700ms để bắt luôn tour kế tiếp nếu có.
  const tourDialog = page
    .locator('#driver-popover-content, .driver-popover, div[role="dialog"]')
    .filter({ has: page.locator('button:has-text("Tiếp theo"), button:has-text("Quay lại"), button:has-text("Hoàn thành"), button:has-text("Hoàn tất"), .driver-popover-close-btn') })
    .first();

  for (let round = 0; round < 5; round++) {
    const isTourVisible = await tourDialog.isVisible({ timeout: round === 0 ? 500 : 800 }).catch(() => false);
    if (isTourVisible) {
      const closeBtn = tourDialog.locator('.driver-popover-close-btn, button.driver-close-btn, button[aria-label="Close"], button[title="Close"], button:has-text("×")').first();
      if (await closeBtn.isVisible({ timeout: 500 }).catch(() => false)) {
        await closeBtn.click({ force: true }).catch(() => {});
      } else {
        await page.keyboard.press('Escape').catch(() => {});
      }
      await page.waitForTimeout(700);
      continue;
    }

    const stillActive = await page.evaluate(() =>
      document.body.classList.contains('driver-active') || !!document.querySelector('.driver-overlay, .driver-popover, #driver-popover-content')
    ).catch(() => false);
    if (!stillActive) break;

    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(500);
  }

  // Dọn sạch tàn dư DOM/class nếu tour còn sót lại sau khi đã hủy state JS
  await page.evaluate(() => {
    try {
      document.querySelectorAll('.driver-overlay, .driver-popover, #driver-popover-content').forEach((el) => el.remove());
      document.body.classList.remove('driver-active', 'driver-fade');
    } catch {}
  }).catch(() => {});

  // Tự động đóng modal "Chọn vị trí quan tâm" nếu tài khoản trên PPE/DR chưa hoàn tất bước chọn vị trí lần đầu
  const locationModal = page.locator('div[role="dialog"]').filter({ hasText: /Chọn vị trí quan tâm/i }).first();
  if (await locationModal.isVisible({ timeout: 500 }).catch(() => false)) {
    const closeLocBtn = locationModal.getByRole('button', { name: /Đóng|Hủy|Close/i }).first();
    if (await closeLocBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await closeLocBtn.click({ force: true }).catch(() => {});
      await locationModal.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
    } else {
      await page.keyboard.press('Escape').catch(() => {});
    }
  }

  // Tự động đóng thanh Cookie consent ("LandBase sử dụng cookie...") để không che nút Hòm thư & các nút góc dưới
  const cookieBanner = page.locator('div, section, footer, aside').filter({ hasText: /sử dụng cookie/i }).last();
  if (await cookieBanner.isVisible({ timeout: 600 }).catch(() => false)) {
    const cookieAcceptBtn = cookieBanner.getByRole('button', { name: /Đồng ý/i }).first();
    if (await cookieAcceptBtn.isVisible({ timeout: 800 }).catch(() => false)) {
      await cookieAcceptBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(300);
    }
  }
}

/**
 * Quick check to dismiss onboarding guide if it appears during test execution
 */
export async function dismissGuideIfPresent(page: Page) {
  const closeTourBtn = page.locator('.driver-popover-close-btn, button:has-text("×"), button.driver-close-btn, [aria-label*="close"i]').first();
  if (await closeTourBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
    await closeTourBtn.click({ force: true }).catch(() => {});
    await page.waitForTimeout(300);
  }
}

/**
 * Logs in with the test user credentials if not already logged in.
 */
export async function loginIfNeeded(page: Page) {
  // 1. Kiểm tra trạng thái ĐÃ ĐĂNG NHẬP: không thấy nút Đăng nhập ở Header và có avatar/menu user hoặc nút Đăng xuất
  const guestLoginBtn = page.locator('#login-trigger-btn, header button:has-text("Đăng nhập")').first();
  const isGuestVisible = await guestLoginBtn.isVisible({ timeout: 2000 }).catch(() => false);
  const loggedInState = page.locator('button:has-text("Đăng xuất"), button[aria-label="Menu"], button[aria-label="Thông báo"]').first();
  if (!isGuestVisible && await loggedInState.isVisible({ timeout: 2000 }).catch(() => false)) {
    return; // Đã có Token hợp lệ từ storageState, bỏ qua bước đăng nhập!
  }

  // 2. Bấm nút "Đăng nhập" trên Header/Trang để bật Popup Đăng nhập
  const loginTrigger = page.locator('#login-trigger-btn, button:has-text("Đăng nhập")').first();
  
  // Nếu chưa thấy nút Đăng nhập trên trang hiện tại, điều hướng về Trang chủ để nạp nút Đăng nhập
  if (!await loginTrigger.isVisible({ timeout: 3000 }).catch(() => false)) {
    const baseUrl = process.env.BASE_URL || 'https://landbase.vn';
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await skipOnboardingTour(page);
  }

  if (await loginTrigger.isVisible({ timeout: 10000 }).catch(() => false)) {
    const currentUrl = page.url();

    // Bấm nút Đăng nhập góc trên phải
    await loginTrigger.click({ force: true }).catch(() => {});
    await page.waitForTimeout(1000); // Đợi Modal hiển thị hoàn tất

    const dialogModal = page.locator('div[role="dialog"]:not(#driver-popover-content)').first();
    await dialogModal.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});

    const usernameInput = dialogModal.locator('input[placeholder*="tên đăng nhập"i], #login-username, input:not([type="password"])').first();
    const passwordInput = dialogModal.locator('#login-password, input[type="password"]').first();
    // Dùng regex chính xác /^Đăng nhập$/i và .last() để tuyệt đối không bấm nhầm vào "Đăng nhập với Google"
    const submitBtn = dialogModal.locator('button').filter({ hasText: /^đăng nhập$/i }).or(dialogModal.locator('button[type="submit"]:not(:has-text("Google"))')).last();

    // Chờ ô nhập username sẵn sàng đến 10000ms
    if (await usernameInput.isVisible({ timeout: 10000 }).catch(() => false)) {
      const isDev = (process.env.TEST_ENV === 'dev') || (process.env.BASE_URL || '').includes('dev');
      const isDr = (process.env.TEST_ENV === 'dr') || (process.env.BASE_URL || '').includes('dr.landbase.vn');
      const isPpe = (process.env.TEST_ENV === 'ppe') || ((process.env.BASE_URL || '').includes('laand.vn') && !(process.env.BASE_URL || '').includes('dev'));
      const testUsername = process.env.TEST_USERNAME || (isDev || isPpe || isDr ? 'usert1' : 'user');
      const testPassword = process.env.TEST_PASSWORD || (isDev || isPpe || isDr ? 'Enao@123' : 'Enao@1234');

      await usernameInput.fill(testUsername).catch(() => {});
      await passwordInput.fill(testPassword).catch(() => {});
      await submitBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(3000); // Đợi xử lý login API & token

      await skipOnboardingTour(page);

      // Đợi Modal đóng hẳn (Login thành công hoàn toàn)
      await dialogModal.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});

      // Tự động lưu Token / Cookie vào file storageState để tái sử dụng
      await page.context().storageState({ path: AUTH_STATE_PATH }).catch(() => {});

      // Quay lại đúng URL ban đầu nếu bị chuyển trang
      if (currentUrl.includes('/tong-quan-tai-khoan') && !page.url().includes('/tong-quan-tai-khoan')) {
        await page.goto(currentUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(1000);
      }
    }
  }
}
/**
 * Sets up strict API response status checking for all test cases.
 * Listens for all HTTP responses from backend API endpoints.
 */
export function setupStrictApiCheck(page: Page) {
  const apiErrors: string[] = [];

  page.on('response', (res) => {
    const url = res.url();
    const status = res.status();

    const isStaticAsset = /\.(svg|png|jpg|jpeg|gif|webp|ico|css|woff2?|ttf|eot)(\?.*)?$/i.test(url);

    if (status >= 500 && (url.includes('/api/') || url.includes('/graphql')) && !isStaticAsset) {
      const errDetail = `[HTTP ${status}] ${url}`;
      console.warn(`⚠️ Cảnh báo Backend API: ${errDetail}`);
      apiErrors.push(errDetail);
    }
  });

  return {
    verifyNoApiFailures: () => {
      if (apiErrors.length > 0) {
        expect(
          apiErrors,
          `Phát hiện ${apiErrors.length} lỗi Server API (HTTP 5xx) từ Backend trong quá trình kiểm thử:\n${apiErrors.join('\n')}`
        ).toHaveLength(0);
      }
    }
  };
}
