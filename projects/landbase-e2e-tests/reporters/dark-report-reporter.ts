import type { Reporter } from '@playwright/test/reporter';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Custom Playwright Reporter: tự động đặt nền tối (dark-mode) làm mặc định
 * cho file HTML Report mỗi khi sinh báo cáo, tránh tình trạng mở ra bị màn trắng.
 */
export default class DarkReportReporter implements Reporter {
  private reportIndexPath: string;

  constructor(options?: { reportFolder?: string }) {
    const folder = options?.reportFolder || path.resolve(__dirname, '..', 'artifacts', 'playwright-report');
    this.reportIndexPath = path.join(folder, 'index.html');
  }

  printsToStdio() {
    return false;
  }

  onEnd() {
    try {
      if (!fs.existsSync(this.reportIndexPath)) return;
      let html = fs.readFileSync(this.reportIndexPath, 'utf-8');
      if (html.includes('__lb_dark_default__')) return;

      const darkSnippet = `<style id="__lb_dark_default__">html,body{background-color:#0d1117;color:#c9d1d9;}</style><script>(function(){try{if(!localStorage.getItem('theme')||localStorage.getItem('theme')==='system'){localStorage.setItem('theme','dark-mode');}if(localStorage.getItem('theme')==='dark-mode'){document.documentElement.classList.add('dark-mode');}}catch(e){document.documentElement.classList.add('dark-mode');}})();</script>`;

      if (html.includes('<head>')) {
        html = html.replace('<head>', `<head>\n    ${darkSnippet}`);
      } else if (html.includes('</head>')) {
        html = html.replace('</head>', `    ${darkSnippet}\n  </head>`);
      }
      fs.writeFileSync(this.reportIndexPath, html, 'utf-8');
    } catch {
      // Bỏ qua nếu không ghi được file report
    }
  }
}
