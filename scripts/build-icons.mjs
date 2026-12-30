import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const svg = await readFile(new URL('icon.svg', root), 'utf8');
const browser = await chromium.launch(process.env.CHAIN_CHROME_EXECUTABLE
  ? { executablePath: process.env.CHAIN_CHROME_EXECUTABLE } : {});
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [file, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
    await page.screenshot({ path: new URL(file, root).pathname, animations: 'disabled' });
  }
} finally {
  await browser.close();
}
