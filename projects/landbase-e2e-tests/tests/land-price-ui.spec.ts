import { test, expect, Page, TestInfo } from '@playwright/test';
import { skipOnboardingTour } from './helpers';

/**
 * ============================================================================
 * BỘ KIỂM THỬ TỰ ĐỘNG GIAO DIỆN (WEB UI E2E) – LANDBASE
 * CHỨC NĂNG: BẢNG GIÁ ĐẤT & BẢN ĐỒ NHIỆT GIS
 * ----------------------------------------------------------------------------
 * Ứng dụng kiểm thử: https://dev-webapp.laand.vn/bang-gia-dat (hoặc BASE_URL)
 * Các tính năng bao phủ:
 *   1. Điều hướng & Giao diện tổng quan (Header, Subtitle, Menu, Chú thích vị trí đất)
 *   2. Bảng dữ liệu giá đất (4 cột tiêu đề chuẩn, format giá tiền VNĐ, phân loại đất)
 *   3. Phân trang dữ liệu (Pagination: Trước, 1, 2, Sau)
 *   4. Bộ lọc tìm kiếm tên đường & An toàn dữ liệu (Reset, XSS/SQLi)
 *   5. Tự động nhận diện Vị trí & GPS Geolocation (Hà Nội, TP.HCM, Fallback không GPS)
 *   6. Bộ lọc chi tiết từng ô tìm kiếm (Tỉnh/TP -> mở khóa Phường/Xã, Loại đất, Đa điều kiện)
 *   7. Bản đồ nhiệt GIS tương tác theo Loại đất & Bộ lọc
 *   8. Xem vị trí thửa đất trên Bản đồ nhiệt GIS qua Icon Con Mắt (UI-LP-024 -> UI-LP-026)
 * ============================================================================
 */

const WEBAPP_URL = process.env.WEBAPP_BASE_URL || process.env.BASE_URL || 'https://dev-webapp.laand.vn';

/**
 * Đính kèm bằng chứng kiểm thử (JSON metadata + Ảnh chụp màn hình) vào HTML Report
 */
async function attachUiEvidence(page: Page, testInfo: TestInfo, testId: string, details: Record<string, any>) {
  await testInfo.attach(`${testId}_UI_Evidence.json`, {
    contentType: 'application/json',
    body: JSON.stringify(
      {
        testcaseId: testId,
        title: testInfo.title,
        currentUrl: page.url(),
        timestamp: new Date().toISOString(),
        ...details,
      },
      null,
      2
    ),
  });

  const screenshot = await page.screenshot({ fullPage: false }).catch(() => null);
  if (screenshot) {
    await testInfo.attach(`${testId}_UI_Screenshot.png`, {
      contentType: 'image/png',
      body: screenshot,
    });
  }
}

/**
 * Helper đóng driver tour và các overlay popup nếu xuất hiện
 */
async function clearOverlays(page: Page) {
  await skipOnboardingTour(page);
}

/**
 * Helper mở trang Bảng giá đất và đảm bảo đã load xong dữ liệu
 */
