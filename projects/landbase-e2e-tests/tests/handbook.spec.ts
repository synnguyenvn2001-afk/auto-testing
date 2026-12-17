import { test, expect, Page } from '@playwright/test';
import { skipOnboardingTour } from './helpers';

const BASE_URL = process.env.BASE_URL || process.env.WEBAPP_BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';

async function openHandbookPage(page: Page) {
  await page.goto(`${BASE_URL}/cam-nang`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  await skipOnboardingTour(page);
}

async function openDocumentsPage(page: Page) {
  const docUrl = `${BASE_URL}/tai-lieu`;
  try {
    await page.goto(docUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
  } catch {
    await page.waitForTimeout(1500);
    await page.goto(docUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  }
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  await skipOnboardingTour(page);
}

test.describe('Kiểm thử Cẩm nang & Tài liệu BĐS (Handbook & Resources)', () => {
  // ============================================================================
  // NHÓM 1: CẨM NANG ĐẦU TƯ BĐS (/cam-nang)
  // ============================================================================
  test.describe('Nhóm 1: Cẩm nang đầu tư BĐS (/cam-nang)', () => {
    test('CN-001: Tải trang Cẩm nang -> Hiển thị tiêu đề, ô tìm kiếm và danh sách bài viết', async ({ page }) => {
      await openHandbookPage(page);

      const heading = page.getByRole('heading', { name: /Cẩm nang đầu tư BĐS/i });
      await expect(heading).toBeVisible({ timeout: 15000 });

      const searchInput = page.locator('input[placeholder*="từ khoá" i], input[placeholder*="Tìm" i]').first();
      await expect(searchInput).toBeVisible({ timeout: 10000 });

      const articles = page.locator('main a[href^="/cam-nang/"]');
      await expect(articles.first()).toBeVisible({ timeout: 15000 });
      expect(await articles.count()).toBeGreaterThan(0);
    });

    test('CN-002: Tìm kiếm bài viết theo từ khóa hợp lệ và xóa từ khóa để khôi phục danh sách', async ({ page }) => {
      await openHandbookPage(page);

      const articles = page.locator('main a[href^="/cam-nang/"]');
      await expect(articles.first()).toBeVisible({ timeout: 15000 });

      const searchInput = page.locator('input[placeholder*="từ khoá" i], input[placeholder*="Tìm" i]').first();
      await searchInput.fill('bảng giá đất');
      await searchInput.press('Enter');
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);

      // Kiểm tra có kết quả khớp từ khóa
      const matchedCount = await articles.count();
      expect(matchedCount).toBeGreaterThan(0);
      const firstResultText = (await articles.first().innerText()).toLowerCase();
      expect(firstResultText).toMatch(/bảng giá đất|giá đất/i);

      // Xóa từ khóa và khôi phục danh sách ban đầu
      await searchInput.fill('');
      await searchInput.press('Enter');
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);
      expect(await articles.count()).toBeGreaterThan(0);
    });

    test('CN-003: Tìm kiếm với từ khóa không tồn tại -> Hiển thị trạng thái rỗng hoặc 0 bài viết', async ({ page }) => {
      await openHandbookPage(page);

      const searchInput = page.locator('input[placeholder*="từ khoá" i], input[placeholder*="Tìm" i]').first();
      await expect(searchInput).toBeVisible({ timeout: 10000 });
      await searchInput.fill('TuKhoaKhongTonTai99999XYZ');
      await searchInput.press('Enter');
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);

      const articlesCount = await page.locator('main a[href^="/cam-nang/"]').count();
      const emptyText = page.locator('text=/Không tìm thấy|Không có bài viết|Không có dữ liệu|Chưa có bài viết/i').first();
      const hasEmptyMsg = await emptyText.isVisible({ timeout: 3000 }).catch(() => false);

      expect(articlesCount === 0 || hasEmptyMsg).toBe(true);
    });

    test('CN-004: Phân trang danh sách Cẩm nang -> Chuyển sang trang 2 và quay lại trang 1 thành công', async ({ page }) => {
      await openHandbookPage(page);

      const pagination = page.getByRole('navigation', { name: /pagination/i });
      await expect(pagination).toBeVisible({ timeout: 15000 });

      const activePage = pagination.locator('a[aria-current="page"]');
      await expect(activePage).toHaveText('1');

      const firstTitlePage1 = (await page.locator('main a[href^="/cam-nang/"] h3, main a[href^="/cam-nang/"]').first().innerText()).trim();

      // Chuyển sang trang 2 (retry nếu click sớm lúc Next.js vừa hydrate hoặc có overlay bật muộn)
      const page2Link = pagination.getByRole('link', { name: '2', exact: true });
      await expect(page2Link).toBeVisible();
      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await page2Link.scrollIntoViewIfNeeded().catch(() => {});
        await page2Link.click({ force: true });
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        const current = (await pagination.locator('a[aria-current="page"]').innerText().catch(() => '')).trim();
        if (current === '2') break;
        await page.waitForTimeout(1000);
      }

      await expect(pagination.locator('a[aria-current="page"]')).toHaveText('2', { timeout: 10000 });
      await expect
        .poll(
          async () => (await page.locator('main a[href^="/cam-nang/"] h3, main a[href^="/cam-nang/"]').first().innerText().catch(() => '')).trim(),
          { timeout: 10000 }
        )
        .not.toBe(firstTitlePage1);

      // Quay lại trang 1
      const page1Link = pagination.getByRole('link', { name: '1', exact: true });
      for (let attempt = 0; attempt < 3; attempt++) {
        await page1Link.scrollIntoViewIfNeeded().catch(() => {});
        await page1Link.click({ force: true });
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        const current = (await pagination.locator('a[aria-current="page"]').innerText().catch(() => '')).trim();
        if (current === '1') break;
        await page.waitForTimeout(1000);
      }
      await expect(pagination.locator('a[aria-current="page"]')).toHaveText('1', { timeout: 10000 });
    });

    test('CN-005: Click vào bài viết Cẩm nang -> Mở trang chi tiết có tiêu đề và nội dung đầy đủ', async ({ page }) => {
      await openHandbookPage(page);

      const firstArticle = page.locator('main a[href^="/cam-nang/"]').first();
      await expect(firstArticle).toBeVisible({ timeout: 15000 });
      const expectedHref = await firstArticle.getAttribute('href');

      await firstArticle.click();
      await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
      await page.waitForTimeout(1500);

      expect(page.url()).toContain('/cam-nang/');
      if (expectedHref) {
        expect(page.url()).toContain(expectedHref);
      }

      const detailHeading = page.locator('main h1, main h2').first();
      await expect(detailHeading).toBeVisible({ timeout: 15000 });
      const bodyText = (await page.locator('main').first().innerText()).trim();
      expect(bodyText.length).toBeGreaterThan(150);
    });

    test('CN-006: Khách vãng lai (Guest chưa đăng nhập) có thể xem danh sách và mở chi tiết Cẩm nang', async ({ browser }) => {
      const guestContext = await browser.newContext({ storageState: undefined });
      const guestPage = await guestContext.newPage();
      await guestPage.setViewportSize({ width: 1440, height: 900 });

      try {
        await openHandbookPage(guestPage);
        await expect(guestPage.getByRole('heading', { name: /Cẩm nang đầu tư BĐS/i })).toBeVisible({ timeout: 15000 });

        const firstArticle = guestPage.locator('main a[href^="/cam-nang/"]').first();
        await expect(firstArticle).toBeVisible({ timeout: 15000 });
        await firstArticle.click();
        await guestPage.waitForURL(/\/cam-nang\/.+/, { timeout: 15000 });
        await guestPage.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});

        expect(guestPage.url()).toContain('/cam-nang/');
        await expect(guestPage.locator('main h1, main h2').first()).toBeVisible({ timeout: 15000 });
      } finally {
        await guestContext.close();
      }
    });
  });

  // ============================================================================
  // NHÓM 2: TÀI LIỆU BĐS (/tai-lieu)
  // ============================================================================
  test.describe('Nhóm 2: Tài liệu BĐS (/tai-lieu)', () => {
    test('TL-001: Tải trang Tài liệu BĐS -> Hiển thị tiêu đề, mục Video và mục Tài liệu chuyên gia', async ({ page }) => {
      await openDocumentsPage(page);

      const bannerHeading = page.getByRole('heading', { name: /Tài liệu BĐS/i });
      const videoHeading = page.getByRole('heading', { name: 'Video', exact: true });
      const expertDocsHeading = page.getByRole('heading', { name: 'Tài liệu chuyên gia', exact: true });

      await expect(bannerHeading).toBeVisible({ timeout: 15000 });
      await expect(videoHeading).toBeVisible({ timeout: 15000 });
      await expect(expertDocsHeading).toBeVisible({ timeout: 15000 });

      const videoCards = page.locator('main button').filter({ has: page.locator('h3') });
      await expect(videoCards.first()).toBeVisible({ timeout: 15000 });
      expect(await videoCards.count()).toBeGreaterThan(2);

      const expertDocumentCards = page.locator('main button[aria-label]').filter({ hasText: /Ebook|Báo cáo|chiến lược/i });
      await expect(expertDocumentCards.first()).toBeVisible({ timeout: 15000 });
      expect(await expertDocumentCards.count()).toBeGreaterThan(0);
    });

    test('TL-002: Tương tác Carousel mục Video -> Bấm Next slide mở khóa Previous slide và trượt danh sách', async ({ page }) => {
      await openDocumentsPage(page);

      const prevBtn = page.getByRole('button', { name: /Previous slide/i }).first();
      const nextBtn = page.getByRole('button', { name: /Next slide/i }).first();

      await expect(nextBtn).toBeVisible({ timeout: 15000 });
      await expect(nextBtn).toBeEnabled();
      await expect(prevBtn).toBeDisabled();

      // Bấm trượt sang phải (đóng tour nếu bật muộn che nút)
      await skipOnboardingTour(page);
      await nextBtn.click({ force: true });
      await page.waitForTimeout(700);
      await expect(prevBtn).toBeEnabled({ timeout: 8000 });

      // Bấm trượt ngược lại
      await skipOnboardingTour(page);
      await prevBtn.click({ force: true });
      await page.waitForTimeout(700);
      await expect(prevBtn).toBeDisabled({ timeout: 8000 });
    });

    test('TL-003: Phân trang mục Tài liệu chuyên gia -> Chuyển sang trang 2 cập nhật danh sách tài liệu mới', async ({ page }) => {
      await openDocumentsPage(page);

      const pagination = page.getByRole('navigation', { name: /pagination/i });
      await expect(pagination).toBeVisible({ timeout: 15000 });

      const docCards = page.locator('main button[aria-label]').filter({ has: page.locator('h3') });
      await expect(docCards.first()).toBeVisible({ timeout: 15000 });
      const firstDocPage1 = (await docCards.first().getAttribute('aria-label')) || (await docCards.first().innerText());

      // Chuyển sang trang 2 (retry nếu click sớm lúc Next.js đang hydrate)
      const page2Link = pagination.getByRole('link', { name: '2', exact: true });
      await expect(page2Link).toBeVisible();
      for (let attempt = 0; attempt < 3; attempt++) {
        await skipOnboardingTour(page);
        await page2Link.scrollIntoViewIfNeeded();
        await page2Link.click();
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        const current = (await pagination.locator('a[aria-current="page"]').innerText().catch(() => '')).trim();
        if (current === '2') break;
        await page.waitForTimeout(1000);
      }

      await expect(pagination.locator('a[aria-current="page"]')).toHaveText('2', { timeout: 10000 });
      await expect
        .poll(
          async () => (await docCards.first().getAttribute('aria-label').catch(() => null)) || (await docCards.first().innerText().catch(() => '')),
          { timeout: 10000 }
        )
        .not.toBe(firstDocPage1);
    });

    test('TL-004: Click vào thẻ Tài liệu chuyên gia -> Mở tab mới xem tài liệu trực tuyến (PDF / Docs Viewer)', async ({ context, page }) => {
      await openDocumentsPage(page);

      const firstDocCard = page.locator('main button[aria-label]').filter({ hasText: /Ebook|Báo cáo|chiến lược/i }).first();
      await expect(firstDocCard).toBeVisible({ timeout: 15000 });

      // Gắn spy cho window.open trước khi click để bắt chính xác URL tài liệu được mở (tránh race condition tab mới còn ở about:blank / ":")
      await page.evaluate(() => {
        const origOpen = window.open.bind(window);
        (window as any).__openedDocUrls = [];
        window.open = function (url?: string | URL, target?: string, features?: string) {
          if (url) (window as any).__openedDocUrls.push(String(url));
          return origOpen(url as any, target, features);
        } as any;
      });

      const capturedUrls: string[] = [];
      let docTab: Page | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        await skipOnboardingTour(page);
        await firstDocCard.scrollIntoViewIfNeeded();
        const popupPromise = context.waitForEvent('page', { timeout: 7000 }).catch(() => null);
        await firstDocCard.click({ force: true });
        docTab = await popupPromise;
        if (docTab) {
          docTab.on('request', req => {
            if (req.isNavigationRequest()) capturedUrls.push(req.url());
          });
          break;
        }
        await page.waitForTimeout(1000);
      }

      const targetPattern = /docs\.google\.com\/viewer|storage\/public\/file|\.pdf|laand\.vn/i;

      await expect
        .poll(
          async () => {
            const spied: string[] = await page.evaluate(() => (window as any).__openedDocUrls || []).catch(() => []);
            const matchedSpied = spied.find(u => targetPattern.test(u));
            if (matchedSpied) return matchedSpied;
            const currentUrl = docTab ? docTab.url() : '';
            if (targetPattern.test(currentUrl)) return currentUrl;
            const matchedReq = capturedUrls.find(u => targetPattern.test(u));
            return matchedReq || currentUrl;
          },
          { timeout: 15000, intervals: [500, 1000] }
        )
        .toMatch(targetPattern);

      if (docTab) await docTab.close().catch(() => {});
    });

    test('TL-005: Điều hướng qua lại giữa menu "Tài liệu" và "Cẩm nang" trên thanh sidebar', async ({ page }) => {
      await openDocumentsPage(page);
      await expect(page.getByRole('heading', { name: /Tài liệu BĐS/i })).toBeVisible({ timeout: 15000 });

      // Chuyển sang Cẩm nang từ sidebar
      const camNangMenu = page.locator('a[href="/cam-nang"]').first();
      await expect(camNangMenu).toBeVisible({ timeout: 10000 });
      await camNangMenu.click();
      await page.waitForURL(/\/cam-nang/, { timeout: 15000 });
      await skipOnboardingTour(page);
      await expect(page.getByRole('heading', { name: /Cẩm nang đầu tư BĐS/i })).toBeVisible({ timeout: 15000 });

      // Chuyển ngược lại Tài liệu từ sidebar
      const taiLieuMenu = page.locator('a[href="/tai-lieu"]').first();
      await expect(taiLieuMenu).toBeVisible({ timeout: 10000 });
      await taiLieuMenu.click();
      await page.waitForURL(/\/tai-lieu/, { timeout: 15000 });
      await skipOnboardingTour(page);
      await expect(page.getByRole('heading', { name: /Tài liệu BĐS/i })).toBeVisible({ timeout: 15000 });
    });

    test('TL-006: Khách vãng lai (Guest chưa đăng nhập) có thể truy cập trang Tài liệu BĐS công khai', async ({ browser }) => {
      const guestContext = await browser.newContext({ storageState: undefined });
      const guestPage = await guestContext.newPage();
      await guestPage.setViewportSize({ width: 1440, height: 900 });

      try {
        await openDocumentsPage(guestPage);
        await expect(guestPage.getByRole('heading', { name: /Tài liệu BĐS/i })).toBeVisible({ timeout: 15000 });
        await expect(guestPage.getByRole('heading', { name: 'Video', exact: true })).toBeVisible({ timeout: 15000 });
        await expect(guestPage.getByRole('heading', { name: 'Tài liệu chuyên gia', exact: true })).toBeVisible({ timeout: 15000 });

        const expertCards = guestPage.locator('main button[aria-label]').filter({ hasText: /Ebook|Báo cáo|chiến lược/i });
        await expect(expertCards.first()).toBeVisible({ timeout: 15000 });
      } finally {
        await guestContext.close();
      }
    });
  });
});
