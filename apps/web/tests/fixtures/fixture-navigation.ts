import type { Page } from '@playwright/test';

// DOMContentLoaded covers deferred/module scripts without waiting for unrelated images or fonts.
// Each test still owns its original 30s overall budget and 5s expect() assertions.
export async function gotoFixturePage(page: Page, url: string) {
  const started = performance.now();
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    if (!response?.ok()) throw new Error('Fixture document unavailable: ' + (response?.status() ?? 'no response'));
  } finally {
    console.info('[fixture-navigation] '+new URL(url).pathname+' DOM ready attempt '+Math.round(performance.now()-started)+'ms');
  }
}