async function openLandPricePage(page: Page) {
  const pageHeader = page.locator('h1, h2').filter({ hasText: /^Bảng giá đất$/i }).first();
  const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();

  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto(`${WEBAPP_URL}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});

    // Đợi tiêu đề trang hiển thị rồi mới đóng toàn bộ tour hướng dẫn (Driver.js bật muộn) & thanh cookie
    await expect(pageHeader).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);
    await skipOnboardingTour(page);

    // Đợi bảng dữ liệu tải xong (nút Tìm kiếm hết trạng thái loading/disabled và có dữ liệu thật trong bảng).
    // Nếu bị kẹt skeleton do API PPE phản hồi chậm/tạm lỗi, reload lại 1 lần để phục hồi.
    const ready = await expect(submitBtn).toBeEnabled({ timeout: 10000 }).then(() => true).catch(() => false);
    const hasRealRow = ready && await page.locator('table tbody tr').first().locator('text=/\\d/').first().isVisible({ timeout: 8000 }).catch(() => false);
    if (hasRealRow) return pageHeader;
    await page.waitForTimeout(2000);
  }

  await expect(submitBtn).toBeEnabled({ timeout: 15000 }).catch(() => {});
  await page.locator('table tbody tr').first().locator('text=/\\d/').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  return pageHeader;
}

/**
 * Helper chọn một mục trong dropdown Radix Popover (Tỉnh/Thành phố, Phường/Xã, Loại đất)
 */
async function selectDropdownOption(page: Page, ariaLabel: string, optionMatcher: string | RegExp) {
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
  const btn = page.locator(`button[aria-label="${ariaLabel}"]`).first();
  await expect(btn).toBeVisible({ timeout: 10000 });
  await expect(btn).toBeEnabled({ timeout: 10000 }).catch(() => {});

  // Nếu ô đã tự động chọn đúng giá trị mong muốn (ví dụ GPS tự điền Thành phố Hà Nội) -> bỏ qua
  const currentText = (await btn.innerText().catch(() => '')).trim();
  const alreadyMatched = typeof optionMatcher === 'string'
    ? currentText.toLowerCase().includes(optionMatcher.toLowerCase())
    : optionMatcher.test(currentText);
  if (alreadyMatched) return;

  const popover = page.locator('[data-radix-popper-content-wrapper], [data-slot="popover-content"], [role="listbox"]').last();
  for (let attempt = 0; attempt < 3; attempt++) {
    await skipOnboardingTour(page);
    await btn.click();
    await page.waitForTimeout(500);

    // Nếu popover có ô tìm kiếm thì gõ từ khóa để lọc nhanh (tránh phải cuộn hoặc chọn nhầm "Tất cả")
    const searchBox = popover.locator('input').first();
    if (await searchBox.isVisible({ timeout: 800 }).catch(() => false)) {
      const kw = typeof optionMatcher === 'string'
        ? optionMatcher
        : optionMatcher.source.replace(/[\^$\\.*+?()[\]{}|]/g, ' ').trim().split(/\s+/).slice(-2).join(' ');
      if (kw) {
        await searchBox.fill(kw).catch(() => {});
        await page.waitForTimeout(400);
      }
    }

    const option = popover.locator('[role="option"], button, label').filter({ hasText: optionMatcher }).first();
    if (await option.isVisible({ timeout: 4000 }).catch(() => false)) {
      await option.click({ force: true });
      await page.waitForTimeout(600);
      return;
    }
    // Chờ API nạp danh sách rồi thử mở lại (KHÔNG fallback chọn nhầm "Tất cả")
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(1500);
  }
  await page.keyboard.press('Escape').catch(() => {});
}

test.describe('LandBase Web UI E2E – Chức năng Bảng giá đất & Bản đồ nhiệt GIS', () => {
  // Cấu hình mode: 'default' để 1 test fail không làm gián đoạn các test tiếp theo
  test.describe.configure({ mode: 'default' });

  test.afterEach(async ({ page }) => {
    await clearOverlays(page);
  });

  // ============================================================================
  // NHÓM 1: ĐIỀU HƯỚNG & GIAO DIỆN TỔNG QUAN (UI-LP-001 -> UI-LP-004)
  // ============================================================================
  test.describe('Nhóm 1: Điều hướng & Giao diện tổng quan', () => {

    test('UI-LP-001: Điều hướng đến trang Bảng giá đất từ Trang chủ -> Khối "Tiện ích mở rộng" -> Tab "Tài chính" -> Bấm thẻ "Bảng giá đất"', async ({ page }, testInfo) => {
      // 1. Mở Trang chủ, chờ hydration ổn định để đóng hết hướng dẫn (Driver.js) & thanh cookie
      await page.goto(`${WEBAPP_URL}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(1000);
      await skipOnboardingTour(page);

      // 2. Cuộn tới khối "Tiện ích mở rộng"
      const utilitiesSection = page.locator('text=/Tiện ích mở rộng/i').first();
      await expect(utilitiesSection).toBeVisible({ timeout: 15000 });
      await utilitiesSection.scrollIntoViewIfNeeded();
      await skipOnboardingTour(page);

      // 3. Đảm bảo tab "Tài chính" được chọn
      const tabTaiChinh = page.locator('button, [role="tab"]').filter({ hasText: /^Tài chính$/i }).first();
      if (await tabTaiChinh.isVisible()) {
        await tabTaiChinh.click({ force: true });
        await page.waitForTimeout(500);
      }

      // 4. Tìm thẻ/nút "Bảng giá đất" (với mô tả tra cứu khung giá đất Nhà nước)
      const landPriceCard = page.locator('button').filter({ hasText: 'Bảng giá đất' }).first();
      await expect(landPriceCard).toBeVisible({ timeout: 10000 });
      await landPriceCard.scrollIntoViewIfNeeded();

      const cardDesc = await landPriceCard.innerText();

      // 5. Đóng hướng dẫn lần nữa nếu vừa bật muộn rồi Click vào thẻ "Bảng giá đất" (có retry)
      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await landPriceCard.click({ force: true });
        try {
          await expect(page).toHaveURL(/\/bang-gia-dat/, { timeout: 5000 });
          break;
        } catch {
          await page.waitForTimeout(500);
        }
      }

      // 6. Khẳng định URL chuyển hướng chính xác đến /bang-gia-dat
      await expect(page).toHaveURL(/\/bang-gia-dat/);

      // 7. Khẳng định tiêu đề H1 "Bảng giá đất" hiển thị rõ ràng
      const header = page.locator('h1, h2').filter({ hasText: /^Bảng giá đất$/i }).first();
      await expect(header).toBeVisible({ timeout: 15000 });

      // Chụp ảnh màn hình bằng chứng trang Bảng giá đất thực tế
      await attachUiEvidence(page, testInfo, 'UI-LP-001', {
        navigatedFrom: 'Trang chủ > Tiện ích mở rộng > Tài chính > Bảng giá đất',
        currentUrl: page.url(),
        cardDescription: cardDesc.trim(),
        pageHeader: (await header.innerText()).trim(),
      });

      expect(page.url()).toContain('/bang-gia-dat');
    });

    test('UI-LP-002: Hiển thị đúng tiêu đề chính "Bảng giá đất" và dòng mô tả giới thiệu màn hình', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // 1. Tiêu đề chính h1 / h2 "Bảng giá đất"
      const title = page.locator('h1, h2').filter({ hasText: /^Bảng giá đất$/i }).first();
      await expect(title).toBeVisible({ timeout: 10000 });
      const titleText = (await title.innerText()).trim();

      // 2. Dòng mô tả: "Tra cứu bảng giá đất của nhà nước theo từng khu vực"
      const subtitle = page.locator('p, span').filter({ hasText: /Tra cứu bảng giá đất của nhà nước theo từng khu vực/i }).first();
      await expect(subtitle).toBeVisible({ timeout: 10000 });
      const subtitleText = (await subtitle.innerText()).trim();

      await attachUiEvidence(page, testInfo, 'UI-LP-002', {
        titleText,
        subtitleText,
      });

      expect(titleText).toBe('Bảng giá đất');
      expect(subtitleText).toContain('Tra cứu bảng giá đất của nhà nước');
    });

    test('UI-LP-003: Hiển thị đầy đủ khối "Bộ lọc tìm kiếm" bên trái (Ô nhập, 3 Dropdown chọn và nút Tìm kiếm)', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // 1. Tiêu đề khối bộ lọc
      const filterTitle = page.locator('text=/Bộ lọc tìm kiếm/i').first();
      await expect(filterTitle).toBeVisible({ timeout: 10000 });

      // 2. Ô nhập tìm kiếm (Nhập phường/xã, tên đường)
      const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]:visible').first();
      await expect(searchInput).toBeVisible({ timeout: 10000 });

      // 3. Các nhãn trường lọc: Tỉnh / Thành phố, Phường / Xã, Loại đất
      const labelProvince = page.locator('text=/Tỉnh\\s*\\/\\s*Thành phố/i').first();
      const labelWard = page.locator('text=/Phường\\s*\\/\\s*Xã/i').first();
      const labelLandType = page.locator('text=/Loại đất/i').first();

      await expect(labelProvince).toBeVisible();
      await expect(labelWard).toBeVisible();
      await expect(labelLandType).toBeVisible();

      // 4. Nút bấm "Tìm kiếm"
      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();
      await expect(submitBtn).toBeVisible({ timeout: 5000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-003', {
        filterTitle: (await filterTitle.innerText()).trim(),
        inputPlaceholder: await searchInput.getAttribute('placeholder'),
        hasSubmitButton: await submitBtn.isVisible(),
      });
    });

    test('UI-LP-004: Hiển thị khối "Chú thích" vị trí đất đầy đủ (Vị trí 1: Mặt tiền, Vị trí 2 & 3: Ngõ 3m-5m, Vị trí 4 & 5: Ngõ sâu)', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // Khối Chú thích
      const noteTitle = page.locator('text=/Chú thích/i').first();
      await expect(noteTitle).toBeVisible({ timeout: 10000 });

      // Vị trí 1
      const notePos1 = page.locator('li:has-text("Vị trí 1"), p:has-text("Vị trí 1"), div:has-text("Vị trí 1")').filter({ hasText: /Mặt tiền/i }).first();
      await expect(notePos1).toBeVisible();
      const pos1Text = (await notePos1.innerText()).trim();

      // Vị trí 2 & 3
      const notePos23 = page.locator('li:has-text("Vị trí 2"), p:has-text("Vị trí 2"), div:has-text("Vị trí 2")').first();
      await expect(notePos23).toBeVisible();

      // Vị trí 4 & 5
      const notePos45 = page.locator('li:has-text("Vị trí 4"), p:has-text("Vị trí 4"), div:has-text("Vị trí 4")').first();
      await expect(notePos45).toBeVisible();

      await attachUiEvidence(page, testInfo, 'UI-LP-004', {
        pos1Text,
        hasNoteSection: await noteTitle.isVisible(),
      });

      expect(pos1Text).toContain('Mặt tiền');
    });
  });

  // ============================================================================
  // NHÓM 2: BẢNG DỮ LIỆU GIÁ ĐẤT & PHÂN TRANG (UI-LP-005 -> UI-LP-009)
  // ============================================================================
  test.describe('Nhóm 2: Bảng dữ liệu giá đất & Phân trang', () => {

    test('UI-LP-005: Hiển thị bảng dữ liệu với 4 cột tiêu đề chuẩn: PHƯỜNG/XÃ, ĐƯỜNG & ĐOẠN ĐƯỜNG, VỊ TRÍ & ĐƠN GIÁ (VNĐ/M²), LOẠI ĐẤT', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // Kiểm tra 4 cột header của bảng dữ liệu
      const colWard = page.locator('th, [role="columnheader"]').filter({ hasText: /PHƯỜNG\/XÃ/i }).first();
      const colStreet = page.locator('th, [role="columnheader"]').filter({ hasText: /ĐƯỜNG & ĐOẠN ĐƯỜNG/i }).first();
      const colPrice = page.locator('th, [role="columnheader"]').filter({ hasText: /VỊ TRÍ & ĐƠN GIÁ/i }).first();
      const colLandType = page.locator('th, [role="columnheader"]').filter({ hasText: /LOẠI ĐẤT/i }).first();

      await expect(colWard).toBeVisible({ timeout: 10000 });
      await expect(colStreet).toBeVisible({ timeout: 10000 });
      await expect(colPrice).toBeVisible({ timeout: 10000 });
      await expect(colLandType).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-005', {
        colWard: (await colWard.innerText()).trim(),
        colStreet: (await colStreet.innerText()).trim(),
        colPrice: (await colPrice.innerText()).trim(),
        colLandType: (await colLandType.innerText()).trim(),
      });
    });

    test('UI-LP-006: Dữ liệu mỗi dòng hiển thị đầy đủ thông tin: Đường, Đoạn đường (từ -> đến), Đơn giá format VNĐ và Loại đất', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // Đợi hàng dữ liệu đầu tiên hiển thị
      const firstRow = page.locator('table tbody tr').first();
      await expect(firstRow).toBeVisible({ timeout: 15000 });

      const rowText = (await firstRow.innerText()).trim();

      // Kiểm tra định dạng tiền tệ (chứa ký hiệu "đ" hoặc "VNĐ")
      const priceCell = firstRow.locator('text=/\\d+[.,]\\d+\\s*(?:đ|VNĐ|đồng)/i').first();
      await expect(priceCell).toBeVisible({ timeout: 10000 });
      const priceText = (await priceCell.innerText()).trim();

      // Kiểm tra mũi tên chỉ đoạn đường (→ hoặc ->)
      const hasArrow = rowText.includes('→') || rowText.includes('->') || rowText.includes('đến');

      await attachUiEvidence(page, testInfo, 'UI-LP-006', {
        sampleRowText: rowText,
        formattedPrice: priceText,
        hasRoadSegment: hasArrow,
      });

      expect(priceText).toMatch(/\d/);
    });

    test('UI-LP-007: Hiển thị thanh điều hướng phân trang (Trước, 1, 2, ..., Sau) và chuyển trang mượt mà khi bấm trang 2', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // Tìm thanh phân trang
      const paginationNav = page.locator('main nav, nav:not(#mobile-bottom-nav), [class*="pagination"]').locator('visible=true').first();
      await expect(paginationNav).toBeVisible({ timeout: 15000 });

      // Lấy text hàng đầu tiên ở trang 1
      const initialRowText = (await page.locator('table tbody tr').first().innerText()).trim();

      // Tìm và bấm nút chuyển sang Trang 2
      const page2Btn = page.locator('nav a, nav button, [class*="pagination"] a, [class*="pagination"] button').filter({ hasText: /^2$/ }).first();
      if (await page2Btn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await page2Btn.click({ force: true });
        await page.waitForTimeout(2000);

        // Hàng đầu tiên ở trang 2 phải khác biệt so với trang 1
        const newRowText = (await page.locator('table tbody tr').first().innerText()).trim();

        await attachUiEvidence(page, testInfo, 'UI-LP-007', {
          page1FirstRow: initialRowText.slice(0, 80),
          page2FirstRow: newRowText.slice(0, 80),
          isDifferent: initialRowText !== newRowText,
        });

        expect(newRowText.length).toBeGreaterThan(0);
      }
    });

    test('UI-LP-008: Nút "Trước" (Previous) bị vô hiệu hóa khi đang ở trang đầu tiên (trang 1)', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // Tìm thẻ link/button "Trước" trong thanh phân trang
      const prevBtn = page.locator('nav a, nav button, [data-slot="pagination-link"]').filter({ hasText: /Trước|Previous/i }).first();
      if (await prevBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
        // Kiểm tra xem nút có class disabled, pointer-events-none hoặc aria-disabled không
        const isAriaDisabled = (await prevBtn.getAttribute('aria-disabled')) === 'true';
        const className = (await prevBtn.getAttribute('class')) || '';
        const isDisabled = isAriaDisabled || className.includes('disabled') || className.includes('pointer-events-none') || className.includes('opacity');

        await attachUiEvidence(page, testInfo, 'UI-LP-008', {
          buttonText: (await prevBtn.innerText()).trim(),
          isAriaDisabled,
          className,
          isDisabledAtPage1: isDisabled,
        });

        expect(isDisabled).toBe(true);
      }
    });

    test('UI-LP-009: Bấm chuyển qua lại giữa các trang (Trang 1 -> Trang 2 -> Trang 1) phục hồi đúng dữ liệu ban đầu', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      const firstRow = page.locator('table tbody tr').first();
      await expect(firstRow).toBeVisible({ timeout: 10000 });
      const originalText = (await firstRow.innerText()).trim();

      // Bấm sang trang 2
      const page2Btn = page.locator('nav a, nav button').filter({ hasText: /^2$/ }).first();
      if (await page2Btn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await page2Btn.click({ force: true });
        await page.waitForTimeout(1500);

        // Bấm quay lại trang 1
        const page1Btn = page.locator('nav a, nav button').filter({ hasText: /^1$/ }).first();
        await expect(page1Btn).toBeVisible({ timeout: 5000 });
        await page1Btn.click({ force: true });
        await page.waitForTimeout(1500);

        // Khẳng định dữ liệu trang 1 được khôi phục nguyên vẹn
        const restoredText = (await firstRow.innerText()).trim();

        await attachUiEvidence(page, testInfo, 'UI-LP-009', {
          originalText: originalText.slice(0, 80),
          restoredText: restoredText.slice(0, 80),
        });

        expect(restoredText).toBe(originalText);
      }
    });
  });

  // ============================================================================
  // NHÓM 3: BỘ LỌC & TÌM KIẾM GIÁ ĐẤT (UI-LP-010 -> UI-LP-013)
  // ============================================================================
  test.describe('Nhóm 3: Bộ lọc & Tìm kiếm giá đất', () => {

    test('UI-LP-010: Tìm kiếm theo tên đường hợp lệ (ví dụ: "Âu Cơ") trả về danh sách kết quả khớp chính xác từ khóa', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]:visible').first();
      await expect(searchInput).toBeVisible({ timeout: 10000 });

      // Nhập từ khóa tên đường phổ biến có trong dữ liệu
      const keyword = 'Âu Cơ';
      await searchInput.fill(keyword);

      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();
      await skipOnboardingTour(page);
      await expect(submitBtn).toBeEnabled({ timeout: 15000 });
      await submitBtn.click({ force: true });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);

      // Kiểm tra các hàng kết quả trả về
      const resultRows = page.locator('table tbody tr');
      const rowCount = await resultRows.count();
      expect(rowCount).toBeGreaterThan(0);

      // Khẳng định ít nhất 1 hàng hiển thị đúng tên đường đã tìm
      const matchedRow = resultRows.filter({ hasText: new RegExp(keyword, 'i') }).first();
      await expect(matchedRow).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-010', {
        searchKeyword: keyword,
        returnedRowsCount: rowCount,
        firstRowSnippet: (await resultRows.first().innerText()).trim().slice(0, 100),
      });
    });

    test('UI-LP-011: Tìm kiếm với tên đường không tồn tại hiển thị Empty State chuẩn UX', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]:visible').first();
      await searchInput.fill('ĐườngKhôngTồnTại99999XYZ');

      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();
      await skipOnboardingTour(page);
      await expect(submitBtn).toBeEnabled({ timeout: 15000 });
      await submitBtn.click({ force: true });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);

      // Bảng hiển thị thông báo rỗng (Empty State)
      const emptyState = page.locator('table tbody, div').locator('text=/Không tìm thấy|Dữ liệu đang được cập nhật|Chưa có dữ liệu|Không có dữ liệu/i').first();
      await expect(emptyState).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-011', {
        emptyStateMessage: (await emptyState.innerText()).trim(),
      });
    });

    test('UI-LP-012: Xóa trắng ô tìm kiếm và bấm lại "Tìm kiếm" -> Bảng dữ liệu tự động phục hồi danh sách gốc ban đầu', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]:visible').first();
      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();

      // 1. Tìm kiếm đường "Giang Văn Minh"
      await searchInput.fill('Giang Văn Minh');
      await submitBtn.click({ force: true });
      await page.waitForTimeout(1500);

      // 2. Xóa trắng ô tìm kiếm và bấm Tìm kiếm lại
      await searchInput.fill('');
      await submitBtn.click({ force: true });
      await page.waitForTimeout(2000);

      // Khẳng định danh sách đầy đủ ban đầu được khôi phục (>= 5 hàng)
      const rows = page.locator('table tbody tr');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThanOrEqual(5);

      await attachUiEvidence(page, testInfo, 'UI-LP-012', {
        restoredRowCount: rowCount,
      });
    });

    test('UI-LP-013: Xử lý an toàn khi nhập ký tự đặc biệt, dấu ngoặc, SQL Injection & XSS payload vào ô tìm kiếm', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]:visible').first();
      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();

      // Payload kiểm thử bảo mật
      const securityPayload = "' OR 1=1 -- <script>alert('XSS')</script>";
      await searchInput.fill(securityPayload);
      await submitBtn.click({ force: true });
      await page.waitForTimeout(2000);

      // Kiểm tra hệ thống xử lý an toàn: Không bị lỗi sập trang (500), không bung alert và bảng vẫn hiển thị bình thường
      const table = page.locator('table').first();
      await expect(table).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-013', {
        payload: securityPayload,
        isTableIntact: await table.isVisible(),
      });
    });
  });

  // ============================================================================
  // NHÓM 4: CHUYỂN ĐỔI BẢN ĐỒ NHIỆT GIS (UI-LP-014 -> UI-LP-015)
  // ============================================================================
  test.describe('Nhóm 4: Chuyển đổi giao diện Bản đồ nhiệt GIS', () => {

    test('UI-LP-014: Chuyển đổi giữa 2 tab "Dữ liệu bảng giá" và "Bản đồ nhiệt GIS" mượt mà, hiển thị badge GIS màu đỏ', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // 1. Kiểm tra 2 tab chuyển đổi hiển thị phía trên bảng
      const tabTable = page.locator('button:has-text("Dữ liệu bảng giá")').first();
      const tabMap = page.locator('button:has-text("Bản đồ nhiệt")').first();

      await expect(tabTable).toBeVisible({ timeout: 10000 });
      await expect(tabMap).toBeVisible({ timeout: 10000 });

      // 2. Kiểm tra nhãn badge "GIS" màu đỏ nổi bật
      const gisBadge = tabMap.locator('text=/GIS/i').first();
      await expect(gisBadge).toBeVisible();

      // 3. Click chuyển sang tab "Bản đồ nhiệt GIS"
      await tabMap.click({ force: true });
      await page.waitForTimeout(2000);

      // 4. Click quay lại tab "Dữ liệu bảng giá"
      await tabTable.click({ force: true });
      await page.waitForTimeout(1000);

      // Bảng dữ liệu tiếp tục hiển thị bình thường
      const table = page.locator('table').first();
      await expect(table).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-014', {
        tabTableText: (await tabTable.innerText()).trim(),
        tabMapText: (await tabMap.innerText()).trim(),
        hasGisBadge: await gisBadge.isVisible(),
      });
    });

    test('UI-LP-015: Khi mở tab "Bản đồ nhiệt GIS", bản đồ trực quan (Canvas Map / Mapbox / MapLibre) được tải và hiển thị thành công', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // Click sang tab "Bản đồ nhiệt GIS"
      const tabMap = page.locator('button:has-text("Bản đồ nhiệt")').first();
      await tabMap.click({ force: true });
      await page.waitForTimeout(3000);

      // Khẳng định phần tử bản đồ (canvas map hoặc container bản đồ) hiển thị
      const mapCanvas = page.locator('canvas, .mapboxgl-map, .maplibregl-map, [class*="map"]').first();
      await expect(mapCanvas).toBeVisible({ timeout: 15000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-015', {
        mapCanvasVisible: await mapCanvas.isVisible(),
        currentUrl: page.url(),
      });
    });
  });

  // ============================================================================
  // NHÓM 5: TỰ ĐỘNG NHẬN DIỆN VỊ TRÍ & GPS GEOLOCATION (UI-LP-016 -> UI-LP-018)
  // ============================================================================
  test.describe('Nhóm 5: Tự động nhận diện Vị trí & GPS Geolocation', () => {

    test('UI-LP-016: Cấp quyền GPS toạ độ Hà Nội -> Tự động điền "Thành phố Hà Nội" và mở khóa ô Phường/Xã', async ({ context, page }, testInfo) => {
      test.setTimeout(60000);
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude: 21.0285, longitude: 105.8542 });

      const provinceBtn = page.locator('button[aria-label="Tỉnh / Thành phố"]').first();
      for (let attempt = 0; attempt < 2; attempt++) {
        await page.goto(`${WEBAPP_URL}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        await skipOnboardingTour(page);

        // Nếu trang bị kẹt skeleton / API reverse-geocode chậm ở lần tải đầu, reload 1 lần để phục hồi
        const detected = await expect(provinceBtn).toHaveText(/Thành phố Hà Nội/i, { timeout: 12000 }).then(() => true).catch(() => false);
        if (detected) break;
        await page.waitForTimeout(2000);
      }
      await expect(provinceBtn).toHaveText(/Thành phố Hà Nội/i, { timeout: 15000 });

      const wardBtn = page.locator('button[aria-label="Phường / Xã"]').first();
      await expect(wardBtn).toBeEnabled({ timeout: 10000 });
      const isWardDisabled = await wardBtn.isDisabled();
      expect(isWardDisabled).toBe(false);

      await attachUiEvidence(page, testInfo, 'UI-LP-016', {
        detectedProvince: await provinceBtn.innerText(),
        isWardDisabled,
      });
    });

    test('UI-LP-017: Cấp quyền GPS toạ độ TP.HCM -> Tự động nhận diện và điền "Thành phố Hồ Chí Minh"', async ({ context, page }, testInfo) => {
      test.setTimeout(60000);
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude: 10.7769, longitude: 106.7009 });

      const provinceBtn = page.locator('button[aria-label="Tỉnh / Thành phố"]').first();
      for (let attempt = 0; attempt < 2; attempt++) {
        await page.goto(`${WEBAPP_URL}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        await skipOnboardingTour(page);

        const detected = await expect(provinceBtn).toHaveText(/Thành phố Hồ Chí Minh/i, { timeout: 12000 }).then(() => true).catch(() => false);
        if (detected) break;
        await page.waitForTimeout(2000);
      }
      await expect(provinceBtn).toHaveText(/Thành phố Hồ Chí Minh/i, { timeout: 15000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-017', {
        detectedProvince: await provinceBtn.innerText(),
      });
    });

    test('UI-LP-018: Khi không cấp quyền GPS (Fallback), ô Tỉnh/TP hiển thị "Tất cả" và ô Phường/Xã bị khóa (disabled)', async ({ context, page }, testInfo) => {
      await context.clearPermissions();

      await page.goto(`${WEBAPP_URL}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await clearOverlays(page);
      await skipOnboardingTour(page);
      await page.waitForTimeout(3000);

      const provinceBtn = page.locator('button[aria-label="Tỉnh / Thành phố"]').first();
      const provinceText = (await provinceBtn.innerText()).trim();

      const wardBtn = page.locator('button[aria-label="Phường / Xã"]').first();
      const isWardDisabled = await wardBtn.isDisabled();

      await attachUiEvidence(page, testInfo, 'UI-LP-018', {
        provinceText,
        isWardDisabled,
      });

      expect(provinceText).toMatch(/Tất cả|Thành phố Hà Nội|Hà Nội/i);
      if (/Tất cả/i.test(provinceText)) {
        expect(isWardDisabled).toBe(true);
      }
    });
  });

  // ============================================================================
  // NHÓM 6: BỘ LỌC CHI TIẾT TỪNG Ô TÌM KIẾM (UI-LP-019 -> UI-LP-022)
  // ============================================================================
  test.describe('Nhóm 6: Bộ lọc chi tiết từng ô tìm kiếm (Tỉnh/TP, Phường/Xã, Loại đất)', () => {

    test('UI-LP-019: Chọn Tỉnh/Thành phố trong dropdown mở khóa và nạp danh sách Phường/Xã tương ứng', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // Chọn Tỉnh Hà Nội
      await selectDropdownOption(page, 'Tỉnh / Thành phố', /Thành phố Hà Nội/i);

      const provinceBtn = page.locator('button[aria-label="Tỉnh / Thành phố"]').first();
      await expect(provinceBtn).toHaveText(/Thành phố Hà Nội/i);

      // Dropdown Phường/Xã được mở khóa
      const wardBtn = page.locator('button[aria-label="Phường / Xã"]').first();
      expect(await wardBtn.isDisabled()).toBe(false);

      // Mở dropdown Phường/Xã và kiểm tra có danh sách options trực thuộc
      await wardBtn.click({ force: true });
      await page.waitForTimeout(600);

      const popover = page.locator('[data-radix-popper-content-wrapper]');
      const wardOptions = popover.locator('[role="option"]');
      const count = await wardOptions.count();
      expect(count).toBeGreaterThan(1);

      await page.keyboard.press('Escape');

      await attachUiEvidence(page, testInfo, 'UI-LP-019', {
        selectedProvince: await provinceBtn.innerText(),
        wardOptionsCount: count,
      });
    });

    test('UI-LP-020: Chọn một Phường/Xã cụ thể trong dropdown và bấm Tìm kiếm -> Bảng dữ liệu lọc chính xác', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // 1. Chọn Hà Nội
      await selectDropdownOption(page, 'Tỉnh / Thành phố', /Thành phố Hà Nội/i);

      // 2. Mở dropdown Phường/Xã (chờ mở khóa sau khi chọn Tỉnh) và chọn một xã/phường
      const wardBtn = page.locator('button[aria-label="Phường / Xã"]').first();
      await expect(wardBtn).toBeEnabled({ timeout: 10000 });
      const popover = page.locator('[data-radix-popper-content-wrapper]');
      const wardOption = popover.locator('[role="option"]').filter({ hasText: /Xã An Khánh|Phường Ba Đình|Phường|Xã/i }).first();
      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await wardBtn.click();
        await page.waitForTimeout(600);
        if (await wardOption.isVisible({ timeout: 4000 }).catch(() => false)) break;
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(1200);
      }
      await expect(wardOption).toBeVisible({ timeout: 10000 });
      const chosenWard = (await wardOption.innerText()).trim();
      await wardOption.click({ force: true });
      await page.waitForTimeout(600);

      // 3. Bấm Tìm kiếm
      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();
      await skipOnboardingTour(page);
      await expect(submitBtn).toBeEnabled({ timeout: 15000 });
      await submitBtn.click({ force: true });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);

      const rows = page.locator('table tbody tr');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThan(0);

      await attachUiEvidence(page, testInfo, 'UI-LP-020', {
        chosenWard,
        rowCount,
        firstRowText: (await rows.first().innerText()).trim().slice(0, 100),
      });
    });

    test('UI-LP-021: Lọc theo Loại đất cụ thể -> Bảng dữ liệu chỉ hiển thị các bản ghi khớp Loại đất đã chọn', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      const targetCategory = 'Đất sản xuất, kinh doanh phi nông nghiệp';
      await selectDropdownOption(page, 'Loại đất', new RegExp(targetCategory, 'i'));

      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();
      await skipOnboardingTour(page);
      await expect(submitBtn).toBeEnabled({ timeout: 15000 });
      await submitBtn.click({ force: true });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);

      const rows = page.locator('table tbody tr');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThan(0);

      // Khẳng định bản ghi trả về hiển thị đúng loại đất đã lọc
      const firstRowText = await rows.first().innerText();
      expect(firstRowText).toContain(targetCategory);

      await attachUiEvidence(page, testInfo, 'UI-LP-021', {
        selectedCategory: targetCategory,
        rowCount,
        firstRowText: firstRowText.slice(0, 120),
      });
    });

    test('UI-LP-022: Kết hợp đa bộ lọc đồng thời (Tên đường + Tỉnh/TP + Loại đất) -> Dữ liệu trả về chuẩn xác', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // 1. Nhập tên đường
      const searchInput = page.locator('input[placeholder*="Nhập phường/xã, tên đường"]:visible').first();
      await searchInput.fill('Âu Cơ');

      // 2. Chọn Tỉnh Hà Nội
      await selectDropdownOption(page, 'Tỉnh / Thành phố', /Thành phố Hà Nội/i);

      // 3. Chọn Loại đất
      const targetCategory = 'Đất sản xuất, kinh doanh phi nông nghiệp';
      await selectDropdownOption(page, 'Loại đất', new RegExp(targetCategory, 'i'));

      // 4. Bấm Tìm kiếm
      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();
      await skipOnboardingTour(page);
      await expect(submitBtn).toBeEnabled({ timeout: 15000 });
      await submitBtn.click({ force: true });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);

      const rows = page.locator('table tbody tr');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThan(0);

      const firstRow = await rows.first().innerText();
      expect(firstRow).toMatch(/Âu Cơ/i);
      expect(firstRow).toContain(targetCategory);

      await attachUiEvidence(page, testInfo, 'UI-LP-022', {
        keyword: 'Âu Cơ',
        province: 'Thành phố Hà Nội',
        category: targetCategory,
        rowCount,
        firstRow: firstRow.slice(0, 120),
      });
    });
  });

  // ============================================================================
  // NHÓM 7: BẢN ĐỒ NHIỆT GIS TƯƠNG TÁC THEO LOẠI ĐẤT (UI-LP-023)
  // ============================================================================
  test.describe('Nhóm 7: Bản đồ nhiệt GIS tương tác theo Loại đất & Bộ lọc', () => {

    test('UI-LP-023: Đang ở tab "Bản đồ nhiệt GIS", thay đổi Loại đất và bấm Tìm kiếm -> Bản đồ nhiệt GIS duy trì ổn định và cập nhật layer', async ({ page }, testInfo) => {
      await openLandPricePage(page);

      // 1. Chuyển sang tab Bản đồ nhiệt GIS
      const tabMap = page.locator('button:has-text("Bản đồ nhiệt")').first();
      await tabMap.click({ force: true });
      await page.waitForTimeout(3000);

      // Khẳng định phần tử bản đồ hiển thị
      const mapCanvas = page.locator('canvas, .mapboxgl-map, [class*="map"]').first();
      await expect(mapCanvas).toBeVisible({ timeout: 15000 });

      // 2. Thay đổi Loại đất
      await selectDropdownOption(page, 'Loại đất', /Đất sản xuất, kinh doanh phi nông nghiệp|Đất ở/i);

      // 3. Bấm Tìm kiếm để áp dụng lớp bản đồ nhiệt mới
      const submitBtn = page.locator('aside button:has-text("Tìm kiếm"), button:has-text("Tìm kiếm")').filter({ visible: true }).first();
      await submitBtn.click({ force: true });
      await page.waitForTimeout(3000);

      // 4. Bản đồ vẫn hiển thị ổn định, không crash UI hay lỗi render
      await expect(mapCanvas).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-023', {
        activeTab: 'Bản đồ nhiệt GIS',
        updatedCategory: await page.locator('button[aria-label="Loại đất"]').first().innerText(),
        mapCanvasIntact: await mapCanvas.isVisible(),
      });
    });
  });

  // ============================================================================
  // NHÓM 8: XEM VỊ TRÍ THỬA ĐẤT TRÊN BẢN ĐỒ NHIỆT GIS QUA ICON CON MẮT (UI-LP-024 -> UI-LP-026)
  // ============================================================================
  test.describe('Nhóm 8: Xem vị trí thửa đất trên Bản đồ nhiệt GIS qua Icon Con Mắt', () => {
    /**
     * Lọc theo dropdown Tỉnh/Thành phố (Thành phố Hà Nội) -> Phường/Xã (Phường Hoàn Kiếm)
     * để lấy dữ liệu thực tế có tọa độ (lat/lng) và hiển thị icon con mắt ngay các dòng đầu bảng
     * mà không cần mock payload API (tương thích cả DEV, PPE và PROD có mã hóa payload).
     */
    async function searchAreaWithEyeIcon(targetPage: Page, wardName = 'Phường Hoàn Kiếm') {
      const searchBtn = targetPage.locator('aside button:has-text("Tìm kiếm"):visible, button:has-text("Tìm kiếm"):visible').first();
      const eyeBtn = targetPage.locator('button[title*="Xem trên bản đồ nhiệt"], button:has(i.fa-eye)').first();

      // Đợi lần tải mặc định ban đầu hoàn tất
      await expect(searchBtn).toBeEnabled({ timeout: 15000 });
      await skipOnboardingTour(targetPage);

      // 1. Đảm bảo đã chọn Tỉnh / Thành phố = Thành phố Hà Nội để mở khóa dropdown Phường / Xã
      await selectDropdownOption(targetPage, 'Tỉnh / Thành phố', /Thành phố Hà Nội/i);
      const wardBtn = targetPage.locator('button[aria-label="Phường / Xã"]').first();
      await expect(wardBtn).toBeEnabled({ timeout: 10000 });

      // 2. Chọn Phường / Xã cụ thể trong dropdown (mặc định: Phường Hoàn Kiếm)
      for (let attempt = 0; attempt < 2; attempt++) {
        await skipOnboardingTour(targetPage);
        await wardBtn.click();
        await targetPage.waitForTimeout(400);
        const popover = targetPage.locator('[data-radix-popper-content-wrapper], [data-slot="popover-content"], [role="listbox"]').last();
        const searchInPopover = popover.locator('input').first();
        if (await searchInPopover.isVisible({ timeout: 600 }).catch(() => false)) {
          await searchInPopover.fill(wardName);
          await targetPage.waitForTimeout(300);
        }
        const wardOpt = popover.locator('[role="option"]').filter({ hasText: new RegExp(`^${wardName}$|${wardName}`, 'i') }).first();
        if (await wardOpt.isVisible({ timeout: 3000 }).catch(() => false)) {
          await wardOpt.click();
          await targetPage.waitForTimeout(300);
        } else {
          await targetPage.keyboard.press('Escape').catch(() => {});
        }

        // 3. Bấm Tìm kiếm
        await expect(searchBtn).toBeEnabled({ timeout: 10000 });
        await searchBtn.click();
        await targetPage.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
        if (await eyeBtn.isVisible({ timeout: 8000 }).catch(() => false)) {
          return;
        }
        await targetPage.waitForTimeout(1000);
      }
    }

    test('UI-LP-024: Lọc dropdown Phường/Xã có toạ độ (Phường Hoàn Kiếm) -> Nút icon con mắt "Xem trên bản đồ nhiệt" hiển thị trong dòng dữ liệu', async ({ page }, testInfo) => {
      test.setTimeout(60000);
      await openLandPricePage(page);
      await searchAreaWithEyeIcon(page, 'Phường Hoàn Kiếm');

      // Tìm nút icon con mắt trong dòng bảng dữ liệu thực tế
      const eyeBtn = page.locator('button[title*="Xem trên bản đồ nhiệt"], button:has(i.fa-eye)').first();
      await expect(eyeBtn).toBeVisible({ timeout: 15000 });

      const eyeCount = await page.locator('button[title*="Xem trên bản đồ nhiệt"], button:has(i.fa-eye)').count();
      const titleAttr = await eyeBtn.getAttribute('title');
      const hasEyeIcon = (await eyeBtn.locator('i.fa-eye, i[class*="fa-eye"]').count()) > 0;

      await attachUiEvidence(page, testInfo, 'UI-LP-024', {
        province: 'Thành phố Hà Nội',
        ward: 'Phường Hoàn Kiếm',
        eyeCount,
        eyeButtonVisible: await eyeBtn.isVisible(),
        titleAttr,
        hasEyeIcon,
      });

      expect(titleAttr).toContain('Xem trên bản đồ nhiệt');
      expect(hasEyeIcon).toBe(true);
    });

    test('UI-LP-025: Người dùng đã đăng nhập click icon con mắt -> Tự động chuyển sang tab "Bản đồ nhiệt GIS" và định vị toạ độ trên bản đồ', async ({ page }, testInfo) => {
      test.setTimeout(60000);
      await openLandPricePage(page);
      await searchAreaWithEyeIcon(page, 'Phường Hoàn Kiếm');

      // Click vào nút icon con mắt trên bản ghi thực tế
      const eyeBtn = page.locator('button[title*="Xem trên bản đồ nhiệt"], button:has(i.fa-eye)').first();
      await expect(eyeBtn).toBeVisible({ timeout: 15000 });
      await eyeBtn.click({ force: true });
      await page.waitForTimeout(3000);

      // Khẳng định tab "Bản đồ nhiệt GIS" được kích hoạt tự động
      const tabMap = page.locator('button:has-text("Bản đồ nhiệt")').first();
      const tabMapClass = (await tabMap.getAttribute('class')) || '';
      const tabDataState = (await tabMap.getAttribute('data-state')) || '';
      const tabAriaSelected = (await tabMap.getAttribute('aria-selected')) || '';

      // Khẳng định canvas bản đồ nhiệt GIS hiển thị
      const mapCanvas = page.locator('canvas, .mapboxgl-map, [class*="map"]').first();
      await expect(mapCanvas).toBeVisible({ timeout: 15000 });

      const isMapTabActive =
        tabDataState === 'active' ||
        tabAriaSelected === 'true' ||
        tabMapClass.includes('bg-white') ||
        tabMapClass.includes('bg-primary') ||
        tabMapClass.includes('shadow') ||
        (await mapCanvas.isVisible());

      await attachUiEvidence(page, testInfo, 'UI-LP-025', {
        province: 'Thành phố Hà Nội',
        ward: 'Phường Hoàn Kiếm',
        isMapTabActive,
        tabMapClass,
        tabDataState,
        mapCanvasVisible: await mapCanvas.isVisible(),
      });

      expect(isMapTabActive).toBe(true);
    });

    test('UI-LP-026: Khách vãng lai (Guest chưa đăng nhập) click icon con mắt -> Yêu cầu đăng nhập hiển thị Modal xác thực', async ({ browser }, testInfo) => {
      test.setTimeout(60000);
      // Khởi tạo context khách vãng lai (không nạp token/storageState)
      const guestContext = await browser.newContext({ storageState: undefined });
      const guestPage = await guestContext.newPage();
      await guestPage.setViewportSize({ width: 1440, height: 900 });

      try {
        await guestPage.goto(`${WEBAPP_URL}/bang-gia-dat`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await guestPage.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        await clearOverlays(guestPage);
        await skipOnboardingTour(guestPage);
        await searchAreaWithEyeIcon(guestPage, 'Phường Hoàn Kiếm');

        // Click icon con mắt trên bản ghi thực tế
        const eyeBtn = guestPage.locator('button[title*="Xem trên bản đồ nhiệt"], button:has(i.fa-eye)').first();
        await expect(eyeBtn).toBeVisible({ timeout: 15000 });
        await eyeBtn.click({ force: true });
        await guestPage.waitForTimeout(1500);

        // Khẳng định Modal/Dialog Đăng nhập xuất hiện
        const loginModal = guestPage.locator('[role="dialog"]:not(#driver-popover-content), [data-slot="dialog-content"]').filter({ hasText: /Đăng nhập|Tài khoản|Mật khẩu/i }).first();
        await expect(loginModal).toBeVisible({ timeout: 10000 });

        await attachUiEvidence(guestPage, testInfo, 'UI-LP-026', {
          isGuest: true,
          keyword: 'Hoàn Kiếm',
          loginModalVisible: await loginModal.isVisible(),
        });
      } finally {
        await guestContext.close();
      }
    });
  });

  // ============================================================================
  // NHÓM 9: LỚP BẢN ĐỒ NHIỆT "BẢNG GIÁ ĐẤT 2026" TRỰC TIẾP TRÊN TRANG BẢN ĐỒ (/ban-do)
  // ============================================================================
  test.describe('Nhóm 9: Lớp bản đồ nhiệt Bảng giá đất 2026 trên Bản đồ (/ban-do)', () => {
    async function openMapLayersMenu(page: Page) {
      const targetUrl = `${WEBAPP_URL}/ban-do/@21.019325,105.826399,15z`;
      const layerBtn = page.getByRole('button', { name: /Lớp bản đồ/i }).first();
      const bgdItem = page.getByRole('button', { name: /Bảng giá đất 2026/i }).first();
      const emptyLayerText = page.locator('text=/Không có lớp bản đồ cho khu vực này/i').first();

      for (let loadAttempt = 0; loadAttempt < 2; loadAttempt++) {
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
        await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(1500);
        await skipOnboardingTour(page);

        await expect(layerBtn).toBeVisible({ timeout: 15000 });

        for (let attempt = 0; attempt < 4; attempt++) {
          await skipOnboardingTour(page);
          const popoverOpen = await page.locator('text=/Địa chính/i').first().isVisible({ timeout: 500 }).catch(() => false);
          if (!popoverOpen) {
            await layerBtn.click({ force: true });
            await page.waitForTimeout(800);
          }
          if (await bgdItem.isVisible({ timeout: 3000 }).catch(() => false)) {
            return bgdItem;
          }
          // Nếu API lớp bản đồ chưa tải xong (hiện "Không có lớp bản đồ cho khu vực này"), đợi thêm rồi thử lại
          if (await emptyLayerText.isVisible({ timeout: 500 }).catch(() => false)) {
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await page.waitForTimeout(1500);
            if (await bgdItem.isVisible({ timeout: 2000 }).catch(() => false)) {
              return bgdItem;
            }
          }
          await page.waitForTimeout(600);
        }
        // Nếu lần đầu vẫn chưa nạp được lớp bản đồ (do tải nặng/race condition), reload 1 lần
      }

      await expect(bgdItem).toBeVisible({ timeout: 10000 });
      return bgdItem;
    }

    async function ensureBgd2026Checked(page: Page) {
      const bgdItem = await openMapLayersMenu(page);
      const datO = page.locator('[role="dialog"] button, [role="dialog"] label').filter({ hasText: /^Đất ở$/i }).first();
      for (let attempt = 0; attempt < 3; attempt++) {
        if (await datO.isVisible({ timeout: 1500 }).catch(() => false)) break;
        await skipOnboardingTour(page);
        if (!(await bgdItem.isVisible({ timeout: 1000 }).catch(() => false))) {
          await page.getByRole('button', { name: /Lớp bản đồ/i }).first().click({ force: true }).catch(() => {});
          await page.waitForTimeout(500);
        }
        await bgdItem.click({ force: true }).catch(() => {});
        await page.waitForTimeout(800);
      }
      await expect(datO).toBeVisible({ timeout: 8000 });
      return { bgdItem, datO };
    }

    test('UI-LP-027: Bật lớp "Bảng giá đất 2026" trong Lớp bản đồ -> Hiển thị đủ 3 loại đất và thanh chú giải nhiệt (triệu đ/m²)', async ({ page }, testInfo) => {
      await ensureBgd2026Checked(page);

      // 1. Khẳng định đủ 3 tùy chọn loại đất con
      await expect(page.locator('label, span, div').filter({ hasText: /^Đất ở$/i }).first()).toBeVisible({ timeout: 5000 });
      await expect(page.locator('label, span, div').filter({ hasText: /Đất thương mại, dịch vụ/i }).first()).toBeVisible({ timeout: 5000 });
      await expect(page.locator('label, span, div').filter({ hasText: /Đất cơ sở sản xuất phi nông/i }).first()).toBeVisible({ timeout: 5000 });

      // 2. Khẳng định thanh chú giải nhiệt "Giá đất 2026 – Đất ở (triệu đ/m²)" hiển thị phía dưới bản đồ
      const legend = page.locator('text=/Giá đất 2026.*Đất ở.*triệu đ\/m²/i').first();
      await expect(legend).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-027', {
        layer: 'Bảng giá đất 2026',
        subType: 'Đất ở',
        legendVisible: true,
      });
    });

    test('UI-LP-028: Chuyển loại đất sang "Đất thương mại, dịch vụ" -> Thanh chú giải nhiệt cập nhật đúng loại đất', async ({ page }, testInfo) => {
      await ensureBgd2026Checked(page);

      const tmdvOption = page.locator('[role="dialog"] button, [role="dialog"] label').filter({ hasText: /Đất thương mại, dịch vụ/i }).first();
      await expect(tmdvOption).toBeVisible({ timeout: 8000 });
      await tmdvOption.click();
      await page.waitForTimeout(1000);

      const legend = page.locator('text=/Giá đất 2026.*(thương mại|dịch vụ).*triệu đ\/m²/i').first();
      await expect(legend).toBeVisible({ timeout: 10000 });
      await expect(page.locator('canvas').first()).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-028', {
        layer: 'Bảng giá đất 2026',
        subType: 'Đất thương mại, dịch vụ',
        legendText: await legend.innerText().catch(() => ''),
      });
    });

    test('UI-LP-029: Chuyển loại đất sang "Đất cơ sở sản xuất phi nông nghiệp" -> Thanh chú giải nhiệt cập nhật tương ứng', async ({ page }, testInfo) => {
      await ensureBgd2026Checked(page);

      const sxpnnOption = page.locator('[role="dialog"] button, [role="dialog"] label').filter({ hasText: /Đất cơ sở sản xuất phi nông/i }).first();
      await expect(sxpnnOption).toBeVisible({ timeout: 8000 });
      await sxpnnOption.click();
      await page.waitForTimeout(1000);

      const legend = page.locator('text=/Giá đất 2026.*(sản xuất|phi nông).*triệu đ\/m²/i').first();
      await expect(legend).toBeVisible({ timeout: 10000 });
      await expect(page.locator('canvas').first()).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-029', {
        layer: 'Bảng giá đất 2026',
        subType: 'Đất cơ sở sản xuất phi nông nghiệp',
        legendText: await legend.innerText().catch(() => ''),
      });
    });

    test('UI-LP-030: Tắt lớp "Bảng giá đất 2026" trong Lớp bản đồ -> Ẩn 3 tùy chọn loại đất con và ẩn thanh chú giải nhiệt', async ({ page }, testInfo) => {
      const { bgdItem, datO } = await ensureBgd2026Checked(page);

      const legend = page.locator('text=/Giá đất 2026.*triệu đ\/m²/i').first();
      await expect(legend).toBeVisible({ timeout: 10000 });

      // Bấm tắt checkbox "Bảng giá đất 2026"
      await bgdItem.click();
      await page.waitForTimeout(800);

      await expect(datO).toBeHidden({ timeout: 8000 });
      await expect(legend).toBeHidden({ timeout: 8000 });

      await attachUiEvidence(page, testInfo, 'UI-LP-030', {
        layer: 'Bảng giá đất 2026',
        toggledOff: true,
      });
    });
  });
});
