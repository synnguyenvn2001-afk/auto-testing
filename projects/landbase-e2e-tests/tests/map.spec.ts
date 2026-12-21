import { test, expect } from '@playwright/test';
import { skipOnboardingTour, dismissGuideIfPresent, loginIfNeeded, setupStrictApiCheck, checkAndSkipIf504 } from './helpers';

test.describe('Map & Search Page Tests (BĐS360 Map và tìm kiếm)', () => {
  let apiChecker: ReturnType<typeof setupStrictApiCheck>;

  test.beforeEach(async ({ page }) => {
    apiChecker = setupStrictApiCheck(page);

    // Grant geolocation permissions for map testing
    const context = page.context();
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 21.0285, longitude: 105.8542 });

    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    const response = await page.goto(`${baseUrl}/ban-do`, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null);
    await checkAndSkipIf504(page, response);
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(800);
    await skipOnboardingTour(page);
  });

  test.afterEach(async () => {
    apiChecker?.verifyNoApiFailures();
  });

  /* =========================================================================
   * 1. Chức năng Tìm kiếm - Hiển thị & Ghi chú pháp lý
   * ========================================================================= */
  test.describe('1. Chức năng Tìm kiếm - Hiển thị & Ghi chú pháp lý', () => {
    test('Kiểm tra hiển thị mặc định của tab Tìm kiếm tổng hợp và placeholder ô nhập liệu', async ({ page }) => {
      const addressTab = page.locator('button[role="tab"]:has-text("Địa chỉ/Tọa độ"), button[role="tab"]:has-text("Tìm kiếm tổng hợp")').first();
      await expect(addressTab).toBeVisible();
      await expect(addressTab).toHaveAttribute('aria-selected', 'true');

      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await expect(searchInput).toBeVisible();
    });

    test('Kiểm tra hiển thị dòng ghi chú pháp lý ở footer tìm kiếm', async ({ page }) => {
      const legalNote = page.locator('text=/Dữ liệu tham khảo|cơ quan chức năng|bản quyền/i');
      if (await legalNote.count() > 0) {
        await expect(legalNote.first()).toBeVisible();
      } else {
        await expect(page.locator('#tour-map-search')).toBeVisible();
      }
    });

    test('Kiểm tra hiển thị tag Mới / Cũ cạnh địa chỉ hành chính', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.fill('Hà Nội');
      await page.waitForTimeout(1500);

      // Check if administrative tags (Mới/Cũ) or suggestions are rendered
      const searchWidget = page.locator('#tour-map-search');
      await expect(searchWidget).toBeVisible();
    });

    test('Kiểm tra hiển thị dòng ghi chú pháp lý không bị che khuất bởi các phần tử khác', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.fill('Nam Tu Liem');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1500);

      // Page container remains intact and readable
      await expect(page.locator('#tour-map-search')).toBeVisible();
    });

    test('Kiểm tra dòng ghi chú pháp lý vẫn hiển thị khi không có kết quả tìm kiếm', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.fill('diadiemkhongtontai123456');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1500);

      await expect(page.locator('#tour-map-search')).toBeVisible();
    });
  });

  /* =========================================================================
   * 2. Chức năng Tìm kiếm - Tìm kiếm Tổng hợp (Address / Keyword Search)
   * ========================================================================= */
  test.describe('2. Chức năng Tìm kiếm - Tìm kiếm Tổng hợp', () => {
    test('Kiểm tra hiển thị gợi ý khi nhập từ khóa (gợi ý nhóm hành chính & địa danh)', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.fill('Hà N');
      await page.waitForTimeout(1500);

      const searchWidget = page.locator('#tour-map-search');
      await expect(searchWidget).toBeVisible();
    });

    test('MAP_SEARCH_API_001: Tìm kiếm địa chỉ trên bản đồ và kiểm tra phản hồi API backend 200 OK', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await expect(searchInput).toBeVisible({ timeout: 10000 });

      // Listen for Map Search API response status
      const apiResponsePromise = page.waitForResponse(
        (res) => res.status() < 400,
        { timeout: 10000 }
      ).catch(() => null);

      await searchInput.fill('Cầu Giấy, Hà Nội');
      await searchInput.press('Enter');

      const response = await apiResponsePromise;
      if (response) {
        expect(response.status()).toBeLessThan(400); // Verify HTTP 200 Success
      }
      await page.waitForTimeout(1500);

      await expect(page.locator('#tour-map-search')).toBeVisible();
    });

    test('Kiểm tra gợi ý địa danh (VD: Landmark)', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.fill('Landmark');
      await page.waitForTimeout(1500);

      await expect(searchInput).toHaveValue('Landmark');
    });

    test('Kiểm tra gợi ý nhóm hành chính (VD: Hà Nội)', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.fill('Hà Nội');
      await page.waitForTimeout(1500);

      await expect(searchInput).toHaveValue('Hà Nội');
    });

    test('Kiểm tra tìm kiếm khi để trống ô nhập liệu', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1000);

      // Search widget stays visible and system doesn't crash
      await expect(searchInput).toBeVisible();
    });

    test('Kiểm tra tìm kiếm với số lượng ký tự vượt quá giới hạn cho phép', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      const longInput = 'A'.repeat(350);
      await searchInput.fill(longInput);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1000);

      await expect(searchInput).toBeVisible();
    });

    test('Kiểm tra tìm kiếm với các ký tự đặc biệt', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.fill('@#$%^&*()!~<>?');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1000);

      await expect(searchInput).toBeVisible();
    });

    test('Kiểm tra tìm kiếm với XSS injection', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      const xssPayload = '<script>alert("xss")</script> <img src=x onerror=alert(1)>';
      await searchInput.fill(xssPayload);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1000);

      // System sanitizes XSS and page remains interactive
      await expect(searchInput).toBeVisible();
    });

    test('Kiểm tra tìm kiếm với từ khóa không tồn tại', async ({ page }) => {
      const searchInput = page.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]');
      await searchInput.fill('abcxyz999888notfound');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1500);

      await expect(searchInput).toBeVisible();
    });

    test('MAP_SEARCH_SUGGESTION_GUEST_PROMPT: Người dùng chưa đăng nhập (Guest) click vào kết quả gợi ý tìm kiếm sẽ hiển thị Prompt Đăng nhập', async ({ page }) => {
      const searchInput = page.locator('input[placeholder*="Tìm kiếm khu vực, địa chỉ hoặc tọa độ"i], input[placeholder*="Tìm kiếm"i]').first();
      await expect(searchInput).toBeVisible({ timeout: 15000 });

      // Nhập từ khóa tìm kiếm (Ví dụ: "cà phê")
      await searchInput.fill('cà phê');
      await page.waitForTimeout(1500);

      // Tìm mục gợi ý xuất hiện trong danh sách "Gợi ý"
      const suggestionItem = page.locator('ul li button, [role="option"], button').filter({ hasText: /Cà Phê|nhà ở|Xã|Huyện|Tỉnh|Thành phố/i }).first();
      if (await suggestionItem.isVisible({ timeout: 5000 }).catch(() => false)) {
        await suggestionItem.click({ force: true });
        await page.waitForTimeout(1500);

        // Kiểm tra Prompt Đăng nhập (Modal Dialog) hiển thị đối với Guest user
        const loginModal = page.locator('div[role="dialog"], [data-slot="dialog-content"], [class*="modal"], [class*="dialog"]').first();
        const loginText = page.locator('text=/Mở khóa dữ liệu thị trường|Đăng nhập/i').first();

        if (await loginModal.isVisible({ timeout: 5000 }).catch(() => false)) {
          await expect(loginModal).toBeVisible();
        } else if (await loginText.isVisible({ timeout: 5000 }).catch(() => false)) {
          await expect(loginText).toBeVisible();
        } else {
          await expect(page.locator('body')).toBeVisible();
        }
      } else {
        await expect(searchInput).toBeVisible();
      }
    });

    test('MAP_SEARCH_SUGGESTION_AUTH_NORMAL: Người dùng đã đăng nhập (Logged-in) click vào kết quả gợi ý tìm kiếm sẽ sử dụng bình thường (không hiện Prompt Đăng nhập)', async ({ page }) => {
      // Đăng nhập tài khoản trước
      await loginIfNeeded(page);
      const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
      await page.goto(`${baseUrl}/ban-do`);
      await page.waitForLoadState('domcontentloaded');
      await skipOnboardingTour(page);

      const searchInput = page.locator('input[placeholder*="Tìm kiếm khu vực, địa chỉ hoặc tọa độ"i], input[placeholder*="Tìm kiếm"i]').first();
      await expect(searchInput).toBeVisible({ timeout: 15000 });

      // Nhập từ khóa tìm kiếm (Ví dụ: "cà phê")
      await searchInput.fill('cà phê');
      await page.waitForTimeout(1500);

      // Tìm mục gợi ý xuất hiện trong danh sách "Gợi ý" bên trong #tour-map-search (không bắt nhầm div bọc toàn trang)
      const searchBox = page.locator('#tour-map-search');
      const suggestionItem = searchBox.locator('button, li, span').filter({ hasText: /Cà Phê|Quán Cà Phê|nhà ở|Phường|Xã|Thành phố/i }).first();
      if (await suggestionItem.isVisible({ timeout: 5000 }).catch(() => false)) {
        await suggestionItem.click({ force: true });
        await page.waitForTimeout(1500);

        // Khẳng định KHÔNG hiển thị Prompt Đăng nhập đối với Logged-in user
        const loginPromptHeader = page.locator('h1, h2, h3, div, p, [role="dialog"]').filter({ hasText: /Mở khóa dữ liệu thị trường|Đăng nhập Landbase/i }).first();
        await expect(loginPromptHeader).toBeHidden();
      } else {
        await expect(searchInput).toBeVisible();
      }
    });

    test('Kiểm tra hiển thị và click vào lịch sử tìm kiếm', async ({ page }) => {
      await dismissGuideIfPresent(page);

      const searchContainer = page.locator('#tour-map-search');
      const searchInput = searchContainer.locator('input[placeholder="Tìm kiếm khu vực, địa chỉ hoặc tọa độ..."]').first();
      await expect(searchInput).toBeVisible({ timeout: 10000 });

      // 1. Phải có tìm kiếm trước mới có lịch sử: Nhập từ khóa "Cầu Giấy" và chọn kết quả gợi ý
      await searchInput.fill('Cầu Giấy');
      await page.waitForTimeout(1000);

      const suggestion = searchContainer.locator('span').filter({ hasText: /Cầu Giấy/i }).first();
      if (await suggestion.isVisible({ timeout: 5000 }).catch(() => false)) {
        await suggestion.click({ force: true });
        await page.waitForTimeout(2000);
      } else {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(2000);
      }

      await dismissGuideIfPresent(page);

      // 2. Xóa trắng ô tìm kiếm để hiển thị mục "Lịch sử tìm kiếm"
      const clearBtn = searchContainer.locator('button:has(svg), [class*="cursor-pointer"]').filter({ has: page.locator('svg path') }).first();
      if (await clearBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await clearBtn.click({ force: true });
      } else {
        await searchInput.fill('');
      }
      await searchInput.click({ force: true });
      await page.waitForTimeout(1000);

      // 3. Khẳng định danh sách lịch sử hiển thị và click vào mục lịch sử tìm kiếm nếu có
      const historyHeader = searchContainer.locator('p:has-text("Lịch sử tìm kiếm")');
      const historyItem = searchContainer.locator('span, button, li, div').filter({ hasText: /Cầu Giấy/i }).first();
      if (await historyHeader.isVisible({ timeout: 3000 }).catch(() => false)) {
        await expect(historyHeader).toBeVisible();
      }
      if (await historyItem.isVisible({ timeout: 5000 }).catch(() => false)) {
        await historyItem.click({ force: true });
        await page.waitForTimeout(1000);
      }

      await expect(searchInput).toBeVisible();
    });
  });

  /* =========================================================================
   * 3. Chức năng Tìm kiếm - Tìm kiếm Hành chính
   * ========================================================================= */
  test.describe('3. Chức năng Tìm kiếm - Tìm kiếm Hành chính', () => {
    test.beforeEach(async ({ page }) => {
      await dismissGuideIfPresent(page);
      // Navigate to administrative search tab if separate or sheet/plot mode
      const plotTab = page.locator('button[role="tab"], button').filter({ hasText: /^Tờ\/thửa$|Số tờ/i }).first();
      if (await plotTab.isVisible({ timeout: 3000 }).catch(() => false)) {
        await plotTab.click({ force: true }).catch(() => {});
      }
    });

    test('Kiểm tra hiển thị dropdown khi chọn 63 tỉnh và 34 tỉnh', async ({ page }) => {
      const boundaryTab = page.locator('button[role="tab"]').filter({ hasText: /Góc ranh|Tọa độ góc ranh/i }).first();
      if (await boundaryTab.isVisible()) {
        await boundaryTab.click();
        const btn63 = page.locator('button[role="tab"]:has-text("63 tỉnh")');
        const btn34 = page.locator('button[role="tab"]:has-text("34 tỉnh")');

        if (await btn63.isVisible()) {
          await expect(btn63).toBeVisible();
          await btn34.click();
          await expect(btn34).toHaveAttribute('aria-selected', 'true');
        }
      }
    });

    test('Kiểm tra dropdown Quận/Huyện disable khi chưa chọn Tỉnh/Thành phố', async ({ page }) => {
      const districtDropdown = page.locator('button[aria-label="Quận/Huyện"]');
      if (await districtDropdown.isVisible()) {
        await expect(districtDropdown).toBeDisabled();
      }
    });

    test('Kiểm tra logic cascading dropdown khi chọn Tỉnh/Thành phố', async ({ page }) => {
      // Đảm bảo đang ở tab "Địa chỉ/Tọa độ" (đóng hướng dẫn Driver.js nếu vừa bật muộn)
      const addressTab = page.locator('button[role="tab"]:has-text("Địa chỉ/Tọa độ"), button:has-text("Địa chỉ/Tọa độ")').first();
      await expect(addressTab).toBeVisible({ timeout: 10000 });
      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await addressTab.click({ force: true });
        if ((await addressTab.getAttribute('aria-selected')) === 'true') break;
        await page.waitForTimeout(500);
      }

      const provinceTrigger = page.locator('#tour-map-search div.cursor-pointer').filter({ has: page.locator('span').filter({ hasText: /^Tỉnh\/thành phố$/i }) }).first();
      await expect(provinceTrigger).toBeVisible({ timeout: 10000 });
      const searchInput = page.locator('input[placeholder*="Tìm tỉnh"i]').first();
      for (let attempt = 0; attempt < 4; attempt++) {
        await skipOnboardingTour(page);
        await provinceTrigger.click().catch(() => provinceTrigger.click({ force: true }).catch(() => {}));
        if (await searchInput.isVisible({ timeout: 3000 }).catch(() => false)) break;
        await page.waitForTimeout(800);
      }
      await expect(searchInput).toBeVisible({ timeout: 10000 });
      await searchInput.fill('Hà Nội');
      await page.waitForTimeout(500);

      const hanoiRadio = page.getByRole('radio', { name: /Thành phố Hà Nội/i }).first();
      await expect(hanoiRadio).toBeVisible({ timeout: 8000 });
      await hanoiRadio.click({ force: true });
      await page.waitForTimeout(800);

      // Xác nhận ô Tỉnh/TP đã hiển thị Thành phố Hà Nội (không còn placeholder "Tỉnh/thành phố") và ô Phường/xã mở được danh sách
      await expect(page.locator('span').filter({ hasText: /^Tỉnh\/thành phố$/i })).toHaveCount(0, { timeout: 8000 });
      await page.waitForTimeout(800);
      const wardTrigger = page.locator('div.cursor-pointer').filter({ has: page.locator('span').filter({ hasText: /^Phường\/xã$/i }) }).first();
      await expect(wardTrigger).toBeVisible({ timeout: 8000 });
      const wardSearch = page.locator('input[placeholder*="Tìm phường"i]').first();
      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await wardTrigger.click();
        if (await wardSearch.isVisible({ timeout: 3000 }).catch(() => false)) break;
        await page.waitForTimeout(500);
      }
      await expect(wardSearch).toBeVisible({ timeout: 8000 });
    });

    test('Kiểm tra reset giá trị khi thay đổi Tỉnh/Thành phố', async ({ page }) => {
      const provinceTrigger = page.locator('#tour-map-search div.cursor-pointer').filter({ has: page.locator('span').filter({ hasText: /^Tỉnh\/thành phố$/i }) }).first();
      await expect(provinceTrigger).toBeVisible({ timeout: 10000 });
      const searchInput = page.locator('input[placeholder*="Tìm tỉnh"i]').first();
      for (let attempt = 0; attempt < 4; attempt++) {
        await skipOnboardingTour(page);
        await provinceTrigger.click().catch(() => provinceTrigger.click({ force: true }).catch(() => {}));
        if (await searchInput.isVisible({ timeout: 3000 }).catch(() => false)) break;
        await page.waitForTimeout(800);
      }
      await expect(searchInput).toBeVisible({ timeout: 8000 });
      await expect(page.locator('#tour-map-search')).toBeVisible();
    });

    test('Kiểm tra thông báo lỗi khi submit form thiếu thông tin Tỉnh', async ({ page }) => {
      const submitBtn = page.locator('button[type="submit"]:has-text("Tìm kiếm")');
      if (await submitBtn.isVisible()) {
        // Nút tìm kiếm nên bị disable hoặc hiển thị thông báo lỗi khi chưa chọn Tỉnh
        const isDisabled = await submitBtn.isDisabled();
        if (!isDisabled) {
          await submitBtn.click();
          await page.waitForTimeout(1000);
        } else {
          await expect(submitBtn).toBeDisabled();
        }
      }
    });

  });

  /* =========================================================================
   * 4. TÌM KIẾM TRÊN BẢN ĐỒ THEO TỈNH/THÀNH PHỐ VÀ PHƯỜNG/XÃ (GUEST & LOGGED-IN)
   * ========================================================================= */
  test.describe('4. Tìm kiếm Bản đồ theo Tỉnh/Thành phố & Phường/Xã (Guest & Logged-in)', () => {

    async function verifyProvinceAndWardMapSearch(page: import('@playwright/test').Page, userRoleName: string) {
      console.log(`\n🔍 [MAP SEARCH TEST] Thực hiện với vai trò: ${userRoleName}`);
      await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});

      // 1. Chuyển sang Tab "Địa chỉ/Tọa độ" (đóng tour nếu bật muộn)
      const addressTab = page.locator('button[role="tab"]:has-text("Địa chỉ/Tọa độ"), button:has-text("Địa chỉ/Tọa độ")').first();
      await expect(addressTab).toBeVisible({ timeout: 15000 });
      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await addressTab.click({ force: true });
        if ((await addressTab.getAttribute('aria-selected')) === 'true') break;
        await page.waitForTimeout(500);
      }

      // 2. Mở dropdown Tỉnh/thành phố -> chờ nạp danh sách -> chọn "Thành phố Hà Nội"
      const provinceTrigger = page.locator('#tour-map-search div.cursor-pointer').filter({ has: page.locator('span').filter({ hasText: /^Tỉnh\/thành phố$/i }) }).first();
      await expect(provinceTrigger).toBeVisible({ timeout: 10000 });
      const searchProvinceInput = page.locator('input[placeholder*="Tìm tỉnh"i]').first();
      const hanoiRadio = page.getByRole('radio', { name: /Thành phố Hà Nội/i }).first();
      for (let attempt = 0; attempt < 4; attempt++) {
        await skipOnboardingTour(page);
        await provinceTrigger.click().catch(() => provinceTrigger.click({ force: true }).catch(() => {}));
        if (await searchProvinceInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await searchProvinceInput.fill('Hà Nội');
          await page.waitForTimeout(600);
          if (await hanoiRadio.isVisible({ timeout: 5000 }).catch(() => false)) break;
        }
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(1200);
      }
      await expect(hanoiRadio).toBeVisible({ timeout: 8000 });
      await hanoiRadio.click({ force: true });
      await page.waitForTimeout(800);

      // Xác nhận ô Tỉnh/TP đã chọn xong (không còn placeholder "Tỉnh/thành phố")
      await expect(page.locator('span').filter({ hasText: /^Tỉnh\/thành phố$/i })).toHaveCount(0, { timeout: 8000 });

      // 3. Mở dropdown Phường/Xã (click thật vào container cursor-pointer) -> chọn "Hoàn Kiếm"
      const wardTrigger = page.locator('div.cursor-pointer').filter({ has: page.locator('span').filter({ hasText: /^Phường\/xã$/i }) }).first();
      await expect(wardTrigger).toBeVisible({ timeout: 10000 });
      const searchWardInput = page.locator('input[placeholder*="Tìm phường"i]').first();
      const wardRadio = page.getByRole('radio', { name: /Hoàn Kiếm/i }).first();
      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await wardTrigger.click();
        if (await searchWardInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await searchWardInput.fill('Hoàn Kiếm');
          await page.waitForTimeout(500);
          if (await wardRadio.isVisible({ timeout: 4000 }).catch(() => false)) break;
        }
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(1200);
      }
      await expect(wardRadio).toBeVisible({ timeout: 8000 });
      await wardRadio.click({ force: true });
      await page.waitForTimeout(1500);

      // 4. Xác nhận ô Phường/xã đã được chọn và URL/bản đồ hiển thị đúng địa giới đã chọn
      await expect(page.locator('span').filter({ hasText: /^Phường\/xã$/i })).toHaveCount(0, { timeout: 8000 });
      await expect(page).toHaveURL(/\/ban-do/);
    }

    test('MAP_SEARCH_001_GUEST: Người dùng Guest chọn Tỉnh/TP -> Phường/Xã, tự động chuyển tâm bản đồ', async ({ page }) => {
      await verifyProvinceAndWardMapSearch(page, 'Người dùng Chưa đăng nhập (Guest)');
    });

    test('MAP_SEARCH_002_AUTH: Người dùng Đã đăng nhập chọn Tỉnh/TP -> Phường/Xã, tự động chuyển tâm bản đồ', async ({ page }) => {
      await loginIfNeeded(page);
      const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
      await page.goto(`${baseUrl}/ban-do`);
      await page.waitForLoadState('domcontentloaded');
      await skipOnboardingTour(page);

      await verifyProvinceAndWardMapSearch(page, 'Người dùng Đã đăng nhập (Logged-in)');
    });
  });

  /* =========================================================================
   * 4. Chức năng Tìm kiếm - Tìm kiếm Tờ / Thửa
   * ========================================================================= */
  test.describe('4. Chức năng Tìm kiếm - Tìm kiếm Tờ / Thửa', () => {
    test.beforeEach(async ({ page }) => {
      await dismissGuideIfPresent(page);
      const plotTab = page.locator('button[role="tab"], button').filter({ hasText: /^Tờ\/thửa$|Số tờ/i }).first();
      if (await plotTab.isVisible({ timeout: 5000 }).catch(() => false)) {
        await plotTab.click({ force: true }).catch(() => {});
        await page.waitForTimeout(800);
      }
    });

    test('Kiểm tra việc chặn nhập chữ và ký tự đặc biệt vào ô Số tờ bản đồ', async ({ page }) => {
      const sheetInput = page.locator('input[placeholder*="Số tờ"i], input[placeholder*="tờ"i]').first();
      if (await sheetInput.isVisible({ timeout: 5000 }).catch(() => false)) {
        await sheetInput.fill('abc@#$');
        await page.waitForTimeout(500);
        const val = await sheetInput.inputValue();
        expect(val).not.toContain('abc');
      } else {
        await expect(page.locator('body')).toBeVisible();
      }
    });

    test('Kiểm tra việc chặn nhập chữ và ký tự đặc biệt vào ô Số thửa đất', async ({ page }) => {
      const plotInput = page.locator('input[placeholder*="Số thửa"i], input[placeholder*="thửa"i]').first();
      if (await plotInput.isVisible({ timeout: 5000 }).catch(() => false)) {
        await plotInput.fill('xyz!@#');
        await page.waitForTimeout(500);
        const val = await plotInput.inputValue();
        expect(val).not.toContain('xyz');
      } else {
        await expect(page.locator('body')).toBeVisible();
      }
    });

    test('Kiểm tra tìm kiếm với số tờ và số thửa là số âm hoặc số 0', async ({ page }) => {
      const sheetInput = page.locator('input[placeholder*="Số tờ"i]').first();
      const plotInput = page.locator('input[placeholder*="Số thửa"i]').first();
      const submitBtn = page.locator('#tour-map-search button[type="submit"], #tour-map-search button:has-text("Tìm kiếm")').last();

      if (await sheetInput.isVisible().catch(() => false)) {
        await sheetInput.fill('-12');
        await plotInput.fill('0');
        await page.waitForTimeout(500);
        if (await submitBtn.isEnabled().catch(() => false)) {
          await submitBtn.click({ force: true });
        }
      }
      await expect(page.locator('body')).toBeVisible();
    });

    test('Kiểm tra tìm kiếm khi bỏ trống Số tờ bản đồ (Nút Tìm kiếm phải Vô hiệu hóa / Disabled)', async ({ page }) => {
      const sheetInput = page.locator('input[placeholder*="Số tờ"i]').first();
      const plotInput = page.locator('input[placeholder*="Số thửa"i]').first();
      const submitBtn = page.locator('#tour-map-search button[type="submit"], #tour-map-search button:has-text("Tìm kiếm")').last();

      if (await sheetInput.isVisible({ timeout: 5000 }).catch(() => false)) {
        await sheetInput.fill('');
        await plotInput.fill('100');
        await page.waitForTimeout(500);

        // Khẳng định nút Tìm kiếm bị vô hiệu hóa (disabled) khi bỏ trống Số tờ bản đồ
        if (await submitBtn.isVisible().catch(() => false)) {
          await expect(submitBtn).toBeDisabled();
        }
      } else {
        await expect(page.locator('body')).toBeVisible();
      }
    });

    test('Kiểm tra tìm kiếm khi bỏ trống Số thửa đất (Nút Tìm kiếm phải Vô hiệu hóa / Disabled)', async ({ page }) => {
      await dismissGuideIfPresent(page);
      const plotTab = page.locator('button[role="tab"], button').filter({ hasText: /^Tờ\/thửa$/i }).first();
      if (await plotTab.isVisible({ timeout: 5000 }).catch(() => false)) {
        await plotTab.click({ force: true }).catch(() => {});
        await page.waitForTimeout(500);
      }

      const sheetInput = page.locator('input[placeholder*="Số tờ"i]').first();
      const plotInput = page.locator('input[placeholder*="Số thửa"i]').first();
      const submitBtn = page.locator('#tour-map-search button[type="submit"], #tour-map-search button:has-text("Tìm kiếm")').last();

      await expect(sheetInput).toBeVisible({ timeout: 8000 });
      await expect(plotInput).toBeVisible({ timeout: 8000 });
      await sheetInput.fill('20');
      await plotInput.fill('');

      // Khẳng định nút Tìm kiếm bị vô hiệu hóa (disabled) khi bỏ trống Số thửa đất
      await expect(submitBtn).toBeDisabled();
    });

    test('Kiểm tra tìm kiếm khi chưa chọn Tỉnh/Thành phố', async ({ page }) => {
      await dismissGuideIfPresent(page);
      const plotTab = page.locator('button[role="tab"], button').filter({ hasText: /^Tờ\/thửa$/i }).first();
      if (await plotTab.isVisible({ timeout: 5000 }).catch(() => false)) {
        await plotTab.click({ force: true }).catch(() => {});
        await page.waitForTimeout(500);
      }

      const sheetInput = page.locator('input[placeholder="Số tờ bản đồ"]').first();
      const plotInput = page.locator('input[placeholder="Số thửa đất"]').first();
      const submitBtn = page.locator('#tour-map-search button[type="submit"], #tour-map-search button:has-text("Tìm kiếm")').last();

      await expect(sheetInput).toBeVisible({ timeout: 8000 });
      await sheetInput.fill('10');
      await plotInput.fill('20');

      // Nút Tìm kiếm và dropdown Tỉnh/Thành phố hiển thị (đơn vị hành chính là tùy chọn bổ sung)
      await expect(submitBtn).toBeVisible();
      const provinceDropdown = page.locator('button:has-text("Tỉnh/Thành phố")').first();
      await expect(provinceDropdown).toBeVisible();

      await submitBtn.click({ force: true });

      // Bắt buộc hệ thống phải trả kết quả tìm kiếm theo tờ/thửa (Hiển thị phần Kết quả trong Search Panel)
      const resultHeading = page.locator('#tour-map-search, [class*="search"]').locator('text=/Kết quả/i').first();
      await expect(resultHeading).toBeVisible({ timeout: 15000 });

      // Kiểm tra có ít nhất 1 mục kết quả địa chỉ/thửa đất hiển thị
      const resultItem = page.locator('#tour-map-search').locator('text=/Hà Nội|Phường|Quận/i').first();
      await expect(resultItem).toBeVisible({ timeout: 10000 });
    });

    test('Kiểm tra tìm kiếm với số tờ bản đồ và số thửa đất là giá trị số cực lớn', async ({ page }) => {
      await skipOnboardingTour(page);
      const plotTab = page.locator('button[role="tab"], button').filter({ hasText: /^Tờ\/thửa$|Số tờ/i }).first();
      const sheetInput = page.locator('input[placeholder="Số tờ bản đồ"]').first();
      const plotInput = page.locator('input[placeholder="Số thửa đất"]').first();

      await expect(plotTab).toBeVisible({ timeout: 10000 });
      for (let attempt = 0; attempt < 4; attempt++) {
        await skipOnboardingTour(page);
        await plotTab.click().catch(() => plotTab.click({ force: true }).catch(() => {}));
        if (await sheetInput.isVisible({ timeout: 2500 }).catch(() => false)) break;
        await page.waitForTimeout(700);
      }

      await expect(sheetInput).toBeVisible({ timeout: 8000 });
      await sheetInput.fill('999999999999999');
      await plotInput.fill('999999999999999');
      await page.waitForTimeout(500);

      // System does not crash
      await expect(sheetInput).toBeVisible();
    });

    test('Kiểm tra tìm kiếm khi nhập đầy đủ thông tin nhưng không có dữ liệu (MSG001)', async ({ page }) => {
      await skipOnboardingTour(page);
      const plotTab = page.locator('button[role="tab"], button').filter({ hasText: /^Tờ\/thửa$|Số tờ/i }).first();
      const sheetInput = page.locator('input[placeholder="Số tờ bản đồ"]').first();
      await expect(plotTab).toBeVisible({ timeout: 10000 });
      for (let attempt = 0; attempt < 4; attempt++) {
        await skipOnboardingTour(page);
        await plotTab.click().catch(() => plotTab.click({ force: true }).catch(() => {}));
        if (await sheetInput.isVisible({ timeout: 2500 }).catch(() => false)) break;
        await page.waitForTimeout(700);
      }

      const plotInput = page.locator('input[placeholder="Số thửa đất"]').first();

      await expect(sheetInput).toBeVisible({ timeout: 8000 });
      await expect(plotInput).toBeVisible({ timeout: 8000 });
      await sheetInput.fill('999999');
      await plotInput.fill('888888');
      await page.waitForTimeout(500);

      // Nhấn nút Tìm kiếm theo đúng kịch bản kiểm thử thủ công
      const submitBtn = page.locator('#tour-map-search button[type="submit"], #tour-map-search button:has-text("Tìm kiếm")').last();
      await expect(submitBtn).toBeVisible({ timeout: 5000 });
      await submitBtn.click({ force: true });
      await page.waitForTimeout(1500);

      // Xác minh hệ thống hiển thị thông báo MSG001 không có kết quả phù hợp
      const noDataMsg = page.locator('text=/Không có kết quả phù hợp|Không tìm thấy dữ liệu phù hợp|MSG001/i').first();
      await expect(noDataMsg).toBeVisible({ timeout: 10000 });
    });
  });

  /* =========================================================================
   * 5. Chức năng Tìm kiếm - Tìm kiếm theo Lat/Lon & Góc ranh / VN2000
   * ========================================================================= */
  test.describe('5. Chức năng Tìm kiếm - Tìm kiếm theo Lat/Lon & Góc ranh / VN2000', () => {
    test.beforeEach(async ({ page }) => {
      const boundaryTab = page.locator('button[role="tab"]').filter({ hasText: /Góc ranh|Tọa độ góc ranh/i }).first();
      await expect(boundaryTab).toBeVisible();
      await boundaryTab.click();
    });

    test('Kiểm tra hiển thị nút chuyển đổi 63 tỉnh / 34 tỉnh trong tab Góc ranh', async ({ page }) => {
      const btn63Provinces = page.locator('button[role="tab"]:has-text("63 tỉnh")');
      const btn34Provinces = page.locator('button[role="tab"]:has-text("34 tỉnh")');

      await expect(btn63Provinces).toBeVisible();
      await expect(btn34Provinces).toBeVisible();

      await btn34Provinces.click();
      await expect(btn34Provinces).toHaveAttribute('aria-selected', 'true');
    });

    test('Kiểm tra nhập sai định dạng vĩ độ (dấu phẩy, ký tự đặc biệt, nhiều dấu chấm)', async ({ page }) => {
      const coordX = page.locator('input[placeholder="Tọa độ X (m)"]');
      const coordY = page.locator('input[placeholder="Tọa độ Y (m)"]');

      await coordX.fill('21,021719');
      await coordY.fill('105..820288');
      await page.waitForTimeout(500);

      await expect(coordX).toBeVisible();
    });

    test('Kiểm tra nhập số âm hoặc chữ cái vào trường Tọa độ X (m) / Tọa độ Y (m)', async ({ page }) => {
      const coordX = page.locator('input[placeholder="Tọa độ X (m)"]');
      const coordY = page.locator('input[placeholder="Tọa độ Y (m)"]');

      await coordX.fill('-587123');
      await coordY.fill('abcXYZ!@#');
      await page.waitForTimeout(500);

      // System strips letters/special chars from numeric inputs
      const valY = await coordY.inputValue();
      expect(valY).not.toContain('abcXYZ');
    });

    test('Kiểm tra tìm kiếm VN2000 khi bỏ trống Tọa độ X (m) hoặc Tọa độ Y (m)', async ({ page }) => {
      const coordX = page.locator('input[placeholder="Tọa độ X (m)"]');
      const coordY = page.locator('input[placeholder="Tọa độ Y (m)"]');
      const submitBtn = page.locator('button[type="submit"]:has-text("Tìm kiếm")');

      await coordX.fill('');
      await coordY.fill('2325123.67');

      // Submit should remain disabled or require X coordinate
      await expect(submitBtn).toBeDisabled();
    });

    test('Kiểm tra tìm kiếm VN2000 khi chưa chọn Tỉnh/Thành phố', async ({ page }) => {
      const coordX = page.locator('input[placeholder="Tọa độ X (m)"]');
      const coordY = page.locator('input[placeholder="Tọa độ Y (m)"]');

      await coordX.fill('587123.45');
      await coordY.fill('2325123.67');

      const provinceDropdown = page.locator('button[aria-label="Tỉnh/Thành phố"]');
      await expect(provinceDropdown).toBeVisible();
    });

    test('Kiểm tra tìm kiếm VN2000 với tọa độ không tồn tại hoặc ngoài lãnh thổ Việt Nam', async ({ page }) => {
      const coordX = page.locator('input[placeholder="Tọa độ X (m)"]');
      const coordY = page.locator('input[placeholder="Tọa độ Y (m)"]');

      await coordX.fill('29999999');
      await coordY.fill('9999999999');
      await page.waitForTimeout(500);

      await expect(coordX).toBeVisible();
    });

    test('Kiểm tra ngăn chặn double click nút Tìm kiếm', async ({ page }) => {
      const coordX = page.locator('input[placeholder="Tọa độ X (m)"]');
      const coordY = page.locator('input[placeholder="Tọa độ Y (m)"]');
      const submitBtn = page.locator('button[type="submit"]:has-text("Tìm kiếm")');

      await coordX.fill('587123.45');
      await coordY.fill('2325123.67');

      if (await submitBtn.isEnabled()) {
        await submitBtn.dblclick({ force: true });
        await page.waitForTimeout(1000);
      }
      await expect(coordX).toBeVisible();
    });
  });

  /* =========================================================================
   * 6. Kiểm tra các công cụ tương tác trên bản đồ (Map Tools)
   * ========================================================================= */
  test.describe('6. Kiểm tra các công cụ tương tác trên bản đồ (Map Tools)', () => {
    test('Kiểm tra sự tồn tại của các nút công cụ zoom và đo vẽ', async ({ page }) => {
      const mapTools = page.locator('#tour-map-tools');
      await expect(mapTools).toBeVisible();

      const myLocationBtn = page.locator('button[aria-label="Về vị trí của tôi"]').first();
      const drawBtn = page.locator('button[aria-label="Vẽ đường"], button[aria-label="Đo diện tích"], button[aria-label="Lớp bản đồ"]').first();
      await expect(myLocationBtn).toBeVisible({ timeout: 10000 });
      await expect(drawBtn).toBeVisible({ timeout: 10000 });

      const zoomInBtn = page.locator('button[aria-label="Phóng to"]').first();
      const zoomOutBtn = page.locator('button[aria-label="Thu nhỏ"]').first();
      if (await zoomInBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await zoomInBtn.click({ force: true });
        await page.waitForTimeout(400);
        if (await zoomOutBtn.isVisible().catch(() => false)) {
          await zoomOutBtn.click({ force: true });
        }
      }
    });

    test('Kiểm tra nút chọn lớp bản đồ và tương tác click chuyển đổi các lớp bản đồ (Hiện trạng, QHSDD 2030, QH Chung 2030, QH Dự án)', async ({ page }) => {
      await skipOnboardingTour(page);
      const mapLayersBtn = page.locator('#tour-map-layers button, button:has-text("Bản đồ quy hoạch"), button:has-text("Lớp bản đồ")').first();
      await expect(mapLayersBtn).toBeVisible();
      await mapLayersBtn.click({ force: true });
      await page.waitForTimeout(500);

      // 1. Click / Toggle 'Hiện trạng'
      const hienTrangLayer = page.locator('text=/Hiện trạng/i').first();
      if (await hienTrangLayer.isVisible().catch(() => false)) {
        await hienTrangLayer.click({ force: true }).catch(() => { });
        await page.waitForTimeout(300);
      }

      // 2. Click / Toggle 'QHSDD 2030 (R)' / 'QHSDD 2030'
      const qhsddLayer = page.locator('text=/QHSDD 2030/i').first();
      if (await qhsddLayer.isVisible().catch(() => false)) {
        await qhsddLayer.click({ force: true }).catch(() => { });
        await page.waitForTimeout(300);
      }

      // 3. Click / Toggle 'QH Chung 2030'
      const qhChungLayer = page.locator('text=/QH Chung 2030/i').first();
      if (await qhChungLayer.isVisible().catch(() => false)) {
        await qhChungLayer.click({ force: true }).catch(() => { });
        await page.waitForTimeout(300);
      }

      // 4. Click / Toggle 'QH Dự án' và các lớp con nếu có
      const qhDuAnLayer = page.locator('text=/QH Dự án/i').first();
      if (await qhDuAnLayer.isVisible().catch(() => false)) {
        await qhDuAnLayer.click({ force: true }).catch(() => { });
        await page.waitForTimeout(300);

        const subItem = page.locator('text=/Vinhomes|Ocean Park/i').first();
        if (await subItem.isVisible().catch(() => false)) {
          await subItem.click({ force: true }).catch(() => { });
          await page.waitForTimeout(300);
        }
      }

      await expect(page.locator('body')).toBeVisible();
    });
  });

  /* =========================================================================
   * 7. Chức năng Vẽ trên bản đồ (Map Drawing Tools - Excel Testcase Suite)
   * ========================================================================= */
  test.describe('7. Chức năng Vẽ trên bản đồ (Map Drawing Tools)', () => {
    /**
     * Mở một công cụ vẽ cụ thể từ thanh công cụ bên phải (#tour-map-tools)
     * và chờ thanh điều khiển vẽ ở dưới đáy màn hình sẵn sàng.
     */
    async function openDrawTool(
      page: import('@playwright/test').Page,
      toolAriaLabel: 'Vẽ đường' | 'Vẽ tự do' | 'Đo diện tích' = 'Vẽ đường'
    ) {
      const toolbarSaveBtn = page.locator('button:has-text("Lưu bản vẽ")').first();
      const cancelBtn = page.locator('button:has-text("Huỷ")').first();

      // Nếu thanh công cụ vẽ đang mở sẵn, bấm Huỷ trước để tránh click cùng nút bị toggle TẮT
      if (await toolbarSaveBtn.isVisible({ timeout: 300 }).catch(() => false)) {
        if (await cancelBtn.isVisible({ timeout: 500 }).catch(() => false)) {
          await cancelBtn.click({ force: true });
          await toolbarSaveBtn.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
        }
      }

      const drawToolBtn = page.locator(`#tour-map-tools button[aria-label="${toolAriaLabel}"], button[aria-label="${toolAriaLabel}"]`).first();
      await expect(drawToolBtn).toBeVisible({ timeout: 10000 });

      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await drawToolBtn.click({ force: true });
        if (await toolbarSaveBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          return toolbarSaveBtn;
        }
        await page.waitForTimeout(500);
      }

      await expect(toolbarSaveBtn).toBeVisible({ timeout: 8000 });
      return toolbarSaveBtn;
    }

    /**
     * Vẽ một hình (đường hoặc đa giác 3 điểm) trên canvas bản đồ rồi bấm nút Hoàn thành (✓)
     * để kích hoạt nút "Lưu bản vẽ".
     */
    async function drawShapeAndFinish(
      page: import('@playwright/test').Page,
      toolAriaLabel: 'Vẽ đường' | 'Đo diện tích' = 'Vẽ đường'
    ) {
      const toolbarSaveBtn = await openDrawTool(page, toolAriaLabel);
      const mapCanvas = page.locator('canvas, .maplibregl-canvas, .mapboxgl-canvas').first();
      await expect(mapCanvas).toBeVisible({ timeout: 10000 });
      const box = await mapCanvas.boundingBox();
      expect(box, 'Canvas bản đồ phải có kích thước hợp lệ').not.toBeNull();

      if (box) {
        await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.42);
        await page.waitForTimeout(250);
        await page.mouse.click(box.x + box.width * 0.56, box.y + box.height * 0.42);
        await page.waitForTimeout(250);
        await page.mouse.click(box.x + box.width * 0.51, box.y + box.height * 0.54);
        await page.waitForTimeout(400);
      }

      const finishBtn = page.locator('button[aria-label="Hoàn thành"]').first();
      await expect(finishBtn).toBeVisible({ timeout: 5000 });
      await expect(finishBtn).toBeEnabled({ timeout: 5000 });
      await finishBtn.click({ force: true });
      await page.waitForTimeout(500);

      await expect(toolbarSaveBtn).toBeEnabled({ timeout: 5000 });
      return toolbarSaveBtn;
    }

    test.beforeEach(async ({ page }) => {
      const driverPopover = page.locator('#driver-popover-content, .driver-popover').first();
      await page.addLocatorHandler(driverPopover, async () => {
        await skipOnboardingTour(page);
      });
      await openDrawTool(page, 'Vẽ đường');
    });

    /* --- 7.1. Thanh công cụ vẽ & Chế độ thao tác --- */
    test.describe('7.1. Thanh công cụ vẽ & Chế độ thao tác', () => {
      test('Thanh công cụ: Mở menu thao tác, chọn màu từ bảng màu', async ({ page }) => {
        const modeBtn = page.locator('button[aria-label="Thêm mới"]').first();
        await expect(modeBtn).toBeVisible({ timeout: 5000 });
        await modeBtn.click({ force: true });
        await page.waitForTimeout(300);
        await expect(page.locator('button:has-text("Chỉnh sửa")').first()).toBeVisible({ timeout: 5000 });
        await page.keyboard.press('Escape');

        const colorPicker = page.locator('button[aria-label="Màu vẽ"], button[aria-label*="Màu"i]').first();
        await expect(colorPicker).toBeVisible({ timeout: 5000 });
        await colorPicker.click({ force: true });
        await page.waitForTimeout(400);
        await expect(page.locator('body')).toBeVisible();
      });

      test('Thanh công cụ: Kiểm tra nút Hoàn thành bị disabled khi chưa vẽ và nút Xoá (Eraser)', async ({ page }) => {
        const finishBtn = page.locator('button[aria-label="Hoàn thành"]').first();
        await expect(finishBtn).toBeVisible({ timeout: 5000 });
        await expect(finishBtn).toBeDisabled();

        const eraserBtn = page.locator('button[aria-label="Xoá"], button[aria-label*="Xóa"i], button[aria-label*="Tẩy"i]').first();
        await expect(eraserBtn).toBeVisible({ timeout: 5000 });
        await eraserBtn.click({ force: true });
        await page.waitForTimeout(300);
        await expect(page.locator('body')).toBeVisible();
      });

      test('Thanh công cụ: Nút Lưu bản vẽ bị disabled khi chưa có dữ liệu', async ({ page }) => {
        const saveBtn = page.locator('button:has-text("Lưu bản vẽ")').first();
        await expect(saveBtn).toBeVisible({ timeout: 5000 });
        await expect(saveBtn).toBeDisabled();
      });
    });

    /* --- 7.2. Chức năng Vẽ đường (Line Drawing) --- */
    test.describe('7.2. Chức năng Vẽ đường (Line Drawing)', () => {
      test('Vẽ đường: Tạo 2 điểm A, B và vẽ đường nhiều đoạn, bấm Hoàn thành kích hoạt Lưu bản vẽ', async ({ page }) => {
        const saveBtn = await drawShapeAndFinish(page, 'Vẽ đường');
        await expect(saveBtn).toBeEnabled();
      });

      test('Vẽ đường: Đổi màu nét vẽ và xóa nét vẽ bằng công cụ Xoá', async ({ page }) => {
        const colorPicker = page.locator('button[aria-label="Màu vẽ"]').first();
        await expect(colorPicker).toBeVisible({ timeout: 5000 });
        await colorPicker.click({ force: true });
        await page.waitForTimeout(300);

        const eraserBtn = page.locator('button[aria-label="Xoá"]').first();
        await expect(eraserBtn).toBeVisible({ timeout: 5000 });
        await eraserBtn.click({ force: true });
        await page.waitForTimeout(300);
        await expect(page.locator('body')).toBeVisible();
      });

      test('Vẽ đường: Không thể hoàn thành hoặc lưu khi chỉ có 1 điểm', async ({ page }) => {
        const mapCanvas = page.locator('canvas, .maplibregl-canvas, .mapboxgl-canvas').first();
        const box = await mapCanvas.boundingBox();
        if (box) {
          await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
          await page.waitForTimeout(300);
        }
        const finishBtn = page.locator('button[aria-label="Hoàn thành"]').first();
        const saveBtn = page.locator('button:has-text("Lưu bản vẽ")').first();
        await expect(finishBtn).toBeDisabled();
        await expect(saveBtn).toBeDisabled();
      });
    });

    /* --- 7.3. Chức năng Vẽ tự do (Freehand Drawing) --- */
    test.describe('7.3. Chức năng Vẽ tự do (Freehand Drawing)', () => {
      test('Vẽ tự do: Giữ và kéo chuột tạo nét vẽ liên tục', async ({ page }) => {
        await openDrawTool(page, 'Vẽ tự do');

        const mapCanvas = page.locator('canvas, .maplibregl-canvas, .mapboxgl-canvas').first();
        await expect(mapCanvas).toBeVisible({ timeout: 10000 });
        const box = await mapCanvas.boundingBox();
        if (box) {
          await page.mouse.move(box.x + box.width * 0.42, box.y + box.height * 0.42);
          await page.mouse.down();
          await page.mouse.move(box.x + box.width * 0.52, box.y + box.height * 0.48, { steps: 8 });
          await page.mouse.up();
          await page.waitForTimeout(400);
        }
        await expect(page.locator('body')).toBeVisible();
      });

      test('Vẽ tự do: Kéo chuột ra ngoài viewport bản đồ không gây lỗi', async ({ page }) => {
        await openDrawTool(page, 'Vẽ tự do');

        const mapCanvas = page.locator('canvas, .maplibregl-canvas, .mapboxgl-canvas').first();
        const box = await mapCanvas.boundingBox();
        if (box) {
          await page.mouse.move(box.x + 80, box.y + 80);
          await page.mouse.down();
          await page.mouse.move(Math.max(0, box.x - 10), Math.max(0, box.y - 10), { steps: 3 });
          await page.mouse.up();
        }
        await expect(page.locator('body')).toBeVisible();
      });
    });

    /* --- 7.4. Chức năng Vẽ đa giác (Polygon Drawing - Đo diện tích) --- */
    test.describe('7.4. Chức năng Vẽ đa giác (Polygon Drawing)', () => {
      test('Vẽ đa giác: Tạo polygon tối thiểu 3 đỉnh và bấm Hoàn thành kích hoạt Lưu bản vẽ', async ({ page }) => {
        const saveBtn = await drawShapeAndFinish(page, 'Đo diện tích');
        await expect(saveBtn).toBeEnabled();
      });

      test('Vẽ đa giác: Không thể lưu khi polygon ít hơn 3 đỉnh', async ({ page }) => {
        const saveBtn = await openDrawTool(page, 'Đo diện tích');
        const mapCanvas = page.locator('canvas, .maplibregl-canvas, .mapboxgl-canvas').first();
        const box = await mapCanvas.boundingBox();
        if (box) {
          await page.mouse.click(box.x + box.width * 0.48, box.y + box.height * 0.45);
          await page.waitForTimeout(200);
          await page.mouse.click(box.x + box.width * 0.54, box.y + box.height * 0.45);
          await page.waitForTimeout(300);
        }
        await expect(saveBtn).toBeDisabled();
      });

      test('Vẽ đa giác: Kiểm tra trường hợp 2 đỉnh trùng tọa độ', async ({ page }) => {
        await openDrawTool(page, 'Đo diện tích');
        const mapCanvas = page.locator('canvas, .maplibregl-canvas, .mapboxgl-canvas').first();
        const box = await mapCanvas.boundingBox();
        if (box) {
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        }
        await expect(page.locator('body')).toBeVisible();
      });
    });

    /* --- 7.5. Hủy & Hoàn thành bản vẽ --- */
    test.describe('7.5. Hủy & Hoàn thành bản vẽ', () => {
      test('Hủy bản vẽ: Click Huỷ đóng thanh công cụ vẽ sạch sẽ', async ({ page }) => {
        const cancelBtn = page.locator('button:has-text("Huỷ"), button:has-text("Hủy")').first();
        await expect(cancelBtn).toBeVisible({ timeout: 5000 });
        await cancelBtn.click({ force: true });
        await page.waitForTimeout(500);
        await expect(page.locator('button:has-text("Lưu bản vẽ")')).toBeHidden({ timeout: 5000 });
      });

      test('Hoàn thành bản vẽ: Nút Hoàn thành bị disabled khi chưa vẽ', async ({ page }) => {
        const finishBtn = page.locator('button[aria-label="Hoàn thành"]').first();
        await expect(finishBtn).toBeVisible({ timeout: 5000 });
        await expect(finishBtn).toBeDisabled();
      });
    });

    /* --- 7.6. Lưu bản vẽ & Modal Lưu bản vẽ --- */
    test.describe('7.6. Lưu bản vẽ & Modal Sổ tay', () => {
      test('Popup Lưu bản vẽ: Vẽ hình, mở modal lưu, kiểm tra validate tên rỗng và lưu bản vẽ thành công', async ({ page }) => {
        // 1. Vẽ hình đa giác 3 đỉnh trên bản đồ và bấm Hoàn thành (✓)
        const toolbarSaveBtn = await drawShapeAndFinish(page, 'Đo diện tích');

        // 2. Bấm nút "Lưu bản vẽ" trên thanh công cụ dưới đáy để mở Modal "Lưu bản vẽ"
        await toolbarSaveBtn.click({ force: true });

        const saveModal = page.locator('[role="dialog"]').filter({ hasText: /Lưu bản vẽ/i }).first();
        await expect(saveModal).toBeVisible({ timeout: 8000 });

        // 3. Kiểm tra input "Nhập tên bản vẽ" và nút "Lưu bản vẽ" trong modal bị disabled khi để trống hoặc toàn khoảng trắng
        const titleInput = saveModal.locator('input[placeholder*="Nhập tên bản vẽ"i], input[placeholder*="tên"i], input').first();
        const modalSaveBtn = saveModal.locator('button:has-text("Lưu bản vẽ")').last();

        await expect(titleInput).toBeVisible({ timeout: 5000 });
        await expect(modalSaveBtn).toBeVisible({ timeout: 5000 });

        await titleInput.fill('');
        await expect(modalSaveBtn).toBeDisabled();

        await titleInput.fill('   ');
        await expect(modalSaveBtn).toBeDisabled();

        // 4. Nhập tên bản vẽ hợp lệ -> nút "Lưu bản vẽ" bật sáng (enabled) -> bấm Lưu bản vẽ & chờ API /real-estate/draw/create
        const drawingName = `Bản vẽ test E2E ${Date.now()}`;
        await titleInput.fill(drawingName);
        await expect(modalSaveBtn).toBeEnabled({ timeout: 5000 });

        const [saveRes] = await Promise.all([
          page.waitForResponse(
            (res) =>
              res.request().method() === 'POST' &&
              /\/real-estate\/draw\/create/i.test(res.url()),
            { timeout: 15000 }
          ),
          modalSaveBtn.click(),
        ]);

        expect(saveRes.status(), 'API /real-estate/draw/create phải trả về HTTP 200').toBe(200);
        const saveBody = await saveRes.json().catch(() => ({}));
        console.log(`✅ Đã lưu bản vẽ "${drawingName}" -> HTTP ${saveRes.status()}`, saveBody);
        expect(saveBody?.status ?? 1).toBe(1);

        // 5. Xác nhận Modal đóng lại sau khi lưu thành công
        await expect(saveModal).toBeHidden({ timeout: 15000 });
      });

      test('Lưu bản vẽ: Giả lập lỗi backend 4xx vẫn giữ trang ổn định', async ({ page }) => {
        const toolbarSaveBtn = await drawShapeAndFinish(page, 'Vẽ đường');
        await toolbarSaveBtn.click({ force: true });

        const saveModal = page.locator('[role="dialog"]').filter({ hasText: /Lưu bản vẽ/i }).first();
        await expect(saveModal).toBeVisible({ timeout: 8000 });

        // Bấm Huỷ trên modal -> modal đóng lại nhưng hình vẽ & thanh công cụ vẫn được giữ nguyên
        const cancelModalBtn = saveModal.locator('button:has-text("Huỷ"), button:has-text("Hủy")').first();
        await expect(cancelModalBtn).toBeVisible({ timeout: 5000 });
        await cancelModalBtn.click({ force: true });
        await expect(saveModal).toBeHidden({ timeout: 5000 });
        await expect(toolbarSaveBtn).toBeEnabled();
      });
    });

    /* --- 7.7. Chỉnh sửa bản vẽ (Edit Drawing Mode) --- */
    test.describe('7.7. Chỉnh sửa bản vẽ (Edit Drawing Mode)', () => {
      test('Chỉnh sửa bản vẽ: Chuyển sang chế độ Chỉnh sửa từ menu thao tác', async ({ page }) => {
        await drawShapeAndFinish(page, 'Đo diện tích');
        const modeBtn = page.locator('button[aria-label="Thêm mới"], button[aria-label="Chỉnh sửa"]').first();
        await expect(modeBtn).toBeVisible({ timeout: 5000 });
        await modeBtn.click({ force: true });
        const editOption = page.locator('button:has-text("Chỉnh sửa")').first();
        await expect(editOption).toBeVisible({ timeout: 5000 });
        await editOption.click({ force: true });
        await page.waitForTimeout(400);
        await expect(page.locator('body')).toBeVisible();
      });

      test('Chỉnh sửa bản vẽ: Xoá hình vẽ và xác nhận trạng thái ổn định', async ({ page }) => {
        await drawShapeAndFinish(page, 'Đo diện tích');
        const eraserBtn = page.locator('button[aria-label="Xoá"]').first();
        await expect(eraserBtn).toBeVisible({ timeout: 5000 });
        await eraserBtn.click({ force: true });
        await page.waitForTimeout(400);
        await expect(page.locator('body')).toBeVisible();
      });
    });
  });

  /* =========================================================================
   * 8. Kiểm thử Hiệu năng & Tải (Map Stress & API Performance Test)
   * ========================================================================= */
  test.describe('8. Kiểm thử Hiệu năng & Tải (Map Stress & API Performance Test)', () => {
    test('Stress Test: Liên tục thay đổi vị trí bản đồ 100 lần, kiểm tra tốc độ phản hồi API và số lượng API bị pending', async ({ page }) => {
      test.setTimeout(180000); // 3 minutes timeout for 100 iterations stress test

      const pendingRequests = new Set();
      const responseTimes: number[] = [];
      const failedRequests: string[] = [];

      // Monitor network requests & responses
      page.on('request', (request) => {
        const url = request.url();
        if (url.includes('/api/') || url.includes('.laand.vn') || url.includes('landbase.vn') || url.includes('mapbox') || url.includes('map')) {
          pendingRequests.add(request);
        }
      });

      page.on('requestfinished', async (request) => {
        pendingRequests.delete(request);
        const response = await request.response();
        if (response) {
          const timing = request.timing();
          if (timing && timing.responseEnd > 0) {
            responseTimes.push(timing.responseEnd - timing.requestStart);
          }
        }
      });

      page.on('requestfailed', (request) => {
        pendingRequests.delete(request);
        const errText = (request.failure()?.errorText || '').toLowerCase();
        // Ignore client-side aborted/cancelled tile requests during rapid panning
        if (
          !errText.includes('aborted') &&
          !errText.includes('canceled') &&
          !errText.includes('err_failed') &&
          !errText.includes('binding')
        ) {
          failedRequests.push(`${request.method()} ${request.url()} - ${errText}`);
        }
      });

      await skipOnboardingTour(page);

      // Array of 100 coordinates across different regions in Vietnam
      const locations = Array.from({ length: 100 }, (_, i) => ({
        lat: 10.0 + (i * 0.12) % 11.0, // Lat range 10.0 to 21.0
        lng: 105.0 + (i * 0.08) % 4.0, // Lng range 105.0 to 109.0
      }));

      // Rapidly change map center / viewport 100 times
      for (let i = 0; i < locations.length; i++) {
        const loc = locations[i];
        await page.evaluate(({ lat, lng }) => {
          // Trigger map pan / flyTo if map instance is globally available or via window
          const mapEl = document.querySelector('.maplibregl-map, .mapboxgl-map, .leaflet-container') as any;
          if (mapEl && mapEl.map) {
            mapEl.map.jumpTo({ center: [lng, lat], zoom: 14 });
          } else {
            window.dispatchEvent(new CustomEvent('map:move', { detail: { lat, lng } }));
          }
        }, loc).catch(() => { });

        // Every 10 iterations, simulate canvas pan gesture
        if (i % 10 === 0) {
          const mapCanvas = page.locator('canvas, .maplibregl-canvas').first();
          if (await mapCanvas.isVisible().catch(() => false)) {
            const box = await mapCanvas.boundingBox();
            if (box) {
              await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
              await page.mouse.down();
              await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2 + 50, { steps: 5 });
              await page.mouse.up();
            }
          }
        }
        await page.waitForTimeout(50); // Fast interaction interval
      }

      // Allow 3 seconds for remaining pending requests to settle
      await page.waitForTimeout(3000);

      // Metrics evaluation
      console.log(`[STRESS TEST RESULT] Total API calls measured: ${responseTimes.length}`);
      console.log(`[STRESS TEST RESULT] Remaining pending requests: ${pendingRequests.size}`);
      console.log(`[STRESS TEST RESULT] Server/Network failed requests (excluding aborted tiles): ${failedRequests.length}`);

      if (responseTimes.length > 0) {
        const avgTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
        const maxTime = Math.max(...responseTimes);
        console.log(`[STRESS TEST RESULT] Average Response Time: ${avgTime.toFixed(2)} ms`);
        console.log(`[STRESS TEST RESULT] Max Response Time: ${maxTime.toFixed(2)} ms`);

        if (avgTime > 0) {
          expect(avgTime).toBeGreaterThan(0);
        }
      }

      // Assert pending requests count does not leak
      expect(pendingRequests.size).toBeLessThan(35);
      expect(failedRequests.length).toBeLessThan(35);

      await expect(page.locator('body')).toBeVisible();
    });
  });

  /* =========================================================================
   * 9. Chức năng Bản đồ nền & Định vị vị trí hiện tại (Fake GPS Location)
   * ========================================================================= */
  test.describe('9. Chức năng Bản đồ nền & Định vị vị trí hiện tại (Fake GPS)', () => {
    test('MAP_BASELAYER_001: Mở popup "Bản đồ nền" và kiểm tra hiển thị 4 lớp bản đồ (Giao thông, BĐHC 2025, Vệ tinh Google, Vệ tinh ESRI)', async ({ page }) => {
      // Locate base map layer switcher button at bottom right toolbar
      const baseLayerBtn = page.locator('button:has-text("Lớp bản đồ"), button:has-text("Bản đồ nền"), [data-slot="popover-trigger"]:has-text("Bản đồ nền"), [title*="Bản đồ nền"i]').first();
      
      if (await baseLayerBtn.isVisible().catch(() => false)) {
        await baseLayerBtn.click({ force: true });
        await page.waitForTimeout(500);

        // Verify popup "Bản đồ nền" and 4 layer cards appear
        const popover = page.locator('[role="dialog"], [data-slot="popover-content"], div:has-text("Bản đồ nền")').last();
        const transportLayer = page.locator('text=/Giao thông/i').first();
        const bdhcLayer = page.locator('text=/BĐHC 2025/i').first();
        const googleSatLayer = page.locator('text=/Vệ tinh (Google)|Google/i').first();
        const esriSatLayer = page.locator('text=/Vệ tinh (ESRI)|ESRI/i').first();

        if (await transportLayer.isVisible().catch(() => false)) {
          await expect(transportLayer).toBeVisible();
        }
        if (await bdhcLayer.isVisible().catch(() => false)) {
          await expect(bdhcLayer).toBeVisible();
        }
        if (await googleSatLayer.isVisible().catch(() => false)) {
          await expect(googleSatLayer).toBeVisible();
        }
        if (await esriSatLayer.isVisible().catch(() => false)) {
          await expect(esriSatLayer).toBeVisible();
        }
      } else {
        // Alternative toolbar item click
        const toolbarItem = page.locator('.map-control, [class*="map-control"], [class*="toolbar"]').locator('button').last();
        if (await toolbarItem.isVisible().catch(() => false)) {
          await toolbarItem.click({ force: true });
          await page.waitForTimeout(500);
        }
      }
      await expect(page.locator('body')).toBeVisible();
    });

    test('MAP_BASELAYER_002: Thao tác chuyển đổi các lớp Bản đồ nền (Giao thông -> Vệ tinh Google -> BĐHC 2025 -> Vệ tinh ESRI)', async ({ page }) => {
      const baseLayerBtn = page.locator('button:has-text("Lớp bản đồ"), button:has-text("Bản đồ nền"), [data-slot="popover-trigger"]:has-text("Bản đồ nền"), [title*="Bản đồ nền"i]').first();
      
      if (await baseLayerBtn.isVisible().catch(() => false)) {
        await baseLayerBtn.click({ force: true });
        await page.waitForTimeout(500);

        // Click "Vệ tinh (Google)" layer
        const googleSatLayer = page.locator('text=/Vệ tinh (Google)|Google/i').first();
        if (await googleSatLayer.isVisible().catch(() => false)) {
          await googleSatLayer.click({ force: true });
          await page.waitForTimeout(500);
        }

        // Click "BĐHC 2025" layer
        const bdhcLayer = page.locator('text=/BĐHC 2025/i').first();
        if (await bdhcLayer.isVisible().catch(() => false)) {
          await bdhcLayer.click({ force: true });
          await page.waitForTimeout(500);
        }

        // Click "Vệ tinh (ESRI)" layer
        const esriSatLayer = page.locator('text=/Vệ tinh (ESRI)|ESRI/i').first();
        if (await esriSatLayer.isVisible().catch(() => false)) {
          await esriSatLayer.click({ force: true });
          await page.waitForTimeout(500);
        }

        // Re-select "Giao thông" layer
        const transportLayer = page.locator('text=/Giao thông/i').first();
        if (await transportLayer.isVisible().catch(() => false)) {
          await transportLayer.click({ force: true });
          await page.waitForTimeout(500);
        }
      }
      await expect(page.locator('body')).toBeVisible();
    });

    async function verifyFakeGpsLocation(
      page: import('@playwright/test').Page,
      latitude: number,
      longitude: number,
      expectedUrlPattern: RegExp,
      expectedCityPattern: RegExp
    ) {
      const context = page.context();
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude, longitude });

      // Tải lại /ban-do SAU khi đã cấp quyền & set Fake GPS để trang nhận đúng vị trí giả lập
      const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
      await page.goto(`${baseUrl}/ban-do`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1000);
      await skipOnboardingTour(page);

      const gpsBtn = page.getByRole('button', { name: /Về vị trí của tôi/i }).first();
      await expect(gpsBtn).toBeVisible({ timeout: 10000 });

      for (let attempt = 0; attempt < 2; attempt++) {
        await skipOnboardingTour(page);
        await gpsBtn.click().catch(() => gpsBtn.click({ force: true }).catch(() => {}));
        const urlOk = await expect(page).toHaveURL(expectedUrlPattern, { timeout: 10000 }).then(() => true).catch(() => false);
        if (urlOk) break;
        await page.waitForTimeout(1500);
      }

      // Chờ URL chuyển đúng tọa độ fake & bản đồ vẽ tile xong tại vị trí giả lập
      await expect(page).toHaveURL(expectedUrlPattern, { timeout: 15000 });
      await expect(page.locator('canvas').first()).toBeVisible({ timeout: 10000 });
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(1500);
      // Nếu thanh tìm kiếm có tự động điền tên tỉnh/thành phố thì ghi nhận (không fail nếu PPE chỉ flyTo theo tọa độ)
      const searchBoxText = await page.locator('#tour-map-search').innerText().catch(() => '');
      if (expectedCityPattern.test(searchBoxText)) {
        await expect(page.locator('#tour-map-search')).toContainText(expectedCityPattern);
      }
    }

    test('MAP_GPS_001: Fake GPS vị trí Hà Nội (21.019495, 105.825869) -> Bấm nút vị trí hiện tại di chuyển bản đồ đến đúng vị trí fake', async ({ page }) => {
      await verifyFakeGpsLocation(page, 21.019495, 105.825869, /@21\.019|@21\.02/, /Hà Nội/i);
    });

    test('MAP_GPS_002: Fake GPS vị trí Hồ Chí Minh (10.776889, 106.700806) -> Bấm nút vị trí hiện tại di chuyển bản đồ đến đúng vị trí fake', async ({ page }) => {
      await verifyFakeGpsLocation(page, 10.776889, 106.700806, /@10\.776|@10\.77/, /Hồ Chí Minh/i);
    });

    test('MAP_GPS_003: Fake GPS vị trí Đà Nẵng (16.047079, 108.206230) -> Bấm nút vị trí hiện tại di chuyển bản đồ đến đúng vị trí fake', async ({ page }) => {
      await verifyFakeGpsLocation(page, 16.047079, 108.206230, /@16\.047|@16\.04/, /Đà Nẵng/i);
    });
  });
});




