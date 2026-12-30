// Run against pnpm dev. Compare the same Card with the old and new proxy responses.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch();

async function compare(width, height, colorScheme) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    colorScheme,
    reducedMotion: 'reduce'
  });
  const path = `.verify/detail/${width}-${colorScheme}`;
  const cards = new Map();
  page.on('response', (response) => {
    if (!response.ok() || response.headers()['x-proxy-fallback']) return;
    const url = new URL(response.url());
    if (url.pathname === '/api/proxy-image' && !url.searchParams.has('variant')) {
      cards.set(url.searchParams.get('url'), response);
    }
  });
  await page.goto('http://127.0.0.1:4321/moodboard', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
  const canvas = page.locator('#moodboard-canvas-root canvas').first();
  await canvas.waitFor();
  await page.getByRole('button', { name: 'clustered' }).click();
  await page.getByRole('button', { name: 'image', exact: true }).click();
  await page.getByRole('button', { name: 'image', exact: true, pressed: true }).waitFor();
  await page.keyboard.press('Shift+KeyD');
  await page.getByText('Camera: (0.0, 0.0, 95.0)', { exact: true }).waitFor();
  await page.getByText(/^Cards: [1-9]/).waitFor();
  await page.keyboard.press('Shift+KeyD');
  // CardMesh only sets the body cursor after a texture has decoded and its mesh is hit.
  // Probe across the focused image cluster at (0, -40), camera z=95, vertical FOV 75°.
  const pixels = height / (190 * Math.tan((75 * Math.PI) / 360));
  const deadline = Date.now() + 90000;
  const offsets = [[0, 0], [-7, 0], [7, 0], [0, -6], [0, 6]];
  let position;
  // Each move must be checked before the next one changes the cursor.
  /* oxlint-disable no-await-in-loop */
  for (let i = 0; Date.now() < deadline; i++) {
    const [x, y] = offsets[i % offsets.length];
    const point = { x: width / 2 + x * pixels, y: height / 2 + (40 + y) * pixels };
    await canvas.hover({ position: point, timeout: 3000 });
    if (cards.size && (await page.evaluate(() => document.body.style.cursor === 'pointer'))) {
      position = point;
      break;
    }
  }
  /* oxlint-enable no-await-in-loop */
  assert.ok(position, `No Card hover in image cluster after 90s (${cards.size} successful Covers)`);

  const img = page.locator('.detail-media img');
  const measure = async (label, response) => {
    assert.ok(response.ok());
    assert.equal(response.headers()['x-proxy-fallback'], undefined);
    const metrics = await img.evaluate(async (image) => {
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight, cssWidth: image.width, cssHeight: image.height };
    });
    assert.equal(await img.evaluate((image) => image.currentSrc), response.url());
    await page.screenshot({ path: `${path}-${label}.png`, animations: 'disabled' });
    return { ...metrics, bytes: (await response.body()).length, url: response.url() };
  };
  const [response] = await Promise.all([
    page.waitForResponse((r) => {
      const url = new URL(r.url());
      return url.pathname === '/api/proxy-image' && url.searchParams.get('variant') === 'detail';
    }),
    canvas.click({ position })
  ]);
  const detail = await measure('detail', response);
  const source = new URL(detail.url).searchParams.get('url');
  assert.ok(source);
  const original = cards.get(source);
  assert.ok(original, 'Expected a successful Card texture for the selected Cover');

  // Keep the selected Card fixed while other meshes load under the pointer.
  // Measure the actual texture response even when Chromium reuses it from cache.
  await img.evaluate((image, url) => {
    image.src = url;
  }, original.url());
  const baseline = await measure('baseline', original);
  process.stdout.write(JSON.stringify({ path, baseline, detail }) + '\n');
  assert.equal(baseline.width, 512);
  assert.ok(detail.width > 512, 'Choose a larger live Cover for the comparison');
  if (colorScheme === 'light') await page.keyboard.press('Escape');
  else await page.getByRole('button', { name: 'Close', exact: true }).click();
  await img.waitFor({ state: 'detached' });
  await page.close();
}

try {
  await compare(1440, 900, 'light');
  await compare(1440, 900, 'dark');
  await compare(390, 844, 'light');
  await compare(390, 844, 'dark');
} finally {
  await browser.close();
}
