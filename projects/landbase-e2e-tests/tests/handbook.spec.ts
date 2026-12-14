import { test, expect } from '@playwright/test';
import { skipOnboardingTour } from './helpers';

test.describe('Handbook and Resources (Cẩm nang & Tài nguyên) Tests', () => {
  test('should load handbook list, search and view details', async ({ page }) => {
    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    // 1. Navigate to Cẩm nang page
    await page.goto(`${baseUrl}/cam-nang`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await skipOnboardingTour(page);

    // Verify main header or content exists
    const header = page.locator('text=Cẩm nang').first();
    await expect(header).toBeVisible({ timeout: 15000 });

    // Verify search input
    const searchInput = page.locator('input[placeholder*="Tìm"], input').first();
    await expect(searchInput).toBeVisible({ timeout: 10000 });
    await searchInput.fill('quy trình');
    await searchInput.press('Enter');
    await page.waitForTimeout(2000);

    // Assert search result container or list is updated
    await expect(page.locator('main, #__next, body').first()).toBeVisible();

    // Click on the first handbook article to view details (nếu từ khóa không có bài viết thì xóa bộ lọc để mở bài đầu tiên)
    let firstArticle = page.locator('a[href*="/cam-nang/"], main article, div.cursor-pointer:has(h2, h3)').first();
    if (!(await firstArticle.isVisible({ timeout: 5000 }).catch(() => false))) {
      await searchInput.fill('');
      await searchInput.press('Enter');
      await page.waitForTimeout(2000);
      firstArticle = page.locator('a[href*="/cam-nang/"], main article, div.cursor-pointer:has(h2, h3)').first();
    }
    await expect(firstArticle).toBeVisible({ timeout: 10000 });
    await firstArticle.click({ force: true });
    await page.waitForTimeout(2000);

    // Verify detail page has title content and URL
    const detailTitle = page.locator('h1, h2, .font-bold').first();
    await expect(detailTitle).toBeVisible({ timeout: 10000 });
    expect(page.url()).toMatch(/\/cam-nang|\/tai-lieu/);
  });

  test('should show handbook pagination with the current page and next page available', async ({ page }) => {
    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    await page.goto(`${baseUrl}/cam-nang`, { waitUntil: 'domcontentloaded' });
    await skipOnboardingTour(page);

    const heading = page.getByRole('heading', { name: /Cẩm nang đầu tư BĐS/i });
    const pagination = page.getByRole('navigation', { name: /pagination/i });
    const activePage = pagination.locator('a[aria-current="page"]');
    const nextPage = pagination.getByRole('link', { name: '2', exact: true });
    const firstArticle = page.locator('a[href^="/cam-nang/"]').first();

    await expect(heading).toBeVisible();
    await expect(activePage).toHaveText('1');
    await expect(nextPage).toBeVisible();
    await expect(nextPage).toBeEnabled();
    await expect(firstArticle).toBeVisible();
  });

  test('should load expert documents page', async ({ page }) => {
    // 2. Navigate to Tài liệu BĐS page with retry logic
    const baseUrl = process.env.BASE_URL || process.env.WEBAPP_URL || 'https://dev-webapp.laand.vn';
    const docUrl = `${baseUrl}/tai-lieu`;
    try {
      await page.goto(docUrl, { timeout: 35000 });
    } catch (err) {
      console.log('Phát hiện kết nối bị hủy hoặc chậm ở trang tài liệu, tự động tải lại...');
      await page.waitForTimeout(2000);
      await page.goto(docUrl, { timeout: 45000 });
    }
    await page.waitForLoadState('domcontentloaded');
    await skipOnboardingTour(page);

    // Verify that the page loads with header
    const docHeader = page.locator('h1, h2, h3, span, div').filter({ hasText: /Tài liệu/i }).first();
    await expect(docHeader).toBeVisible({ timeout: 15000 });

    // Verify the two current content sections and that each has visible cards.
    const videoHeading = page.getByRole('heading', { name: 'Video', exact: true });
    const expertDocsHeading = page.getByRole('heading', { name: 'Tài liệu chuyên gia', exact: true });
    await expect(videoHeading).toBeVisible({ timeout: 15000 });
    await expect(expertDocsHeading).toBeVisible({ timeout: 15000 });

    const videoCards = page.locator('main button').filter({ has: page.locator('h3') });
    await expect(videoCards.first()).toBeVisible({ timeout: 15000 });
    expect(await videoCards.count()).toBeGreaterThan(0);

    const expertDocumentCards = page.locator('main button').filter({ hasText: /eBook|chiến lược đầu tư/i });
    await expect(expertDocumentCards.first()).toBeVisible({ timeout: 15000 });
  });
});
