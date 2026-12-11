import path from 'node:path';

export const TEST_PROJECT_ROOT = path.resolve(__dirname, '..');
const envKey = process.env.TEST_ENV || (
  (process.env.BASE_URL || '').includes('dev')
    ? 'dev'
    : ((process.env.BASE_URL || '').includes('dr.landbase.vn')
      ? 'dr'
      : ((process.env.BASE_URL || '').includes('laand.vn') ? 'ppe' : 'prod'))
);
export const AUTH_STATE_PATH = path.join(TEST_PROJECT_ROOT, 'playwright', '.auth', `user-${envKey}.json`);
export const FIXTURES_DIR = path.join(__dirname, 'fixtures');
export const DEBUG_SCREENSHOTS_DIR = path.join(TEST_PROJECT_ROOT, 'artifacts', 'debug-screenshots');
