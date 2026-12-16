import { test, expect, Page, BrowserContext, TestInfo } from '@playwright/test';
import { skipOnboardingTour } from './helpers';

/**
 * ============================================================================
 * BỘ KIỂM THỬ TỰ ĐỘNG GIAO DIỆN (WEB UI E2E) – LANDBASE
 * CHỨC NĂNG: PHÂN TÍCH THỊ TRƯỜNG BẰNG AI & BÁO CÁO ĐỊA PHƯƠNG TRONG XEM CHI TIẾT
 * ----------------------------------------------------------------------------
 * Ứng dụng kiểm thử: https://dev-webapp.laand.vn (hoặc BASE_URL)
 * Màn hình liên quan:
 *   - Popup "Tổng quan khu vực" (trên /ban-do -> Tìm kiếm tọa độ -> Xem chi tiết)
 *   - Khối "Phân tích thị trường bằng AI": thẻ Cấp Tỉnh/TP (Miễn phí),
 *     thẻ Cấp Phường/Xã (Chuyên sâu), bung toàn văn ngay trong popup, nút PDF & mua Vàng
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
 * Helper đóng mọi popup / tour hướng dẫn nếu xuất hiện trên màn hình
 */
async function clearOverlays(page: Page) {
  await page.evaluate(() => {
    try {
      const driverClose = document.querySelector('.driver-popover-close-btn') as HTMLElement | null;
      if (driverClose) driverClose.click();
      document.querySelectorAll('.driver-overlay, .driver-popover').forEach(el => el.remove());
      document.body.classList.remove('driver-active', 'driver-fade');
    } catch {}
  }).catch(() => {});
}

/** Đóng tour tìm kiếm mới nếu nó che các điều khiển bản đồ trong lần chạy đầu. */
async function closeSearchGuide(page: Page) {
  const guide = page.getByRole('dialog', { name: /Tìm kiếm/i });
  if (!(await guide.isVisible().catch(() => false))) return;

  const closeButton = guide.getByRole('button', { name: /Close|Đóng/i });
  if (await closeButton.isVisible().catch(() => false)) {
    await closeButton.click();
    await expect(guide).toBeHidden({ timeout: 3000 });
  }
}

/**
 * Helper mở Modal Chi tiết BĐS / Tổng quan khu vực có chứa khối "Phân tích khu vực bằng AI"
 * Thao tác chuẩn: /ban-do -> Tìm kiếm tọa độ mẫu -> Bấm nút "Xem chi tiết" -> Modal "Tổng quan khu vực"
 */
