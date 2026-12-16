import { test, expect, Page, TestInfo } from '@playwright/test';
import { skipOnboardingTour } from './helpers';

const WEBAPP_URL = process.env.WEBAPP_BASE_URL || process.env.BASE_URL || 'https://dev-webapp.laand.vn';

type LocationCase = {
  id: string;
  searchText: string;
  suggestionName: RegExp;
  reportTitle: RegExp;
  level: 'province' | 'ward';
  goldCost?: number;
};

const REPORT_LOCATIONS: LocationCase[] = [
  {
    id: 'Hải Phòng',
    searchText: 'Thành phố Hải Phòng',
    suggestionName: /Thành phố Hải Phòng/i,
    reportTitle: /Báo cáo thị trường BĐS cấp Tỉnh Thành phố Hải Phòng \(2026\)/,
    level: 'province',
  },
  {
    id: 'Hưng Yên',
    searchText: 'Hưng Yên',
    suggestionName: /Tỉnh Hưng Yên/i,
    reportTitle: /Báo cáo thị trường BĐS cấp Tỉnh Tỉnh Hưng Yên \(2026\)/,
    level: 'province',
  },
  {
    id: 'Ninh Bình',
    searchText: 'Ninh Bình',
    suggestionName: /Tỉnh Ninh Bình/i,
    reportTitle: /Báo cáo thị trường BĐS cấp Tỉnh Tỉnh Ninh Bình \(2026\)/,
    level: 'province',
  },
  {
    id: 'Nghĩa Đô',
    searchText: 'Phường Nghĩa Đô',
    suggestionName: /Phường Nghĩa Đô/i,
    reportTitle: /Báo cáo thị trường BĐS Phường Nghĩa Đô \(Thành phố Hà Nội\) \(2026\)/,
    level: 'ward',
    goldCost: 1,
  },
  {
    id: 'Bạch Mai',
    searchText: 'Phường Bạch Mai',
    suggestionName: /Phường Bạch Mai/i,
    reportTitle: /Báo cáo thị trường BĐS Phường Bạch Mai \(Thành phố Hà Nội\) \(2026\)/,
    level: 'ward',
    goldCost: 10,
  },
  {
    id: 'Hồng Hà',
    searchText: 'Phường Hồng Hà',
    suggestionName: /Phường Hồng Hà/i,
    reportTitle: /Báo cáo thị trường BĐS Phường Hồng Hà \(Thành phố Hà Nội\) \(2026\)/,
    level: 'ward',
    goldCost: 1,
  },
];

async function clearOverlays(page: Page) {
  await page.evaluate(() => {
    const driverClose = document.querySelector('.driver-popover-close-btn') as HTMLElement | null;
    if (driverClose) driverClose.click();
    document.querySelectorAll('.driver-overlay, .driver-popover').forEach(element => element.remove());
    document.body.classList.remove('driver-active', 'driver-fade');
  }).catch(() => {});
}

async function closeSearchGuide(page: Page) {
  const guide = page.getByRole('dialog', { name: /Tìm kiếm/i });
  await guide.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
  if (!(await guide.isVisible().catch(() => false))) return;

  const closeButton = guide.getByRole('button', { name: /Close|Đóng/i });
  if (await closeButton.isVisible().catch(() => false)) {
    await closeButton.click();
    await expect(guide).toBeHidden({ timeout: 5000 });
  } else {
    await page.keyboard.press('Escape');
  }
}

async function searchLocation(page: Page, location: LocationCase) {
  await page.goto(`${WEBAPP_URL}/ban-do`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await skipOnboardingTour(page);
  await clearOverlays(page);
  await closeSearchGuide(page);

  const searchInput = page.getByRole('textbox', { name: 'Địa chỉ/Tọa độ' });
  const suggestion = page.locator('#tour-map-search button').filter({ hasText: location.suggestionName }).first();
  await expect(searchInput).toBeVisible({ timeout: 10000 });

  for (let attempt = 0; attempt < 2; attempt++) {
    await skipOnboardingTour(page);
    await searchInput.fill('');
    await searchInput.fill(location.searchText);
    await page.waitForTimeout(400);
    await searchInput.press('Enter');
    if (await suggestion.isVisible({ timeout: 10000 }).catch(() => false)) {
      return suggestion;
    }
    await page.waitForTimeout(1000);
  }
  await expect(suggestion).toBeVisible({ timeout: 15000 });
  return suggestion;
}

async function attachCase(page: Page, testInfo: TestInfo, id: string, details: Record<string, unknown>) {
  await testInfo.attach(`${id}-evidence.json`, {
    contentType: 'application/json',
    body: JSON.stringify({ id, title: testInfo.title, url: page.url(), ...details }, null, 2),
  });
}

test.describe('LandBase desktop UI – Tìm gợi ý địa giới có báo cáo', () => {
  test.describe.configure({ mode: 'default' });

  for (const location of REPORT_LOCATIONS) {
    test(`RPT-SEARCH-${location.id}: Tìm thấy gợi ý địa giới`, async ({ page }, testInfo) => {
      const suggestion = await searchLocation(page, location);
      await attachCase(page, testInfo, `RPT-SEARCH-${location.id}`, {
        searchedLocation: location.searchText,
        matchedSuggestion: (await suggestion.innerText()).trim(),
        expectedReport: location.reportTitle.source,
        reportLevel: location.level,
        goldCost: location.goldCost ?? 0,
      });
    });
  }
});
