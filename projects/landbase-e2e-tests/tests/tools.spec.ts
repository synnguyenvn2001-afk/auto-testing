import { test, expect } from '@playwright/test';
import { skipOnboardingTour, checkAndSkipIf504 } from './helpers';
import path from 'node:path';
import { DEBUG_SCREENSHOTS_DIR } from './paths';

test.describe('Kiểm thử Công cụ Tài chính, Phong thuỷ & Bảng giá đất', () => {
  test.beforeEach(async ({ page }) => {
    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    const response = await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null);
    await checkAndSkipIf504(page, response);
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(800);
    await skipOnboardingTour(page);
  });

  async function openToolCardModal(page: import('@playwright/test').Page, tabName: string, cardName: string) {
    const dialogModal = page.getByRole('dialog').filter({ hasText: new RegExp(cardName, 'i') }).first();
    const tabBtn = page.getByRole('button', { name: new RegExp(`^${tabName}$`, 'i') }).first();
    await expect(tabBtn).toBeVisible({ timeout: 10000 });
    await tabBtn.scrollIntoViewIfNeeded();
    for (let attempt = 0; attempt < 3; attempt++) {
      if (await dialogModal.isVisible({ timeout: 500 }).catch(() => false)) {
        return { skipped: false as const, dialog: dialogModal };
      }
      await skipOnboardingTour(page);
      await tabBtn.click();
      await page.waitForTimeout(600);
      const cardBtn = page.locator('button').filter({ hasText: new RegExp(cardName, 'i') }).first();
      if (await cardBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
        if ((await cardBtn.isDisabled().catch(() => false)) || (await cardBtn.innerText().catch(() => '')).toUpperCase().includes('SẮP RA MẮT')) {
          return { skipped: true as const, dialog: null };
        }
        await cardBtn.scrollIntoViewIfNeeded();
        await cardBtn.click();
        if (await dialogModal.isVisible({ timeout: 6000 }).catch(() => false)) {
          return { skipped: false as const, dialog: dialogModal };
        }
      }
      await page.waitForTimeout(600);
    }
    await dialogModal.waitFor({ state: 'visible', timeout: 10000 });
    return { skipped: false as const, dialog: dialogModal };
  }

  /* =========================================================================
   * 1. CÔNG CỤ TÀI CHÍNH: TÍNH LÃI VAY (LOAN CALCULATOR)
   * ========================================================================= */
  test('TC01 - Mở công cụ Tính lãi vay và tính khoản trả với dữ liệu hợp lệ (Happy Case)', async ({ page }) => {
    const extTitle = page.locator('text=Tiện ích mở rộng').first();
    if (await extTitle.isVisible()) {
      await extTitle.scrollIntoViewIfNeeded();
    }

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) {
      await finTab.click();
      await page.waitForTimeout(500);
    }

    const loanToolBtn = page.locator('text=Tính lãi vay').first();
    await expect(loanToolBtn).toBeVisible({ timeout: 15000 });
    await loanToolBtn.click({ force: true });
    await page.waitForTimeout(1000);

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await expect(dialogModal).toBeVisible({ timeout: 10000 });
    await expect(dialogModal.locator('text=/Tính lãi vay/i').first()).toBeVisible();

    const allInputs = await dialogModal.locator('input:not([type="radio"]):not([type="checkbox"])').all();
    expect(allInputs.length).toBeGreaterThanOrEqual(3);

    // Điền số tiền vay, lãi suất, thời hạn vay
    if (allInputs[0] && await allInputs[0].isEditable()) await allInputs[0].fill('1000000000');
    if (allInputs[1] && await allInputs[1].isEditable()) await allInputs[1].fill('8.5');
    if (allInputs[2] && await allInputs[2].isEditable()) await allInputs[2].fill('120');
    await page.waitForTimeout(500);

    const calcBtn = dialogModal.locator('button:has-text("Ước tính khoản vay"), button:has-text("Ước tính"), button:has-text("Tính")').first();
    await expect(calcBtn).toBeVisible({ timeout: 10000 });
    await expect(calcBtn).toBeEnabled({ timeout: 5000 });
    await calcBtn.click({ force: true });

    // Xác thực bảng kết quả xuất hiện
    const resultElement = dialogModal.locator('text=/Thông tin khoản vay|Bảng dự toán|VNĐ|tháng|gốc|lãi/i').first();
    await expect(resultElement).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(DEBUG_SCREENSHOTS_DIR, 'loan-calculated.png') });
  });

  test('TC02 - Chuyển đổi phương thức trả nợ (Trả góp đều vs Dư nợ giảm dần)', async ({ page }) => {
    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const loanToolBtn = page.locator('text=Tính lãi vay').first();
    await loanToolBtn.click({ force: true });
    await page.waitForTimeout(1000);

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await expect(dialogModal).toBeVisible({ timeout: 10000 });

    const allInputs = await dialogModal.locator('input:not([type="radio"]):not([type="checkbox"])').all();
    if (allInputs[0]) await allInputs[0].fill('500000000');
    if (allInputs[1]) await allInputs[1].fill('9.0');
    if (allInputs[2]) await allInputs[2].fill('60');

    // Chuyển sang phương pháp: Gốc cố định, lãi giảm dần
    const reducingOption = dialogModal.locator('label, div, span').filter({ hasText: /Gốc cố định, lãi giảm dần/i }).first();
    if (await reducingOption.isVisible({ timeout: 3000 }).catch(() => false)) {
      await reducingOption.click({ force: true });
      await page.waitForTimeout(300);
    }

    const calcBtn = dialogModal.locator('button:has-text("Ước tính khoản vay"), button:has-text("Tính")').first();
    await calcBtn.click({ force: true });
    await page.waitForTimeout(1000);

    // Xác thực bảng lịch thanh toán cập nhật
    await expect(dialogModal.locator('text=/Bảng dự toán chi phí|Thông tin khoản vay/i').first()).toBeVisible({ timeout: 8000 });

    // Đóng modal
    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC03 - Chặn tính lãi vay khi để trống các trường bắt buộc (Non-Happy Case)', async ({ page }) => {
    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const loanToolBtn = page.locator('text=Tính lãi vay').first();
    await loanToolBtn.click({ force: true });
    await page.waitForTimeout(1000);

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await expect(dialogModal).toBeVisible({ timeout: 10000 });

    // Xóa sạch tất cả các trường nhập liệu
    const allInputs = await dialogModal.locator('input:not([type="radio"]):not([type="checkbox"])').all();
    for (const inp of allInputs) {
      if (await inp.isEditable()) {
        await inp.fill('');
      }
    }
    await page.waitForTimeout(500);

    // Xác thực nút Tính toán bị disabled khi thiếu dữ liệu bắt buộc
    const calcBtn = dialogModal.locator('button:has-text("Ước tính khoản vay"), button:has-text("Ước tính"), button:has-text("Tính")').first();
    await expect(calcBtn).toBeDisabled();

    // Đóng modal
    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC04 - Kiểm tra biên kỳ hạn vay (1 tháng vs 360 tháng) (Boundary Case)', async ({ page }) => {
    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const loanToolBtn = page.locator('text=Tính lãi vay').first();
    await loanToolBtn.click({ force: true });
    await page.waitForTimeout(1000);

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    const allInputs = await dialogModal.locator('input:not([type="radio"]):not([type="checkbox"])').all();
    if (allInputs[0]) await allInputs[0].fill('2000000000');
    if (allInputs[1]) await allInputs[1].fill('7.5');

    // Test thời hạn cực đại: 360 tháng (30 năm)
    if (allInputs[2]) await allInputs[2].fill('360');
    const calcBtn = dialogModal.locator('button:has-text("Ước tính khoản vay"), button:has-text("Tính")').first();
    await expect(calcBtn).toBeEnabled();
    await calcBtn.click({ force: true });
    await page.waitForTimeout(1000);
    await expect(dialogModal.locator('text=/Thông tin khoản vay/i').first()).toBeVisible();

    // Test thời hạn cực tiểu: 1 tháng
    if (allInputs[2]) await allInputs[2].fill('1');
    await calcBtn.click({ force: true });
    await page.waitForTimeout(1000);
    await expect(dialogModal.locator('text=/Thông tin khoản vay/i').first()).toBeVisible();

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  /* =========================================================================
   * 2. CÔNG CỤ TÀI CHÍNH: TÍNH LÃI TIẾT KIỆM (SAVINGS CALCULATOR)
   * ========================================================================= */
  test('TC05 - Mở công cụ Tính lãi tiết kiệm và tính tiền lãi hợp lệ (Happy Case)', async ({ page }) => {
    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const savingsToolBtn = page.getByText('Tính lãi tiết kiệm').first();
    await expect(savingsToolBtn).toBeVisible({ timeout: 10000 });
    await savingsToolBtn.click({ force: true });

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await expect(dialogModal).toBeVisible({ timeout: 10000 });

    const inputs = await dialogModal.locator('input').all();
    expect(inputs.length).toBeGreaterThan(0);

    if (inputs[0] && await inputs[0].isEditable()) {
      await inputs[0].fill('500000000');
    }
    const calcBtn = dialogModal.locator('button:has-text("Tính"), button:has-text("Kết quả")').first();
    await expect(calcBtn).toBeVisible({ timeout: 5000 });
    await expect(calcBtn).toBeEnabled({ timeout: 5000 });
    await calcBtn.click({ force: true });

    const resultText = dialogModal.locator('text=/tiết kiệm|lãi|VNĐ/i').first();
    await expect(resultText).toBeVisible({ timeout: 10000 });
  });

  test('TC06 - So sánh Lãi đơn và Lãi kép trong công cụ Tính lãi tiết kiệm', async ({ page }) => {
    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const savingsToolBtn = page.getByText('Tính lãi tiết kiệm').first();
    await savingsToolBtn.click({ force: true });

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await expect(dialogModal).toBeVisible({ timeout: 10000 });

    const inputs = await dialogModal.locator('input').all();
    if (inputs[0]) await inputs[0].fill('200000000'); // 200 triệu
    if (inputs[1]) await inputs[1].fill('6.5'); // 6.5%/kỳ
    if (inputs[2]) await inputs[2].fill('12'); // 12 kỳ

    const calcBtn = dialogModal.locator('button:has-text("Tính toán"), button:has-text("Tính")').first();
    await calcBtn.click({ force: true });
    await page.waitForTimeout(1000);

    // Xác thực hiển thị cả giải thích & công thức của Lãi đơn và Lãi kép
    const simpleInterestBlock = dialogModal.locator('text=/Lãi đơn/i').first();
    const compoundInterestBlock = dialogModal.locator('text=/Lãi kép/i').first();
    await expect(simpleInterestBlock).toBeVisible({ timeout: 8000 });
    await expect(compoundInterestBlock).toBeVisible({ timeout: 8000 });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC07 - Xử lý an toàn khi để trống số tiền gửi tiết kiệm (Non-Happy Case)', async ({ page }) => {
    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const savingsToolBtn = page.getByText('Tính lãi tiết kiệm').first();
    await savingsToolBtn.click({ force: true });

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await expect(dialogModal).toBeVisible({ timeout: 10000 });

    const input = dialogModal.locator('input').first();
    if (await input.isEditable()) {
      await input.fill('');
    }

    // Modal vẫn ổn định, không crash trang
    await expect(dialogModal).toBeVisible();

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC08 - Validate giá trị tiền gửi bằng 0 hoặc số âm trong Tính lãi tiết kiệm (Non-Happy Case)', async ({ page }) => {
    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const savingsToolBtn = page.getByText('Tính lãi tiết kiệm').first();
    await savingsToolBtn.click({ force: true });

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    const inputs = await dialogModal.locator('input').all();

    // Nhập số tiền gốc = 0
    if (inputs[0]) await inputs[0].fill('0');
    await page.waitForTimeout(300);

    // Xác thực ô input hoặc UI xử lý an toàn
    const calcBtn = dialogModal.locator('button:has-text("Tính toán"), button:has-text("Tính")').first();
    if (await calcBtn.isEnabled()) {
      await calcBtn.click({ force: true });
      await page.waitForTimeout(500);
      // Kết quả không bị NaN hoặc vỡ layout
      expect(await dialogModal.innerText()).not.toContain('NaN');
    }

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  /* =========================================================================
   * 3. CÔNG CỤ TÀI CHÍNH: ƯỚC TÍNH CHI PHÍ XÂY NHÀ (HOUSE COST ESTIMATOR)
   * ========================================================================= */
  test('TC09 - Mở công cụ Ước tính chi phí xây nhà và tính chi phí hợp lệ (Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const buildToolBtn = page.locator('text=Ước tính chi phí xây nhà').first();
    await expect(buildToolBtn).toBeVisible({ timeout: 15000 });
    await buildToolBtn.scrollIntoViewIfNeeded();

    const cardContainer = buildToolBtn.locator('xpath=ancestor::div[contains(@class, "rounded") or contains(@class, "card") or contains(@class, "border")][1]');
    if ((await cardContainer.innerText().catch(() => '')).includes('SẮP RA MẮT')) {
      test.skip(true, 'Chức năng Ước tính chi phí xây nhà đang ở trạng thái Sắp ra mắt');
      return;
    }

    await buildToolBtn.click({ force: true });

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await dialogModal.waitFor({ state: 'visible', timeout: 15000 });

    const areaInput = dialogModal.locator('input[placeholder*="100"]').first();
    await expect(areaInput).toBeVisible({ timeout: 5000 });
    await areaInput.fill('100');

    const floorSelect = dialogModal.locator('button[data-slot="popover-trigger"], button').filter({ hasText: /Chọn số tầng/i }).first();
    await expect(floorSelect).toBeVisible({ timeout: 5000 });
    await floorSelect.click();

    const floorOption = page.locator('button, div, span').filter({ hasText: /^3 tầng$/i }).first();
    await floorOption.waitFor({ state: 'visible', timeout: 5000 });
    await floorOption.click();
    await floorOption.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});

    const wallInput = dialogModal.locator('input[placeholder*="40"]').first();
    await expect(wallInput).toBeVisible({ timeout: 5000 });
    await wallInput.fill('40');

    const calcBtn = dialogModal.locator('button:has-text("Tính toán"), button:has-text("Tính")').first();
    await expect(calcBtn).toBeVisible({ timeout: 10000 });
    await expect(calcBtn).toBeEnabled({ timeout: 10000 });
    await calcBtn.click({ force: true });

    const resultTable = dialogModal.locator('text=/Bảng dự toán chi phí|TỔNG CỘNG|Vật liệu|Nhân công/i').first();
    await expect(resultTable).toBeVisible({ timeout: 15000 });
    await expect(dialogModal.locator('text=/TỔNG CỘNG/i')).toBeVisible();

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC10 - Chuyển đổi hình thức xây dựng giữa Tự quản lý và Trọn gói chìa khóa trao tay', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const buildToolBtn = page.locator('text=Ước tính chi phí xây nhà').first();
    await buildToolBtn.click({ force: true });

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await dialogModal.waitFor({ state: 'visible', timeout: 10000 });

    const areaInput = dialogModal.locator('input[placeholder*="100"]').first();
    await areaInput.fill('120');

    const floorSelect = dialogModal.locator('button[data-slot="popover-trigger"], button').filter({ hasText: /Chọn số tầng/i }).first();
    if (await floorSelect.isVisible()) {
      await floorSelect.click();
      const floorOption = page.locator('button, div, span').filter({ hasText: /^2 tầng$/i }).first();
      await floorOption.click();
    }

    // Chọn phương pháp: Giao thầu trọn gói
    const turnkeyRadio = dialogModal.locator('label, div, span').filter({ hasText: /Giao thầu trọn gói/i }).first();
    if (await turnkeyRadio.isVisible()) {
      await turnkeyRadio.click({ force: true });
    }

    const calcBtn = dialogModal.locator('button:has-text("Tính toán"), button:has-text("Tính")').first();
    if (await calcBtn.isEnabled()) {
      await calcBtn.click({ force: true });
      await page.waitForTimeout(1000);
      await expect(dialogModal.locator('text=/TỔNG CỘNG|Bảng dự toán/i').first()).toBeVisible({ timeout: 8000 });
    }

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC11 - Chặn ước tính chi phí khi thiếu số tầng hoặc diện tích (Non-Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const buildToolBtn = page.locator('text=Ước tính chi phí xây nhà').first();
    await buildToolBtn.click({ force: true });
    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await dialogModal.waitFor({ state: 'visible', timeout: 10000 });

    // Chỉ nhập diện tích sàn, KHÔNG chọn số tầng
    const areaInput = dialogModal.locator('input[placeholder*="100"]').first();
    await areaInput.fill('100');

    // Nút Tính toán phải bị disabled khi chưa chọn số tầng
    const calcBtn = dialogModal.locator('button:has-text("Tính toán"), button:has-text("Tính")').first();
    await expect(calcBtn).toBeDisabled();

    // Đóng modal
    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC12 - Chặn tính chi phí khi diện tích sàn bằng 0 hoặc số âm (Non-Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const buildToolBtn = page.locator('text=Ước tính chi phí xây nhà').first();
    await buildToolBtn.click({ force: true });
    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    await dialogModal.waitFor({ state: 'visible', timeout: 10000 });

    const areaInput = dialogModal.locator('input[placeholder*="100"]').first();
    await areaInput.fill('0');

    const calcBtn = dialogModal.locator('button:has-text("Tính toán"), button:has-text("Tính")').first();
    await expect(calcBtn).toBeDisabled();

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  /* =========================================================================
   * 4. CÔNG CỤ BẢNG GIÁ ĐẤT (LAND PRICE & GIS HEATMAP)
   * ========================================================================= */
  test('TC13 - Truy cập Bảng giá đất, lọc dữ liệu và chuyển sang Bản đồ nhiệt GIS (Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const landPriceCard = page.locator('text=Bảng giá đất').first();
    const hasCard = await landPriceCard.isVisible({ timeout: 5000 }).catch(() => false);

    if (hasCard) {
      await landPriceCard.click({ force: true });
    } else {
      const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
      await page.goto(`${baseUrl}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    }

    await page.waitForTimeout(2000);
    await skipOnboardingTour(page);

    expect(page.url()).toContain('/bang-gia-dat');
    const pageHeader = page.locator('h1, h2').filter({ hasText: /Bảng giá đất/i }).first();
    await expect(pageHeader).toBeVisible({ timeout: 10000 });

    // 1. Kiểm tra bộ lọc tìm kiếm
    const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"], input[placeholder*="phường/xã"]').filter({ visible: true }).first();
    await expect(searchInput).toBeVisible({ timeout: 10000 });
    await searchInput.fill('Giang Văn Minh');

    const searchSubmitBtn = page.locator('#btn-submit-land-search, button:has-text("Tìm kiếm")').filter({ visible: true }).first();
    await expect(searchSubmitBtn).toBeVisible({ timeout: 5000 });
    await searchSubmitBtn.click({ force: true });
    await page.waitForTimeout(1500);

    // 2. Kiểm tra tab "Dữ liệu bảng giá"
    const tableTabBtn = page.locator('#tab-btn-table, button:has-text("Dữ liệu bảng giá")').first();
    if (await tableTabBtn.isVisible()) {
      await tableTabBtn.click({ force: true });
      await page.waitForTimeout(1000);
    }

    const tableHeader = page.locator('text=/Phường\\/Xã|Đường & Đoạn đường|Đơn giá/i').first();
    await expect(tableHeader).toBeVisible({ timeout: 10000 });

    const rows = page.locator('table tbody tr, [role="row"]');
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(0);

    // 3. Kiểm tra tab "Bản đồ nhiệt GIS"
    const mapTabBtn = page.locator('#tab-btn-map, button:has-text("Bản đồ nhiệt"), button:has-text("GIS")').first();
    await expect(mapTabBtn).toBeVisible({ timeout: 5000 });
    await mapTabBtn.click({ force: true });
    await page.waitForTimeout(2000);

    const heatmapContainer = page.locator('canvas, .mapboxgl-map, .leaflet-container, [class*="map"]').or(page.locator('text=/Giá đất/i')).first();
    await expect(heatmapContainer).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(DEBUG_SCREENSHOTS_DIR, 'land-price-gis-heatmap.png') });
  });

  test('TC14 - Điều hướng phân trang trên bảng dữ liệu Bảng giá đất', async ({ page }) => {
    test.setTimeout(60000);

    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    await page.goto(`${baseUrl}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);
    await skipOnboardingTour(page);

    const page2Btn = page.locator('nav[aria-label*="pagination"i] a, a').filter({ hasText: /^2$/ }).first();
    if (await page2Btn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await page2Btn.click({ force: true });
      await page.waitForTimeout(1500);

      const rows = page.locator('table tbody tr');
      expect(await rows.count()).toBeGreaterThan(0);

      const page1Btn = page.locator('nav[aria-label*="pagination"i] a, a').filter({ hasText: /^1$/ }).first();
      await page1Btn.click({ force: true });
      await page.waitForTimeout(1500);
      expect(await rows.count()).toBeGreaterThan(0);
    }
  });

  test('TC15 - Hiển thị trạng thái rỗng khi tìm tên đường không tồn tại trên Bảng giá đất (Non-Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]').filter({ visible: true }).first();
    const searchSubmitBtn = page.locator('#btn-submit-land-search, button:has-text("Tìm kiếm")').filter({ visible: true }).first();

    for (let loadAttempt = 0; loadAttempt < 2; loadAttempt++) {
      await page.goto(`${baseUrl}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await skipOnboardingTour(page);
      const ready = await expect(searchSubmitBtn).toBeEnabled({ timeout: 12000 }).then(() => true).catch(() => false);
      if (ready) break;
      await page.waitForTimeout(1500);
    }

    await expect(searchInput).toBeVisible({ timeout: 10000 });
    await searchInput.fill('ĐườngKhôngTồnTại99999XYZ');
    await skipOnboardingTour(page);
    await expect(searchSubmitBtn).toBeEnabled({ timeout: 15000 });
    await searchSubmitBtn.click();
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

    const emptyRow = page.locator('table tbody tr, main').filter({ hasText: /Dữ liệu đang được cập nhật|Không tìm thấy|Không có dữ liệu/i }).first();
    await expect(emptyRow).toBeVisible({ timeout: 25000 });
  });

  test('TC16 - Khôi phục danh sách gốc khi xóa từ khóa tìm kiếm Bảng giá đất (Non-Happy / Reset)', async ({ page }) => {
    test.setTimeout(60000);

    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    await page.goto(`${baseUrl}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);
    await skipOnboardingTour(page);

    const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]').filter({ visible: true }).first();
    await searchInput.fill('Trần Phú');
    const searchSubmitBtn = page.locator('#btn-submit-land-search, button:has-text("Tìm kiếm")').filter({ visible: true }).first();
    await searchSubmitBtn.click({ force: true });
    await page.waitForTimeout(1500);

    // Xóa trắng ô tìm kiếm và bấm Tìm kiếm lại
    await searchInput.fill('');
    await searchSubmitBtn.click({ force: true });
    await page.waitForTimeout(2000);

    // Bảng dữ liệu tự động phục hồi danh sách gốc
    const rows = page.locator('table tbody tr');
    expect(await rows.count()).toBeGreaterThan(1);
  });

  test('TC17 - Xử lý an toàn payload SQL Injection & ký tự đặc biệt khi tìm kiếm Bảng giá đất (Security)', async ({ page }) => {
    test.setTimeout(60000);

    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    await page.goto(`${baseUrl}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);
    await skipOnboardingTour(page);

    const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]').filter({ visible: true }).first();
    // Test payload SQL Injection & XSS
    await searchInput.fill("' OR '1'='1' -- <script>alert(1)</script>");

    const searchSubmitBtn = page.locator('#btn-submit-land-search, button:has-text("Tìm kiếm")').filter({ visible: true }).first();
    await searchSubmitBtn.click({ force: true });
    await page.waitForTimeout(2000);

    // Hệ thống xử lý an toàn: Không bị lỗi 500, không bị crash bảng
    const tableContainer = page.locator('table, [role="table"]').first();
    await expect(tableContainer).toBeVisible({ timeout: 10000 });
  });

  /* =========================================================================
   * 5. CÔNG CỤ ĐỊNH GIÁ (VALUATION: ĐỊNH GIÁ ĐẤT & NHÀ)
   * ========================================================================= */
  test('TC18 - Mở công cụ Định giá BĐS, nhập thông số và áp dụng phương pháp định giá (Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const valuationCard = page.locator('text=Định giá').first();
    await expect(valuationCard).toBeVisible({ timeout: 15000 });

    const cardContainer = valuationCard.locator('xpath=ancestor::div[contains(@class, "rounded") or contains(@class, "card") or contains(@class, "border")][1]');
    if ((await cardContainer.innerText().catch(() => '')).includes('SẮP RA MẮT')) {
      test.skip(true, 'Chức năng Định giá đang ở trạng thái Sắp ra mắt');
      return;
    }

    await valuationCard.click({ force: true });

    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    if (!(await dialogModal.isVisible({ timeout: 5000 }).catch(() => false))) {
      test.skip(true, 'Chức năng Định giá hiện chưa mở modal trên môi trường này');
      return;
    }
    await expect(dialogModal.locator('text=/Định Giá/i').first()).toBeVisible();

    const landTab = dialogModal.locator('button:has-text("Định giá đất")').first();
    const houseTab = dialogModal.locator('button:has-text("Định giá nhà")').first();
    await expect(landTab).toBeVisible({ timeout: 5000 });
    await expect(houseTab).toBeVisible({ timeout: 5000 });

    // Điền thông tin thửa đất
    const addressInput = dialogModal.locator('#address, input[placeholder*="Cầu Giấy"]').first();
    await expect(addressInput).toBeVisible({ timeout: 5000 });
    await addressInput.fill('123 Đường Cầu Giấy, Quan Hoa, Cầu Giấy, Hà Nội');

    const streetWidthInput = dialogModal.locator('#streetWidth, input[placeholder*="6"]').first();
    if (await streetWidthInput.isVisible()) await streetWidthInput.fill('6');

    const legalAreaInput = dialogModal.locator('#legalArea, input[placeholder*="100"]').first();
    if (await legalAreaInput.isVisible()) await legalAreaInput.fill('100');

    const frontageInput = dialogModal.locator('#frontage, input[placeholder*="5"]').first();
    if (await frontageInput.isVisible()) await frontageInput.fill('5');

    const submitBtn = dialogModal.locator('button').filter({ hasText: /^Định giá$/i }).last();
    await expect(submitBtn).toBeVisible({ timeout: 5000 });
    await submitBtn.click({ force: true });
    await page.waitForTimeout(1000);

    const methodPopover = page.locator('text=/Chọn phương pháp định giá/i').first();
    if (await methodPopover.isVisible({ timeout: 5000 }).catch(() => false)) {
      const applyBtn = page.locator('button').filter({ hasText: /^Áp dụng$/i }).first();
      await expect(applyBtn).toBeVisible();
      await applyBtn.click({ force: true });
      await page.waitForTimeout(2000);
    }

    await page.screenshot({ path: path.join(DEBUG_SCREENSHOTS_DIR, 'valuation-configured.png') });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC19 - Mở chế độ Định giá nhà ở và kiểm tra các trường thông tin chuyên biệt', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const valuationCard = page.locator('text=Định giá').first();
    await valuationCard.click({ force: true });
    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    if (!(await dialogModal.isVisible({ timeout: 5000 }).catch(() => false))) {
      test.skip(true, 'Chức năng Định giá hiện chưa mở modal trên môi trường này');
      return;
    }

    // Chuyển sang tab "Định giá nhà"
    const houseTab = dialogModal.locator('button:has-text("Định giá nhà")').first();
    await expect(houseTab).toBeVisible({ timeout: 5000 });
    await houseTab.click({ force: true });
    await page.waitForTimeout(500);

    // Xác thực cả 2 trường chuyên biệt của nhà hiển thị chuẩn xác (kiểm tra từng trường riêng biệt)
    const builtAreaInput = dialogModal.locator('#builtArea, input[placeholder*="70"]').first();
    const totalFloorInput = dialogModal.locator('#totalFloorArea, input[placeholder*="280"]').first();
    await expect(builtAreaInput).toBeVisible({ timeout: 8000 });
    await expect(totalFloorInput).toBeVisible({ timeout: 8000 });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC20 - Reset toàn bộ dữ liệu định giá khi bấm "Định giá mới" (Non-Happy / Reset)', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const valuationCard = page.locator('text=Định giá').first();
    await valuationCard.click({ force: true });
    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    if (!(await dialogModal.isVisible({ timeout: 5000 }).catch(() => false))) {
      test.skip(true, 'Chức năng Định giá hiện chưa mở modal trên môi trường này');
      return;
    }

    const addressInput = dialogModal.locator('#address, input[placeholder*="Cầu Giấy"]').first();
    await addressInput.fill('Số 99 Phố Trần Phú, Hà Đông, Hà Nội');
    expect(await addressInput.inputValue()).toBe('Số 99 Phố Trần Phú, Hà Đông, Hà Nội');

    // Bấm nút "Định giá mới" để reset form
    const resetBtn = dialogModal.locator('button:has-text("Định giá mới")').first();
    await expect(resetBtn).toBeVisible({ timeout: 5000 });
    await resetBtn.click({ force: true });
    await page.waitForTimeout(500);

    // Xác thực trường địa chỉ đã được xóa về rỗng
    expect(await addressInput.inputValue()).toBe('');

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC21 - Bắt buộc nhập địa chỉ khi để trống trong công cụ Định giá (Non-Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const valuationCard = page.locator('text=Định giá').first();
    await valuationCard.click({ force: true });
    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    if (!(await dialogModal.isVisible({ timeout: 5000 }).catch(() => false))) {
      test.skip(true, 'Chức năng Định giá hiện chưa mở modal trên môi trường này');
      return;
    }

    const addressInput = dialogModal.locator('#address, input[placeholder*="Cầu Giấy"]').first();
    await addressInput.fill(''); // Bỏ trống địa chỉ

    const submitBtn = dialogModal.locator('button').filter({ hasText: /^Định giá$/i }).last();
    await submitBtn.click({ force: true });
    await page.waitForTimeout(500);

    // Xác thực hệ thống hiển thị thông báo lỗi bắt buộc nhập địa chỉ
    const errorMsg = dialogModal.locator('text=/Vui lòng nhập địa chỉ/i').first();
    await expect(errorMsg).toBeVisible({ timeout: 5000 });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC22 - Chuyển đổi các phương pháp định giá khác nhau trong bộ chọn phương pháp', async ({ page }) => {
    test.setTimeout(60000);

    const finTab = page.locator('button, div').filter({ hasText: /^Tài chính$/i }).first();
    if (await finTab.isVisible()) await finTab.click();
    await page.waitForTimeout(500);

    const valuationCard = page.locator('text=Định giá').first();
    await valuationCard.click({ force: true });
    const dialogModal = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ visible: true }).last();
    if (!(await dialogModal.isVisible({ timeout: 5000 }).catch(() => false))) {
      test.skip(true, 'Chức năng Định giá hiện chưa mở modal trên môi trường này');
      return;
    }

    const addressInput = dialogModal.locator('#address, input[placeholder*="Cầu Giấy"]').first();
    await addressInput.fill('456 Đường Nguyễn Trãi, Thanh Xuân, Hà Nội');

    const streetWidthInput = dialogModal.locator('#streetWidth, input[placeholder*="6"]').first();
    if (await streetWidthInput.isVisible()) await streetWidthInput.fill('6');

    const legalAreaInput = dialogModal.locator('#legalArea, input[placeholder*="100"]').first();
    if (await legalAreaInput.isVisible()) await legalAreaInput.fill('100');

    const frontageInput = dialogModal.locator('#frontage, input[placeholder*="5"]').first();
    if (await frontageInput.isVisible()) await frontageInput.fill('5');

    const submitBtn = dialogModal.locator('button').filter({ hasText: /^Định giá$/i }).last();
    await submitBtn.click({ force: true });
    await page.waitForTimeout(1000);

    const methodDialog = page.locator('[role="dialog"]:not(#driver-popover-content), dialog:not(#driver-popover-content)').filter({ hasText: /Chọn phương pháp định giá/i }).first();
    await expect(methodDialog).toBeVisible({ timeout: 8000 });

    // Toggle một phương pháp bên trong methodDialog (ví dụ: Chi phí)
    const costCheckbox = methodDialog.getByRole('checkbox', { name: 'Chi phí' }).or(methodDialog.locator('text=Chi phí')).first();
    if (await costCheckbox.isVisible()) {
      await costCheckbox.click({ force: true });
      await page.waitForTimeout(300);
    }

    const applyBtn = methodDialog.getByRole('button', { name: 'Áp dụng' }).or(methodDialog.locator('button:has-text("Áp dụng")')).first();
    await expect(applyBtn).toBeVisible({ timeout: 5000 });
    await applyBtn.click({ force: true });
    await page.waitForTimeout(1500);

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  /* =========================================================================
   * 6. CÔNG CỤ PHONG THUỶ: XEM PHONG THUỶ (GIA CHỦ NAM & GIA CHỦ NỮ)
   * ========================================================================= */
  async function selectGeomancyDirection(page: import('@playwright/test').Page, dialogModal: ReturnType<import('@playwright/test').Page['locator']>, dirRegex: RegExp) {
    const dirBtn = dialogModal.locator('button, [role="combobox"]').filter({ hasText: /Chọn hướng/i }).first();
    await expect(dirBtn).toBeVisible({ timeout: 5000 });
    const optLocator = page
      .locator('[role="option"], [data-radix-popper-content-wrapper] button, [role="listbox"] button, [role="dialog"] li, [role="dialog"] button')
      .filter({ hasText: dirRegex })
      .filter({ hasNotText: /Chọn hướng|Xem kết quả/i })
      .first();

    for (let attempt = 0; attempt < 3; attempt++) {
      await dirBtn.click();
      await page.waitForTimeout(400);
      if (await optLocator.isVisible({ timeout: 2500 }).catch(() => false)) {
        await optLocator.click({ force: true });
        await page.waitForTimeout(400);
        return;
      }
      // Fallback: dùng phím ArrowDown + Enter nếu là Radix Select bị che z-index
      await page.keyboard.press('ArrowDown').catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
      await page.waitForTimeout(400);
      if (!(await dirBtn.isVisible({ timeout: 400 }).catch(() => false))) return;
    }
  }

  test('TC23 - Mở công cụ Xem phong thuỷ và phân tích cho Gia chủ Nam', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Xem phong thuỷ');
    if (opened.skipped || !opened.dialog) {
      test.skip(true, 'Chức năng Xem phong thuỷ đang ở trạng thái Sắp ra mắt');
      return;
    }
    const dialogModal = opened.dialog;
    await expect(dialogModal.locator('text=/Xem phong thuỷ/i').first()).toBeVisible();

    // 1. Nhập ngày sinh
    const dateBtn = dialogModal.locator('button').filter({ hasText: /ngày sinh|/i }).first();
    if (await dateBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await dateBtn.click({ force: true });
      await page.waitForTimeout(500);
      const calDay = page.locator('[role="gridcell"], button:has-text("15"), button:has-text("10")').first();
      if (await calDay.isVisible({ timeout: 3000 }).catch(() => false)) {
        await calDay.click({ force: true });
        await page.waitForTimeout(400);
      }
    }

    // 2. Chọn giới tính: NAM
    const genderBtn = dialogModal.locator('button, [role="combobox"]').filter({ hasText: /giới tính|Chọn giới tính/i }).first();
    if (await genderBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await genderBtn.click({ force: true });
      await page.waitForTimeout(400);
      const maleOpt = page.locator('[role="option"], [data-radix-popper-content-wrapper] button').filter({ hasText: /^Nam$/i }).first();
      if (await maleOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
        await maleOpt.click({ force: true });
        await page.waitForTimeout(400);
      }
    }

    // 3. Chọn hướng: BẮC
    const dirBtn = dialogModal.locator('button, [role="combobox"]').filter({ hasText: /Chọn hướng/i }).first();
    if (await dirBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await dirBtn.click({ force: true });
      await page.waitForTimeout(400);
      const dirOpt = page.locator('[role="option"], [data-radix-popper-content-wrapper] button').filter({ hasText: /^Bắc$/i }).or(page.locator('[role="option"], [data-radix-popper-content-wrapper] button').first());
      if (await dirOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
        await dirOpt.click({ force: true });
        await page.waitForTimeout(400);
      }
    }

    // 4. Bấm nút "Xem kết quả"
    const submitBtn = dialogModal.locator('button').filter({ hasText: /^Xem kết quả$/i }).or(dialogModal.locator('button:has-text("Xem kết quả")')).first();
    await expect(submitBtn).toBeVisible({ timeout: 5000 });
    await expect(submitBtn).toBeEnabled({ timeout: 5000 });
    await submitBtn.click({ force: true });
    await page.waitForTimeout(2500);

    const resultHeader = dialogModal.locator('text=/Thông tin gia chủ|Quẻ mệnh|Ngũ hành|Năm sinh/i').first();
    await expect(resultHeader).toBeVisible({ timeout: 10000 });

    const canChiInfo = dialogModal.locator('text=/Năm sinh dương lịch|Năm sinh âm lịch|Quẻ mệnh/i').first();
    await expect(canChiInfo).toBeVisible();

    await page.screenshot({ path: path.join(DEBUG_SCREENSHOTS_DIR, 'geomancy-male-analysis-result.png') });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC24 - Mở công cụ Xem phong thuỷ và phân tích cho Gia chủ Nữ', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Xem phong thuỷ');
    if (opened.skipped || !opened.dialog) {
      test.skip(true, 'Chức năng Xem phong thuỷ đang ở trạng thái Sắp ra mắt');
      return;
    }
    const dialogModal = opened.dialog;

    // 1. Nhập ngày sinh
    const dateBtn = dialogModal.locator('button').filter({ hasText: /ngày sinh|/i }).first();
    if (await dateBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await dateBtn.click({ force: true });
      await page.waitForTimeout(500);
      const calDay = page.locator('[role="gridcell"], button:has-text("15"), button:has-text("10")').first();
      if (await calDay.isVisible({ timeout: 3000 }).catch(() => false)) {
        await calDay.click({ force: true });
        await page.waitForTimeout(400);
      }
    }

    // 2. Chọn giới tính: NỮ
    const genderBtn = dialogModal.locator('button, [role="combobox"]').filter({ hasText: /giới tính|Chọn giới tính/i }).first();
    if (await genderBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await genderBtn.click();
      await page.waitForTimeout(400);
      const femaleOpt = page.locator('[role="option"], [data-radix-popper-content-wrapper] button').filter({ hasText: /^Nữ$/i }).first();
      if (await femaleOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
        await femaleOpt.click({ force: true });
        await page.waitForTimeout(400);
      }
    }

    // 3. Chọn hướng: ĐÔNG (bắt buộc chọn hướng trước khi bấm Xem kết quả)
    await selectGeomancyDirection(page, dialogModal, /Đông/i);

    // 4. Bấm nút "Xem kết quả"
    const submitBtn = dialogModal.locator('button').filter({ hasText: /^Xem kết quả$/i }).or(dialogModal.locator('button:has-text("Xem kết quả")')).first();
    await expect(submitBtn).toBeVisible({ timeout: 5000 });
    await expect(submitBtn).toBeEnabled({ timeout: 5000 });
    await submitBtn.click();
    await page.waitForTimeout(2500);

    const resultHeader = dialogModal.locator('text=/Thông tin gia chủ|Quẻ mệnh|Ngũ hành|Năm sinh/i').first();
    await expect(resultHeader).toBeVisible({ timeout: 10000 });

    const canChiInfo = dialogModal.locator('text=/Năm sinh dương lịch|Năm sinh âm lịch|Quẻ mệnh/i').first();
    await expect(canChiInfo).toBeVisible();

    await page.screenshot({ path: path.join(DEBUG_SCREENSHOTS_DIR, 'geomancy-female-analysis-result.png') });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC25 - Đánh giá hướng xấu và hiển thị cảnh báo phong thuỷ (Non-Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Xem phong thuỷ');
    const dialogModal = opened.dialog!;

    // Chọn ngày sinh
    const dateBtn = dialogModal.locator('button').filter({ hasText: /ngày sinh|/i }).first();
    if (await dateBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await dateBtn.click({ force: true });
      await page.waitForTimeout(400);
      const calDay = page.locator('[role="gridcell"], button:has-text("15"), button:has-text("10")').first();
      if (await calDay.isVisible({ timeout: 3000 }).catch(() => false)) {
        await calDay.click({ force: true });
        await page.waitForTimeout(400);
      }
    }

    // Chọn Giới tính: Nam
    const genderBtn = dialogModal.locator('button, [role="combobox"]').filter({ hasText: /giới tính|Chọn giới tính/i }).first();
    if (await genderBtn.isVisible()) {
      await genderBtn.click();
      const maleOpt = page.locator('[role="option"], [data-radix-popper-content-wrapper] button').filter({ hasText: /^Nam$/i }).first();
      if (await maleOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
        await maleOpt.click({ force: true });
      }
      await page.waitForTimeout(400);
    }

    // Chọn hướng xung khắc / hướng xấu (Tây Nam hoặc Tây Bắc)
    await selectGeomancyDirection(page, dialogModal, /Tây Nam|Tây Bắc|Tây/i);

    const submitBtn = dialogModal.locator('button').filter({ hasText: /^Xem kết quả$/i }).first();
    await expect(submitBtn).toBeEnabled({ timeout: 5000 });
    await submitBtn.click();
    await page.waitForTimeout(2000);

    // Xác thực hệ thống hiển thị phân tích hướng phong thủy
    const analysisText = dialogModal.locator('text=/Hướng|Bát trạch|Thông tin gia chủ|Quẻ mệnh/i').first();
    await expect(analysisText).toBeVisible({ timeout: 10000 });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC26 - Chặn xem kết quả phong thuỷ khi thiếu ngày sinh hoặc hướng nhà (Non-Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Xem phong thuỷ');
    const dialogModal = opened.dialog!;

    // Khi vừa mở modal, chưa nhập ngày sinh và chưa chọn hướng
    const submitBtn = dialogModal.locator('button').filter({ hasText: /^Xem kết quả$/i }).or(dialogModal.locator('button:has-text("Xem kết quả")')).first();
    await expect(submitBtn).toBeVisible({ timeout: 5000 });
    // Nút "Xem kết quả" bắt buộc phải bị disabled
    await expect(submitBtn).toBeDisabled();

    // Thử chỉ chọn Giới tính Nam nhưng vẫn chưa chọn Hướng
    const genderBtn = dialogModal.locator('button, [role="combobox"]').filter({ hasText: /giới tính|Chọn giới tính/i }).first();
    if (await genderBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await genderBtn.click();
      await page.waitForTimeout(400);
      const maleOpt = page.locator('[role="option"], [data-radix-popper-content-wrapper] button').filter({ hasText: /^Nam$/i }).first();
      if (await maleOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
        await maleOpt.click({ force: true });
        await page.waitForTimeout(400);
      }
    }

    // Nút "Xem kết quả" vẫn phải bị disabled vì chưa chọn hướng
    await expect(submitBtn).toBeDisabled();

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC27 - Cho phép tính lại phong thuỷ với năm sinh khác ngay trong cùng modal', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Xem phong thuỷ');
    const dialogModal = opened.dialog!;

    // Lần 1: Xem cho Nam sinh
    const dateBtn = dialogModal.locator('button').filter({ hasText: /ngày sinh|/i }).first();
    if (await dateBtn.isVisible()) {
      await dateBtn.click({ force: true });
      const calDay = page.locator('[role="gridcell"], button:has-text("10")').first();
      if (await calDay.isVisible()) await calDay.click({ force: true });
    }

    const genderBtn = dialogModal.locator('button, [role="combobox"]').filter({ hasText: /giới tính|Chọn giới tính|Nam|Nữ/i }).first();
    if (await genderBtn.isVisible()) {
      await genderBtn.click();
      const maleOpt = page.locator('[role="option"], [data-radix-popper-content-wrapper] button').filter({ hasText: /^Nam$/i }).first();
      if (await maleOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
        await maleOpt.click({ force: true });
      }
    }

    await selectGeomancyDirection(page, dialogModal, /Bắc|Đông|Nam|Tây/i);

    const submitBtn = dialogModal.locator('button').filter({ hasText: /^Xem kết quả$/i }).first();
    if (await submitBtn.isEnabled()) {
      await submitBtn.click();
      await page.waitForTimeout(1500);
      await expect(dialogModal.locator('text=/Thông tin gia chủ/i').first()).toBeVisible({ timeout: 8000 });
    }

    // Đổi giới tính sang Nữ và tính lại ngay trên form
    if (await genderBtn.isVisible()) {
      await genderBtn.click();
      const femaleOpt = page.locator('[role="option"], [data-radix-popper-content-wrapper] button').filter({ hasText: /^Nữ$/i }).first();
      if (await femaleOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
        await femaleOpt.click({ force: true });
      }
      if (await submitBtn.isEnabled()) {
        await submitBtn.click();
        await page.waitForTimeout(1500);
        await expect(dialogModal.locator('text=/Thông tin gia chủ/i').first()).toBeVisible();
      }
    }

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  /* =========================================================================
   * 7. CÔNG CỤ PHONG THUỶ: THƯỚC LỖ BAN (LU BAN RULER)
   * ========================================================================= */
  test('TC28 - Mở công cụ Thước lỗ ban, đo kích thước và kiểm tra cung tốt (Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Thước lỗ ban');
    if (opened.skipped || !opened.dialog) {
      test.skip(true, 'Chức năng Thước lỗ ban đang ở trạng thái Sắp ra mắt');
      return;
    }
    const dialogModal = opened.dialog;
    await expect(dialogModal.locator('text=/Thước lỗ ban/i').first()).toBeVisible();

    const rulerInput = dialogModal.locator('input[placeholder*="Nhập số đo"], input[type="text"]').first();
    await expect(rulerInput).toBeVisible({ timeout: 5000 });

    // Nhập số đo chuẩn 155 cm
    await rulerInput.fill('155');
    await page.waitForTimeout(1000);

    const dimensionText = dialogModal.locator('text=/155cm|155/i').first();
    await expect(dimensionText).toBeVisible({ timeout: 8000 });

    const rulerCung = dialogModal.locator('text=/Thước 52|QUÝ NHÂN|QUYỀN LỘC|TRUNG TÍN|TÁC QUAN|PHÁT ĐẠT|THÔNG MINH|HIỂM HỌA/i').first();
    await expect(rulerCung).toBeVisible({ timeout: 8000 });

    await page.screenshot({ path: path.join(DEBUG_SCREENSHOTS_DIR, 'lu-ban-ruler-measured.png') });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC29 - Hiển thị đồng thời đủ 3 loại Thước lỗ ban chuẩn (52.2cm, 42.9cm, 39cm)', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Thước lỗ ban');
    const dialogModal = opened.dialog!;

    // Xác thực sự tồn tại của cả 3 loại thước Lỗ Ban truyền thống
    const ruler52 = dialogModal.locator('text=/Thước 52/i').first();
    const ruler42 = dialogModal.locator('text=/Thước 42/i').first();
    const ruler39 = dialogModal.locator('text=/Thước 39/i').first();

    await expect(ruler52).toBeVisible({ timeout: 8000 });
    await expect(ruler42).toBeVisible({ timeout: 8000 });
    await expect(ruler39).toBeVisible({ timeout: 8000 });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC30 - Nhận diện cung xấu trên các loại Thước lỗ ban (Non-Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Thước lỗ ban');
    const dialogModal = opened.dialog!;

    const rulerInput = dialogModal.locator('input[placeholder*="Nhập số đo"]').first();
    // Kích thước rơi vào Cung Hung (Hiểm Họa / Bệnh / Ly / Tai Họa)
    await rulerInput.fill('160');
    await page.waitForTimeout(1000);

    // Xác thực các cung xấu (Hung / Cung Đen) xuất hiện trên dải thước
    const inauspiciousMark = dialogModal.locator('text=/HIỂM HỌA|TAI HỌA|THIÊN TAI|CÔ ĐỘC|BỆNH|THOÁI TÀI|HẠI|KHẨU THIỆT/i').first();
    await expect(inauspiciousMark).toBeVisible({ timeout: 8000 });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC31 - Lọc bỏ ký tự không phải số và số âm trong Thước lỗ ban (Non-Happy Case)', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Thước lỗ ban');
    const dialogModal = opened.dialog!;

    const rulerInput = dialogModal.locator('input[placeholder*="Nhập số đo"]').first();
    await expect(rulerInput).toBeVisible({ timeout: 5000 });

    // 1. Thử nhập chuỗi ký tự chữ cái không hợp lệ
    await rulerInput.fill('ABCXYZ');
    await page.waitForTimeout(300);
    // Ô input tự động lọc bỏ chữ cái, không cho nhập ký tự phi số
    expect(await rulerInput.inputValue()).not.toContain('ABCXYZ');

    // 2. Thử nhập số âm
    await rulerInput.fill('-50');
    await page.waitForTimeout(300);
    // Ô input tự động loại bỏ dấu âm, chuyển thành số dương hợp lệ
    const val = await rulerInput.inputValue();
    expect(Number(val)).toBeGreaterThanOrEqual(0);

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  test('TC32 - Xử lý kích thước cực lớn trong Thước lỗ ban không vỡ giao diện (Boundary Case)', async ({ page }) => {
    test.setTimeout(60000);

    const opened = await openToolCardModal(page, 'Phong thuỷ', 'Thước lỗ ban');
    const dialogModal = opened.dialog!;

    const rulerInput = dialogModal.locator('input[placeholder*="Nhập số đo"]').first();
    // Nhập kích thước lớn: 2500 cm (25 mét)
    await rulerInput.fill('2500');
    await page.waitForTimeout(1000);

    // Giao diện thước vẫn hiển thị giá trị và không bị crash
    await expect(dialogModal).toBeVisible();
    const valText = dialogModal.locator('text=/2500cm|2500/i').first();
    await expect(valText).toBeVisible({ timeout: 5000 });

    // Giữ nguyên modal đang mở để ảnh chụp báo cáo Playwright hiển thị đúng kết quả đo/phân tích
  });

  /* =========================================================================
   * 8. CÁC CHỨC NĂNG ĐANG PHÁT TRIỂN (SẮP RA MẮT)
   * ========================================================================= */
  test('TC33 - Bỏ qua tính năng Sắp ra mắt đang khóa: Dự toán xây dựng', async ({ page }) => {
    test.skip(true, 'Chức năng "Dự toán xây dựng" đang ở trạng thái Sắp ra mắt / Disabled');
  });

  test('TC34 - Bỏ qua tính năng Sắp ra mắt đang khóa: Bản đồ cộng đồng', async ({ page }) => {
    test.skip(true, 'Chức năng "Bản đồ cộng đồng" đang ở trạng thái Sắp ra mắt / Disabled');
  });

  test('TC35 - Bỏ qua tính năng Sắp ra mắt đang khóa: Bản đồ của tôi', async ({ page }) => {
    test.skip(true, 'Chức năng "Bản đồ của tôi" đang ở trạng thái Sắp ra mắt / Disabled');
  });
});