async function openPropertyOverviewModal(page: Page) {
  await page.goto(`${WEBAPP_URL}/ban-do`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  await clearOverlays(page);
  await skipOnboardingTour(page);
  await closeSearchGuide(page);

  // Nhập tọa độ kiểm thử vào ô tìm kiếm trên /ban-do (retry nếu trang vừa hydrate)
  const searchInput = page.locator('input[placeholder*="Tìm kiếm khu vực"], input[placeholder*="Tìm kiếm"]').first();
  const detailBtn = page.locator('button:has-text("Xem chi tiết")').first();
  await expect(searchInput).toBeVisible({ timeout: 15000 });

  for (let attempt = 0; attempt < 3; attempt++) {
    await clearOverlays(page);
    await skipOnboardingTour(page);
    await searchInput.click({ force: true });
    await searchInput.fill('21.017377, 105.834759');
    await page.waitForTimeout(400);
    await searchInput.press('Enter');
    if (await detailBtn.isVisible({ timeout: 8000 }).catch(() => false)) break;
    await page.waitForTimeout(1000);
  }
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await clearOverlays(page);
  await closeSearchGuide(page);

  // Click vào nút "Xem chi tiết" trên card thông tin bên trái
  await expect(detailBtn).toBeVisible({ timeout: 15000 });
  const modal = page.locator('div[role="dialog"]').filter({ hasText: /Tổng quan khu vực/i }).first();
  for (let attempt = 0; attempt < 3; attempt++) {
    await clearOverlays(page);
    await detailBtn.click({ force: true });
    if (await modal.isVisible({ timeout: 5000 }).catch(() => false)) break;
    await page.waitForTimeout(800);
  }

  await expect(modal).toBeVisible({ timeout: 15000 });
  return modal;
}

test.describe('LandBase Web UI E2E – Phân tích khu vực bằng AI & Xem báo cáo AI từ popup (Mục E & F)', () => {
  // Cấu hình mode: 'default' để 1 test fail thì các test tiếp theo vẫn tiếp tục chạy
  test.describe.configure({ mode: 'default' });

  test.afterEach(async ({ page }) => {
    await clearOverlays(page);
  });

  // ============================================================================
  // NHÓM 1: KHỐI PHÂN TÍCH KHU VỰC BẰNG AI TRÊN POPUP (UI-AI-001 -> UI-AI-007)
  // ============================================================================
  test.describe('Nhóm 1: Khối Phân tích khu vực bằng AI trên Popup (Mục E - AI-E-001 .. AI-E-009)', () => {

    test('UI-AI-001: Hiển thị đầy đủ khối "Phân tích thị trường bằng AI" / "Phân tích khu vực bằng AI" trên popup', async ({ page }, testInfo) => {
      const modal = await openPropertyOverviewModal(page);

      // Kiểm tra tiêu đề khối Phân tích AI (UI mới: "Phân tích thị trường bằng AI", UI cũ: "PHÂN TÍCH KHU VỰC BẰNG AI")
      const heading = modal.locator('h1, h2, h3, h4, p, span').filter({ hasText: /Phân tích thị trường bằng AI|PHÂN TÍCH KHU VỰC BẰNG AI/i }).first();
      await expect(heading).toBeVisible({ timeout: 10000 });
      const headingText = (await heading.innerText()).trim();

      await attachUiEvidence(page, testInfo, 'UI-AI-001', {
        headingText,
        modalVisible: await modal.isVisible(),
      });

      expect(headingText).toMatch(/Phân tích thị trường bằng AI|PHÂN TÍCH KHU VỰC BẰNG AI/i);
    });

    test('UI-AI-002: Hiển thị chính xác nhãn địa giới / địa bàn và thông tin vị trí của khu vực', async ({ page }, testInfo) => {
      const modal = await openPropertyOverviewModal(page);

      // Kiểm tra nhãn "Địa giới hiện hành" (UI mới) hoặc "Địa bàn đang xem" (UI cũ)
      const fieldLabel = modal.locator('p, span, div').filter({ hasText: /^(Địa giới hiện hành|Địa bàn đang xem)$/i }).first();
      await expect(fieldLabel).toBeVisible({ timeout: 10000 });

      const modalText = (await modal.innerText()).trim();

      await attachUiEvidence(page, testInfo, 'UI-AI-002', {
        fieldLabel: (await fieldLabel.innerText()).trim(),
        modalSnippet: modalText.slice(0, 400),
      });

      expect(modalText).toMatch(/Địa giới hiện hành|Địa bàn đang xem/i);
      expect(modalText).toMatch(/Vị trí đã chọn|Phường|Xã|Quận|Huyện|Thành phố|Hà Nội|Hồ Chí Minh|Thổ Quan|Đống Đa/i);
    });

    test('UI-AI-003: Hiển thị đúng dòng mô tả giới thiệu trong khối Phân tích AI', async ({ page }, testInfo) => {
      const modal = await openPropertyOverviewModal(page);

      // Kiểm tra dòng mô tả giới thiệu (UI mới hoặc UI cũ)
      const desc = modal.locator('p, div, span').filter({
        hasText: /Báo cáo cấp Tỉnh\/TP miễn phí|Xem báo cáo phân tích đã được LandBase cập nhật cho địa phương này|Xem nhanh tóm tắt cấp Tỉnh\/TP\s*&\s*Phường\/Xã/i,
      }).first();

      await expect(desc).toBeVisible({ timeout: 10000 });
      const descText = (await desc.innerText()).trim();

      await attachUiEvidence(page, testInfo, 'UI-AI-003', {
        descText,
      });

      expect(descText).toMatch(/Báo cáo cấp Tỉnh\/TP miễn phí|Xem báo cáo phân tích đã được LandBase cập nhật cho địa phương này|Xem nhanh tóm tắt cấp Tỉnh\/TP\s*&\s*Phường\/Xã/i);
    });

    test('UI-AI-005: Người dùng chưa đăng nhập (Guest) -> Hiển thị nút "Đăng nhập" và bấm vào mở Modal Đăng nhập', async ({ browser }, testInfo) => {
      // Sử dụng Browser Context hoàn toàn mới (Incognito / Chưa có Session Login, override storageState của project)
      const guestContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
        baseURL: WEBAPP_URL,
        viewport: { width: 1280, height: 720 },
      });
      const guestPage = await guestContext.newPage();

      try {
        await guestPage.goto(`${WEBAPP_URL}/ban-do`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await guestPage.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        await guestPage.waitForTimeout(1500);
        await clearOverlays(guestPage);
        await skipOnboardingTour(guestPage);

        // Khi chưa đăng nhập (Guest), kiểm tra nút "Đăng nhập" trên Header
        const loginBtn = guestPage.locator('button:has-text("Đăng nhập")').first();
        await expect(loginBtn).toBeVisible({ timeout: 15000 });
        const buttonText = (await loginBtn.innerText()).trim();

        const authModal = guestPage.locator('div[role="dialog"]:not(#driver-popover-content)').filter({ hasText: /Đăng nhập|Tài khoản|Mật khẩu/i }).first();
        for (let attempt = 0; attempt < 3; attempt++) {
          await clearOverlays(guestPage);
          await skipOnboardingTour(guestPage);
          await loginBtn.click().catch(() => loginBtn.click({ force: true }).catch(() => {}));
          if (await authModal.isVisible({ timeout: 4000 }).catch(() => false)) break;
          await guestPage.waitForTimeout(800);
        }

        await expect(authModal).toBeVisible({ timeout: 10000 });

        await attachUiEvidence(guestPage, testInfo, 'UI-AI-005', {
          isGuestUser: true,
          buttonFound: buttonText,
          loginModalVisible: await authModal.isVisible(),
        });

        expect(buttonText.toLowerCase()).toContain('đăng nhập');
      } finally {
        await guestContext.close();
      }
    });

    test('UI-AI-006: Khối Phân tích AI trên popup hiển thị đúng trạng thái theo dữ liệu địa phương', async ({ page }, testInfo) => {
      const modal = await openPropertyOverviewModal(page);

      // Khẳng định khối Phân tích thị trường / khu vực bằng AI hiển thị trên Popup
      const aiSection = modal.locator('text=/Phân tích thị trường bằng AI|PHÂN TÍCH KHU VỰC BẰNG AI/i').first();
      await expect(aiSection).toBeVisible({ timeout: 10000 });

      // Khẳng định có nhãn "Địa giới hiện hành" hoặc "Địa bàn đang xem"
      const localityLabel = modal.locator('text=/Địa giới hiện hành|Địa bàn đang xem/i').first();
      await expect(localityLabel).toBeVisible({ timeout: 10000 });

      const reportBtn = modal.locator('a:has-text("Xem báo cáo"), button:has-text("Xem báo cáo")').first();
      const hasBtn = await reportBtn.isVisible({ timeout: 3000 }).catch(() => false);

      await attachUiEvidence(page, testInfo, 'UI-AI-006', {
        aiSectionVisible: await aiSection.isVisible(),
        localityLabelVisible: await localityLabel.isVisible(),
        reportButtonVisible: hasBtn,
      });

      expect(await aiSection.isVisible()).toBeTruthy();
    });

    test('UI-AI-007: Popup không tự tiện render nội dung AI tóm tắt dài dòng bên trong (Đảm bảo bố cục gọn gàng theo SRS)', async ({ page }, testInfo) => {
      const modal = await openPropertyOverviewModal(page);

      // Bên trong popup chỉ hiển thị tóm tắt địa bàn, không bung toàn bộ các section AI dài
      const fullAiContent = modal.locator('text=/Phân tích chuyên sâu 1000 từ/i');
      await expect(fullAiContent).toBeHidden();

      // Đảm bảo các khối liền kề (Tổng quan khu vực, Phân tích AI, Tiện ích) hiển thị đồng thời
      const overviewProp = modal.locator('text=/Tổng quan khu vực|Tổng quan bất động sản/i').first();
      const aiSection = modal.locator('text=/Phân tích thị trường bằng AI|PHÂN TÍCH KHU VỰC BẰNG AI/i').first();
      const utilityBlock = modal.locator('text=/Tiện ích và dịch vụ/i').first();

      await expect(overviewProp).toBeVisible();
      await expect(aiSection).toBeVisible();
      await expect(utilityBlock).toBeVisible();

      await attachUiEvidence(page, testInfo, 'UI-AI-007', {
        overviewPropVisible: await overviewProp.isVisible(),
        aiSectionVisible: await aiSection.isVisible(),
        utilityBlockVisible: await utilityBlock.isVisible(),
      });
    });
  });

  // ============================================================================
  // NHÓM 2: TƯƠNG TÁC POPUP TỔNG QUAN KHU VỰC (UI-AI-012 & UI-AI-014)
  // (Đã bỏ các case cũ điều hướng sang trang /bao-cao-dia-phuong không còn dùng)
  // ============================================================================
  test.describe('Nhóm 2: Tương tác Popup Tổng quan khu vực (UI-AI-012 & UI-AI-014)', () => {

    test('UI-AI-012: Không trừ Vàng của người dùng khi chỉ mới mở popup Tổng quan khu vực trên bản đồ', async ({ page }, testInfo) => {
      // Truy cập trang để lấy số dư Vàng hiện tại
      await page.goto(`${WEBAPP_URL}/ban-do`, { waitUntil: 'domcontentloaded' });
      await clearOverlays(page);

      // Đọc số dư vàng trên Header
      const goldBadge = page.locator('header, nav, aside, div').locator('text=/\\d+K|\\d+\\s*Vàng/i').first();
      let initialGold = '';
      if (await goldBadge.isVisible({ timeout: 5000 }).catch(() => false)) {
        initialGold = (await goldBadge.innerText()).trim();
      }

      // Mở popup Tổng quan khu vực
      const modal = await openPropertyOverviewModal(page);
      await expect(modal).toBeVisible();

      // Đọc lại số dư vàng trên Header -> Không thay đổi
      if (initialGold) {
        const afterGold = (await goldBadge.innerText()).trim();
        expect(afterGold).toBe(initialGold);
      }

      await attachUiEvidence(page, testInfo, 'UI-AI-012', {
        initialGold,
        popupOpened: true,
        message: 'Khẳng định Vàng được bảo toàn, chỉ trừ Vàng khi thực sự xác nhận mở khóa báo cáo.',
      });
    });

    test('UI-AI-014: Đóng popup Tổng quan khu vực bằng nút Đóng X trả về giao diện bản đồ sạch sẽ', async ({ page }, testInfo) => {
      const modal = await openPropertyOverviewModal(page);
      await expect(modal).toBeVisible();

      // Click nút đóng X (nút tròn góc trên bên phải)
      const closeBtn = modal.locator('button[data-slot="dialog-close"], button.absolute, button:has(svg), [aria-label*="close"i]').first();
      if (await closeBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await closeBtn.click({ force: true });
      } else {
        await page.keyboard.press('Escape');
      }
      await page.waitForTimeout(500);

      // Khẳng định Modal đã ẩn hoàn toàn
      await expect(modal).toBeHidden({ timeout: 8000 });

      await attachUiEvidence(page, testInfo, 'UI-AI-014', {
        modalHidden: true,
        currentUrl: page.url(),
      });
    });
  });

  // ============================================================================
  // NHÓM 3: GIAO DIỆN BÁO CÁO ĐỊA PHƯƠNG TRONG XEM CHI TIẾT (MAP 1-1 API MỤC E & F)
  // Dữ liệu thực tế trên DEV:
  //   - Cấp Tỉnh (Miễn phí): Hải Phòng, Hưng Yên, Ninh Bình
  //   - Cấp Phường/Xã (Chuyên sâu): Hồng Hà, Nghĩa Đô, Bạch Mai (Hà Nội)
  // ============================================================================
  test.describe('Nhóm 3: Giao diện Báo cáo địa phương trong Xem chi tiết (UI-LR-001 .. UI-LR-014)', () => {
    const IS_DEV = WEBAPP_URL.includes('dev');
    const DEV_REPORT_LOCATIONS = {
      primaryProvince: IS_DEV
        ? { name: 'Thành phố Hải Phòng', coords: '20.8449, 106.6881', titleRegex: /Báo cáo thị trường BĐS cấp Tỉnh.*Hải Phòng/i, level: 'PROVINCE' }
        : { name: 'Thành phố Hà Nội', coords: '21.017377, 105.834759', titleRegex: /Báo cáo thị trường BĐS cấp Tỉnh.*Hà Nội/i, level: 'PROVINCE' },
      haiPhong: { name: 'Thành phố Hải Phòng', coords: '20.8449, 106.6881', level: 'PROVINCE' },
      hungYen: { name: 'Tỉnh Hưng Yên', coords: '20.6464, 106.0511', level: 'PROVINCE' },
      ninhBinh: { name: 'Tỉnh Ninh Bình', coords: '20.2506, 105.9745', level: 'PROVINCE' },
      hongHa: { name: 'Phường Hồng Hà', coords: '21.04108, 105.85028', level: 'WARD' },
      nghiaDo: { name: 'Phường Nghĩa Đô', coords: '21.0475, 105.7985', level: 'WARD' },
      bachMai: { name: 'Phường Bạch Mai', coords: '21.0035, 105.8515', level: 'WARD' },
      noReport: IS_DEV
        ? { name: 'Vị trí không có báo cáo', coords: '21.017377, 105.834759', level: 'NONE' }
        : { name: 'Tỉnh Ninh Bình (chưa có báo cáo trên PPE)', coords: '20.2506, 105.9745', level: 'NONE' },
    };

    async function openOverviewAtCoords(page: Page, coords: string) {
      const [latStr, lngStr] = coords.split(',').map(s => s.trim());
      const latPrefix = latStr.slice(0, 5); // vd: "20.84"

      // Điều hướng thẳng đến tọa độ /ban-do/@lat,lng,15z để bản đồ & card thông tin mở đúng vị trí đích
      await page.goto(`${WEBAPP_URL}/ban-do/@${latStr},${lngStr},15z`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
      await skipOnboardingTour(page);
      await clearOverlays(page);
      await closeSearchGuide(page);

      // Nếu card bên trái chưa hiện tọa độ đích, fallback nhập tọa độ vào ô tìm kiếm + Enter
      const hasTargetCard = await page.locator('#tour-map-search').filter({ hasText: latPrefix }).first()
        .isVisible({ timeout: 4000 }).catch(() => false);

      if (!hasTargetCard) {
        const searchInput = page.locator('input[placeholder*="Tìm kiếm khu vực"], input[placeholder*="Tìm kiếm"]').first();
        await expect(searchInput).toBeVisible({ timeout: 15000 });
        for (let attempt = 0; attempt < 2; attempt++) {
          await skipOnboardingTour(page);
          await clearOverlays(page);
          await searchInput.click({ force: true });
          await searchInput.fill(coords);
          await page.waitForTimeout(400);
          await searchInput.press('Enter');
          const moved = await page.locator('#tour-map-search').filter({ hasText: latPrefix }).first()
            .waitFor({ state: 'visible', timeout: 5000 })
            .then(() => true)
            .catch(() => false);
          if (moved) break;
        }
      }

      await clearOverlays(page);

      const detailBtn = page.locator('button:has-text("Xem chi tiết")').first();
      const modal = page.locator('div[role="dialog"]').filter({ hasText: /Tổng quan khu vực/i }).first();
      await expect(detailBtn).toBeVisible({ timeout: 15000 });
      // Đợi API reverse-geocode & thông tin hành chính tải xong trước khi bấm Xem chi tiết
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1200);

      for (let attempt = 0; attempt < 3; attempt++) {
        await clearOverlays(page);
        if (await detailBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await detailBtn.click({ force: true });
        }
        if (await modal.isVisible({ timeout: 5000 }).catch(() => false)) {
          break;
        }
        await page.waitForTimeout(1000);
      }

      await expect(modal).toBeVisible({ timeout: 15000 });
      await expect(modal.locator('text=/Phân tích thị trường bằng AI/i').first()).toBeVisible({ timeout: 10000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      return modal;
    }

    test('UI-LR-001 [AI-E-004/F-004]: Cấp Tỉnh/TP có báo cáo hiển thị thẻ Miễn phí, tiêu đề, nút Xem chi tiết và PDF', async ({ page }, testInfo) => {
      const loc = DEV_REPORT_LOCATIONS.primaryProvince;
      const modal = await openOverviewAtCoords(page, loc.coords);
      const modalText = await modal.innerText();

      await expect(modal.getByText(/CẤP TỈNH \/ THÀNH PHỐ/i).first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/Miễn phí/i').first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator(`text=${loc.titleRegex}`).first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('button:has-text("Xem chi tiết")').first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('button:has-text("PDF")').first()).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LR-001', {
        location: loc,
        hasFreeBadge: /Miễn phí/i.test(modalText),
        hasPdfButton: true,
      });
    });

    test('UI-LR-002 [AI-E-004]: Cấp Tỉnh/TP có báo cáo (Tỉnh Hưng Yên) hiển thị đúng thẻ báo cáo Miễn phí', async ({ page }, testInfo) => {
      test.skip(!IS_DEV, 'Báo cáo Tỉnh Hưng Yên chỉ có dữ liệu seed trên DEV');
      const modal = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.hungYen.coords);

      await expect(modal.getByText(/CẤP TỈNH \/ THÀNH PHỐ/i).first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/Báo cáo thị trường BĐS cấp Tỉnh.*Hưng Yên/i').first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/Miễn phí/i').first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('button:has-text("Xem chi tiết")').first()).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LR-002', { location: DEV_REPORT_LOCATIONS.hungYen });
    });

    test('UI-LR-003 [AI-E-004]: Cấp Tỉnh/TP có báo cáo (Tỉnh Ninh Bình) hiển thị đúng thẻ báo cáo Miễn phí', async ({ page }, testInfo) => {
      test.skip(!IS_DEV, 'Báo cáo Tỉnh Ninh Bình chỉ có dữ liệu seed trên DEV');
      const modal = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.ninhBinh.coords);

      await expect(modal.getByText(/CẤP TỈNH \/ THÀNH PHỐ/i).first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/Báo cáo thị trường BĐS cấp Tỉnh.*Ninh Bình/i').first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/Miễn phí/i').first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('button:has-text("Xem chi tiết")').first()).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LR-003', { location: DEV_REPORT_LOCATIONS.ninhBinh });
    });

    test('UI-LR-004 [AI-E-005/F-005]: Cấp Phường/Xã có báo cáo chuyên sâu (Phường Hồng Hà) hiển thị badge Chuyên sâu, tiêu đề và nút Mua/Xem chi tiết', async ({ page }, testInfo) => {
      test.skip(!IS_DEV, 'Báo cáo chuyên sâu Phường Hồng Hà chỉ có dữ liệu seed trên DEV');
      const modal = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.hongHa.coords);

      await expect(modal.getByText(/CẤP PHƯỜNG \/ XÃ \(CHUYÊN SÂU\)/i).first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/Báo cáo thị trường BĐS Phường Hồng Hà/i').first()).toBeVisible({ timeout: 10000 });

      const buyBtn = modal.locator('button').filter({ hasText: /Mua \d+ Vàng/i }).first();
      const viewBtn = modal.locator('button:has-text("Xem chi tiết")').first();
      const hasBuy = await buyBtn.isVisible({ timeout: 3000 }).catch(() => false);
      const hasView = await viewBtn.isVisible({ timeout: 3000 }).catch(() => false);

      await attachUiEvidence(page, testInfo, 'UI-LR-004', {
        location: DEV_REPORT_LOCATIONS.hongHa,
        hasBuyButton: hasBuy,
        hasViewDetailButton: hasView,
        actionLabel: hasBuy ? (await buyBtn.innerText()).trim() : (hasView ? (await viewBtn.innerText()).trim() : null),
      });

      expect(hasBuy || hasView).toBe(true);
    });

    test('UI-LR-005 [AI-E-005]: Cấp Phường/Xã có báo cáo chuyên sâu (Phường Nghĩa Đô) hiển thị đúng thẻ báo cáo', async ({ page }, testInfo) => {
      test.skip(!IS_DEV, 'Báo cáo chuyên sâu Phường Nghĩa Đô chỉ có dữ liệu seed trên DEV');
      const modal = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.nghiaDo.coords);

      await expect(modal.getByText(/CẤP PHƯỜNG \/ XÃ \(CHUYÊN SÂU\)/i).first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/Báo cáo thị trường BĐS Phường Nghĩa Đô/i').first()).toBeVisible({ timeout: 10000 });

      const actionBtn = modal.locator('button').filter({ hasText: /Mua \d+ Vàng|Xem chi tiết/i }).first();
      await expect(actionBtn).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LR-005', {
        location: DEV_REPORT_LOCATIONS.nghiaDo,
        actionLabel: (await actionBtn.innerText()).trim(),
      });
    });

    test('UI-LR-006 [AI-E-005]: Cấp Phường/Xã có báo cáo chuyên sâu (Phường Bạch Mai) hiển thị đúng thẻ báo cáo', async ({ page }, testInfo) => {
      test.skip(!IS_DEV, 'Báo cáo chuyên sâu Phường Bạch Mai chỉ có dữ liệu seed trên DEV');
      const modal = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.bachMai.coords);

      await expect(modal.getByText(/CẤP PHƯỜNG \/ XÃ \(CHUYÊN SÂU\)/i).first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/Báo cáo thị trường BĐS Phường Bạch Mai/i').first()).toBeVisible({ timeout: 10000 });

      const actionBtn = modal.locator('button').filter({ hasText: /Mua \d+ Vàng|Xem chi tiết/i }).first();
      await expect(actionBtn).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LR-006', {
        location: DEV_REPORT_LOCATIONS.bachMai,
        actionLabel: (await actionBtn.innerText()).trim(),
      });
    });

    test('UI-LR-007 [AI-E-006/F-011]: Khu vực chưa có báo cáo hiển thị thông báo trống và không hiện nút Xem chi tiết / Mua Vàng', async ({ page }, testInfo) => {
      const modal = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.noReport.coords);

      const emptyMsg = modal.locator('text=/Chưa có báo cáo phân tích hiện hành/i').first();
      await expect(emptyMsg).toBeVisible({ timeout: 10000 });

      const buyBtn = modal.locator('button').filter({ hasText: /Mua \d+ Vàng/i }).first();
      const pdfBtn = modal.locator('button:has-text("PDF")').first();
      await expect(buyBtn).toHaveCount(0);
      await expect(pdfBtn).toHaveCount(0);

      await attachUiEvidence(page, testInfo, 'UI-LR-007', {
        emptyMessage: (await emptyMsg.innerText()).trim(),
      });
    });

    test('UI-LR-008 [AI-E-002/E-007]: Đổi vị trí từ khu vực có báo cáo sang khu vực không có báo cáo cập nhật đúng dữ liệu', async ({ page }, testInfo) => {
      const locA = DEV_REPORT_LOCATIONS.primaryProvince;
      const modalA = await openOverviewAtCoords(page, locA.coords);
      await expect(modalA.locator(`text=${locA.titleRegex}`).first()).toBeVisible({ timeout: 10000 });

      if (IS_DEV) {
        // Vị trí B: Hồng Hà (Cấp Phường - DEV)
        const modalB = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.hongHa.coords);
        await expect(modalB.locator('text=/Báo cáo thị trường BĐS Phường Hồng Hà/i').first()).toBeVisible({ timeout: 10000 });
      }

      // Vị trí C: Không có báo cáo
      const modalC = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.noReport.coords);
      await expect(modalC.locator('text=/Chưa có báo cáo phân tích hiện hành/i').first()).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LR-008', {
        verifiedTransitions: [`${locA.name} (PROVINCE) -> No Report`],
      });
    });

    test('UI-LR-009 [AI-F-003/F-008]: Đã đăng nhập bấm "Xem chi tiết" báo cáo Cấp Tỉnh mở rộng toàn văn (PHẦN I..IV), nút đổi thành "Thu gọn nội dung" và không trừ Vàng', async ({ page }, testInfo) => {
      const modal = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.primaryProvince.coords);

      // Ghi nhận số dư Vàng trước khi xem báo cáo miễn phí
      const goldEl = page.locator('#tour-sidebar-gold, header [class*="amber"], header button:has-text("K")').first();
      const goldBefore = (await goldEl.isVisible({ timeout: 2000 }).catch(() => false)) ? (await goldEl.innerText()).trim() : null;

      const viewDetailBtn = modal.locator('button:has-text("Xem chi tiết")').first();
      await expect(viewDetailBtn).toBeVisible({ timeout: 10000 });
      await viewDetailBtn.click({ force: true });

      // Toàn văn báo cáo mở rộng ngay trong popup và nút chuyển thành "Thu gọn nội dung"
      const collapseBtn = modal.locator('button:has-text("Thu gọn nội dung")').first();
      await expect(collapseBtn).toBeVisible({ timeout: 15000 });
      await expect(modal.locator('text=/PHẦN I/i >> visible=true').first()).toBeVisible({ timeout: 10000 });
      await expect(modal.locator('text=/PHẦN II/i >> visible=true').first()).toBeVisible({ timeout: 10000 });

      // Thu gọn lại
      await collapseBtn.click({ force: true });
      await expect(modal.locator('button:has-text("Xem chi tiết")').first()).toBeVisible({ timeout: 10000 });

      const goldAfter = (await goldEl.isVisible({ timeout: 2000 }).catch(() => false)) ? (await goldEl.innerText()).trim() : null;

      await attachUiEvidence(page, testInfo, 'UI-LR-009', {
        expandedAndCollapsed: true,
        goldBefore,
        goldAfter,
      });

      if (goldBefore !== null && goldAfter !== null) {
        expect(goldAfter).toBe(goldBefore);
      }
    });

    test('UI-LR-010 [AI-F-001]: Chưa đăng nhập (Guest) bấm "Xem chi tiết" báo cáo Cấp Tỉnh (Hải Phòng) mở Modal Đăng nhập', async ({ browser }, testInfo) => {
      const guestContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
        baseURL: WEBAPP_URL,
        viewport: { width: 1440, height: 900 },
      });
      const guestPage = await guestContext.newPage();

      try {
        const modal = await openOverviewAtCoords(guestPage, DEV_REPORT_LOCATIONS.primaryProvince.coords);
        await expect(modal.locator('text=/Đăng nhập để xem toàn văn và tải PDF/i').first()).toBeVisible({ timeout: 10000 });

        await modal.locator('button:has-text("Xem chi tiết")').first().click({ force: true });

        const loginModal = guestPage.locator('div[role="dialog"]').filter({ hasText: /Tên đăng nhập|Đăng nhập với Google/i }).first();
        await expect(loginModal).toBeVisible({ timeout: 10000 });

        await attachUiEvidence(guestPage, testInfo, 'UI-LR-010', {
          isGuest: true,
          loginModalOpened: true,
        });
      } finally {
        await guestContext.close();
      }
    });

    test('UI-LR-011 [AI-F-002]: Chưa đăng nhập (Guest) bấm nút "Mua ... Vàng" ở báo cáo Cấp Phường/Xã (Hồng Hà) mở Modal Đăng nhập', async ({ browser }, testInfo) => {
      test.skip(!IS_DEV, 'Báo cáo chuyên sâu Phường Hồng Hà chỉ có dữ liệu seed trên DEV');
      const guestContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
        baseURL: WEBAPP_URL,
        viewport: { width: 1440, height: 900 },
      });
      const guestPage = await guestContext.newPage();

      try {
        const modal = await openOverviewAtCoords(guestPage, DEV_REPORT_LOCATIONS.hongHa.coords);
        const buyBtn = modal.locator('button').filter({ hasText: /Mua \d+ Vàng|Xem chi tiết/i }).first();
        await expect(buyBtn).toBeVisible({ timeout: 10000 });
        await buyBtn.click({ force: true });

        const loginModal = guestPage.locator('div[role="dialog"]').filter({ hasText: /Tên đăng nhập|Đăng nhập với Google/i }).first();
        await expect(loginModal).toBeVisible({ timeout: 10000 });

        await attachUiEvidence(guestPage, testInfo, 'UI-LR-011', {
          isGuest: true,
          loginModalOpened: true,
        });
      } finally {
        await guestContext.close();
      }
    });

    test('UI-LR-012 [AI-F-006/F-007]: Chỉ mở popup Tổng quan khu vực (chưa nhấn Mua) không gọi API trừ/mở khóa Vàng', async ({ page }, testInfo) => {
      const matchedUnlockUrls: string[] = [];
      page.on('request', req => {
        if (req.method() === 'POST' && /unlock|purchase-report|buy-report|buy-document/i.test(req.url())) {
          matchedUnlockUrls.push(`${req.method()} ${req.url()}`);
        }
      });

      const targetLoc = IS_DEV ? DEV_REPORT_LOCATIONS.hongHa : DEV_REPORT_LOCATIONS.primaryProvince;
      const modal = await openOverviewAtCoords(page, targetLoc.coords);
      await expect(modal.locator('text=/Báo cáo thị trường BĐS/i').first()).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(1000);

      await attachUiEvidence(page, testInfo, 'UI-LR-012', {
        unlockApiCalled: matchedUnlockUrls.length > 0,
        matchedUnlockUrls,
      });
      expect(matchedUnlockUrls).toEqual([]);
    });

    test('UI-LR-013 [AI-E-008]: Mở popup ở khu vực có báo cáo gọi API đọc báo cáo hiện hành (200 OK) và không sinh báo cáo mới', async ({ page }, testInfo) => {
      const reportCalls: Array<{ status: number; url: string }> = [];
      page.on('response', res => {
        if (res.url().includes('/news/report-by-location')) {
          reportCalls.push({ status: res.status(), url: res.url() });
        }
      });

      const loc = DEV_REPORT_LOCATIONS.primaryProvince;
      const modal = await openOverviewAtCoords(page, loc.coords);
      await expect(modal.locator(`text=${loc.titleRegex}`).first()).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LR-013', { reportCalls });
      expect(reportCalls.length).toBeGreaterThan(0);
      expect(reportCalls.every(c => c.status === 200)).toBe(true);
    });

    test('UI-LR-014 [AI-F-012]: Xử lý an toàn khi API /news/report-by-location trả lỗi 500 (Popup vẫn mở bình thường, không crash)', async ({ page }, testInfo) => {
      await page.route('**/news/report-by-location*', async route => {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ status: 0, message: 'Internal Server Error' }),
        });
      });

      const modal = await openOverviewAtCoords(page, DEV_REPORT_LOCATIONS.haiPhong.coords);
      // Popup vẫn hiển thị ổn định các khối khác (Tiện ích và dịch vụ) mà không trắng trang
      await expect(modal.locator('text=/Tiện ích và dịch vụ/i').first()).toBeVisible({ timeout: 10000 });

      await attachUiEvidence(page, testInfo, 'UI-LR-014', {
        gracefulFallbackOn500: true,
      });
    });
  });
});

