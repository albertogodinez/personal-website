// Run against pnpm dev. Only the empty fixture intercepts the Vite manifest module.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const dir = '.verify/moodboard-empty';
await mkdir(dir, { recursive: true });
const browser = await chromium.launch();

async function checkBoard(size, width, height, colorScheme) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme });
  const shot = async (label) => {
    const path = `${dir}/${label}.${size}.${colorScheme}.png`;
    await page.screenshot({ path, animations: 'disabled' });
    process.stdout.write(`${path}\n`);
  };
  const url = 'http://127.0.0.1:4321/moodboard';
  const status = page.locator('.moodboard-message output');
  const clear = page.getByRole('button', { name: /clear filter/i });
  const gif = page.getByRole('button', { name: /^gif$/i });
  await page.goto(url);
  await page.locator('canvas').first().waitFor();
  await gif.click();
  await clear.waitFor();
  assert.equal(await status.innerText(), 'No items match this filter.');
  await shot('no-matches');
  await clear.press('Enter');
  await clear.waitFor({ state: 'detached' });
  assert.equal(await status.textContent(), '');
  const all = page.getByRole('button', { name: /^all$/i, pressed: true });
  assert.ok(await all.evaluate((button) => button === document.activeElement));
  await page.keyboard.press('Shift+KeyD');
  await page.getByText(/^Cards: [1-9]\d*$/).waitFor();
  await page.getByText(/^Chunks: [1-9]\d*$/).waitFor();
  await shot('reset-stats');
  await page.keyboard.press('Shift+KeyD');
  await page.getByText('Performance Stats').waitFor({ state: 'hidden' });
  await shot('reset');

  await page.route(/\/raindrop-collection\.json(\?.*)?$/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: 'export default [];' })
  );
  await page.reload();
  await status.waitFor();
  assert.equal(await status.innerText(), 'No items on the moodboard yet.');
  assert.equal(await clear.count(), 0);
  assert.equal(await page.locator('canvas').count(), 0);
  await shot('empty');
  await gif.click();
  await page.getByRole('button', { name: /^gif$/i, pressed: true }).waitFor();
  assert.equal(await status.innerText(), 'No items on the moodboard yet.');
  assert.equal(await clear.count(), 0);
  await page.close();
}

try {
  await checkBoard('desktop', 1440, 900, 'light');
  await checkBoard('desktop', 1440, 900, 'dark');
  await checkBoard('mobile', 390, 844, 'light');
  await checkBoard('mobile', 390, 844, 'dark');
} finally {
  await browser.close();
}
