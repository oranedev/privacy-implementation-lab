// @ts-check
const { test, expect } = require('@playwright/test');

const TARGET_URL = process.env.BASE_URL || 'http://localhost:3000/landing';

const TRACKER_PATTERNS = [
  /\/stub\/mautic\//,
  /\/stub\/chatwoot\//,
  /\/stub\/analytics\//,
];

function isBlockedTrackerUrl(url) {
  return TRACKER_PATTERNS.some((pattern) => pattern.test(url));
}

test.describe('Fail-Closed Pre-Consent & GPC Verification Gate', () => {
  test('1. Pre-Consent Zero-Leak Gate: zero tracker requests and zero non-essential cookies on initial load', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();

    const trackerRequests = [];
    page.on('request', (request) => {
      if (isBlockedTrackerUrl(request.url())) {
        trackerRequests.push(request.url());
      }
    });

    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    const contextCookies = await context.cookies();
    const documentCookie = await page.evaluate(() => document.cookie);
    const fidesConsent = await page.evaluate(() => window.Fides && window.Fides.consent);

    expect(trackerRequests, 'Expected 0 tracker requests prior to consent').toHaveLength(0);
    expect(contextCookies, 'Expected 0 context cookies prior to consent').toHaveLength(0);
    expect(documentCookie, 'Expected empty document.cookie prior to consent').toBe('');
    expect(fidesConsent).toEqual({
      analytics: false,
      marketing: false,
      support_widget: false,
    });

    const leakCount = trackerRequests.length + contextCookies.length;
    console.log(
      JSON.stringify({
        gate: 'pre-consent-zero-leak',
        summary: `${leakCount} pre-consent leaks`,
        trackerRequests: trackerRequests.length,
        cookies: contextCookies.length,
      })
    );

    await context.close();
  });

  test('2. Reject Non-Essential Gate: zero tracker requests and zero non-essential cookies after rejection and reload', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();

    const trackerRequests = [];
    page.on('request', (request) => {
      if (isBlockedTrackerUrl(request.url())) {
        trackerRequests.push(request.url());
      }
    });

    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
    await page.getByTestId('reject-consent').click();
    await expect(page.getByTestId('consent-status')).toContainText('Rejected');

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    const contextCookies = await context.cookies();
    const documentCookie = await page.evaluate(() => document.cookie);

    expect(trackerRequests, 'Expected 0 tracker requests after Reject Non-Essential').toHaveLength(0);
    expect(contextCookies, 'Expected 0 non-essential cookies after Reject Non-Essential').toHaveLength(0);
    expect(documentCookie).toBe('');
    await expect(page.getByTestId('consent-status')).toContainText('Rejected');

    await context.close();
  });

  test('3. Global Privacy Control (GPC) Enforcement: trackers remain blocked and GPC-honored UI state is visible', async ({ browser }) => {
    const context = await browser.newContext({
      extraHTTPHeaders: {
        'Sec-GPC': '1',
      },
    });
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'globalPrivacyControl', {
        value: true,
        configurable: false,
        writable: false,
      });
    });

    const page = await context.newPage();
    const trackerRequests = [];
    page.on('request', (request) => {
      if (isBlockedTrackerUrl(request.url())) {
        trackerRequests.push(request.url());
      }
    });

    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);

    await expect(page.getByTestId('gpc-status')).toContainText('GPC Signal Honored');
    await expect(page.getByTestId('consent-status')).toContainText('Blocked by GPC');
    await expect(page.getByTestId('accept-consent')).toBeDisabled();

    // Even if programmatic opt-in is attempted while GPC is active, fail-closed gate must hold.
    await page.evaluate(() => window.Fides.setConsent(true));
    await page.waitForTimeout(200);

    const contextCookies = await context.cookies();
    expect(trackerRequests, 'Expected 0 tracker requests when GPC is active').toHaveLength(0);
    expect(contextCookies, 'Expected 0 non-essential cookies when GPC is active').toHaveLength(0);

    await context.close();
  });

  test('4. Post-Opt-In Verification: Mautic, Chatwoot, and analytics stubs load with HTTP 200 after explicit opt-in', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();

    const trackerResponses = new Map();
    page.on('response', (response) => {
      const url = response.url();
      if (url.includes('/stub/mautic/mtc.js')) {
        trackerResponses.set('mautic', response.status());
      } else if (url.includes('/stub/chatwoot/sdk.js')) {
        trackerResponses.set('chatwoot', response.status());
      } else if (url.includes('/stub/analytics/pixel')) {
        trackerResponses.set('analytics', response.status());
      }
    });

    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
    expect(trackerResponses.size, 'No tracker stubs should load before clicking Accept').toBe(0);

    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/stub/mautic/mtc.js') && res.status() === 200),
      page.waitForResponse((res) => res.url().includes('/stub/chatwoot/sdk.js') && res.status() === 200),
      page.waitForResponse((res) => res.url().includes('/stub/analytics/pixel') && res.status() === 200),
      page.getByTestId('accept-consent').click(),
    ]);

    expect(trackerResponses.get('mautic')).toBe(200);
    expect(trackerResponses.get('chatwoot')).toBe(200);
    expect(trackerResponses.get('analytics')).toBe(200);

    await expect(page.getByTestId('consent-status')).toContainText('Opted In');
    await expect(page.getByTestId('tracker-status')).toContainText('3 / 3 Loaded');

    await context.close();
  });
});
