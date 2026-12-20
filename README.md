# LandBase automation workspace

Repository được tổ chức theo mục đích để mã nguồn, dữ liệu và kết quả sinh ra không còn trộn ở thư mục gốc.

## Cấu trúcd

```text
projects/
  landbase-e2e-tests/            Playwright + WebdriverIO cho web/mobile
tools/
  facebook-redirect-checker/     Kiểm tra redirect URL Facebook
  landbase-news-source-counter/  Thống kê nguồn tin LandBase News
  landbase-user-guide/           Chụp ảnh và tạo tài liệu hướng dẫn
  location-enrichment-validator/ Kiểm tra dữ liệu enrichment vị trí
examples/
  docker-demo/                   Ứng dụng Node.js minh họa Docker
reports/
  audits/                        Báo cáo và script kiểm chứng
```

`package.json` ở gốc là bộ lệnh dùng chung cho automation JavaScript.

## Cài đặt môi trường

```powershell
# 1. Cài dependencies Node.js và trình duyệt Playwright Chromium
npm ci
npx playwright install chromium

# 2. (Tùy chọn) Cài dependencies Python cho các công cụ trong tools/
py -3 -m pip install -r tools/facebook-redirect-checker/requirements.txt -r tools/location-enrichment-validator/requirements.txt
py -3 -m playwright install chromium
```

## Lệnh thường dùng

```powershell
npm test
npm run test:headless
npm run test:mobile
npm run typecheck
npm run guide:capture
npm run guide:generate
```

Chi tiết của từng công cụ nằm trong `README.md` tại chính thư mục đó.
