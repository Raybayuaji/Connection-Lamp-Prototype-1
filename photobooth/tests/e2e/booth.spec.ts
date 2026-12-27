import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

const REVIEW = { timeout: 60_000 };

async function configure(page: Page, settings: object) {
  await page.addInitScript((s) => {
    if (!localStorage.getItem('struk-muka.settings')) {
      localStorage.setItem('struk-muka.settings', JSON.stringify(s));
    }
  }, settings);
}

async function saveStrip(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const png = PNG.sync.read(await readFile(await download.path()));
  return { name: download.suggestedFilename(), png };
}

const isBlack = (png: PNG, x: number, y: number) => png.data[(y * png.width + x) * 4] === 0;

test.describe('with a camera', () => {
  test.beforeEach(({ context }) => context.grantPermissions(['camera']));

  test('attract > countdown > 4 shots > print > save > done', async ({ page }) => {
    const requests: string[] = [];
    const errors: string[] = [];
    page.on('request', (r) => requests.push(`${r.method()} ${r.url()}`));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    requests.length = 0;

    await page.keyboard.press('Space');
    await expect(page.locator('#capture')).toBeVisible();
    for (const n of ['3', '2', '1']) await expect(page.locator('#count')).toHaveText(n);
    await expect(page.locator('#thumbs .shot')).toHaveCount(4, REVIEW);

    await expect(page.locator('#printing')).toBeVisible();
    await expect(page.locator('#actions')).toBeVisible(REVIEW);

    const { name, png } = await saveStrip(page);
    expect(name).toBe('struk-muka-0001.png');
    expect(png.width).toBe(384 * 3);
    expect(png.height).toBeGreaterThan(1500 * 3);
    const colours = new Set<number>();
    for (let i = 0; i < png.data.length; i += 4) colours.add(png.data.readUInt32BE(i));
    expect([...colours].sort()).toEqual([0x000000ff, 0xffffffff].sort());

    // The feed has a black block on its left edge only. Look for a solid black
    // left edge, one photo tall, and check the right edge is not solid too.
    let left = 0;
    let right = 0;
    for (let y = 0; y < png.height; y += 3) {
      if (isBlack(png, 30, y)) left++;
      if (isBlack(png, png.width - 30, y)) right++;
    }
    expect(left).toBeGreaterThan(256 * 4 * 0.9);
    expect(right).toBeLessThan(256 * 4 * 0.7);

    await expect(page.locator('#save')).toContainText('Tersimpan');
    await page.click('#finish');
    await expect(page.locator('#attract')).toBeVisible();
    expect(await page.locator('#strip').evaluate((c: HTMLCanvasElement) => c.width)).toBe(0);

    // Photos stay on the device: nothing left the page during the session.
    // (Plain same-origin static files, with no query string, are fine.)
    const harmless = /^GET (blob:http:\/\/localhost:4174\/|http:\/\/localhost:4174\/)[\w./-]*$/;
    expect(requests.filter((r) => !harmless.test(r))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('tapping starts a session, retake gets a new receipt', async ({ page, hasTouch }) => {
    await page.goto('/');
    if (hasTouch) await page.tap('h1');
    else await page.click('h1');
    await expect(page.locator('#actions')).toBeVisible(REVIEW);
    await page.click('#zoom');
    const box = (await page.locator('#strip').boundingBox())!;
    expect(box.height).toBeLessThan(page.viewportSize()!.height);
    await page.click('#retake');
    await expect(page.locator('#capture')).toBeVisible();
    await expect(page.locator('#thumbs .shot')).toHaveCount(0);
    await expect(page.locator('#actions')).toBeVisible(REVIEW);
    expect((await saveStrip(page)).name).toBe('struk-muka-0002.png');
  });

  test('resets itself when the guest walks away', async ({ page }) => {
    await configure(page, { idleSeconds: 5 });
    await page.goto('/');
    await page.keyboard.press('Space');
    await expect(page.locator('#actions')).toBeVisible(REVIEW);
    await expect(page.locator('#idle-note')).toContainText('Next guest in');
    await expect(page.locator('#attract')).toBeVisible({ timeout: 8000 });
  });

  test('Escape cancels mid-countdown', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Space');
    await expect(page.locator('#count')).toHaveText('2');
    await page.keyboard.press('Escape');
    await expect(page.locator('#attract')).toBeVisible();
    await page.waitForTimeout(2000);
    await expect(page.locator('#attract')).toBeVisible();
  });

  test('hidden settings change the strip and survive a reload', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#settings')).toBeHidden();
    // Tablet route in: hold the top-left corner.
    await page.mouse.move(20, 20);
    await page.mouse.down();
    await expect(page.locator('#settings')).toBeVisible({ timeout: 4000 });
    await page.mouse.up();
    await page.fill('[name=eventName]', 'Ultah Sari ke-30');
    await page.check('[name=dither][value=bayer]');
    await page.check('[name=paper][value="80"]');
    await page.locator('[name=contrast]').fill('1.5');
    await page.click('#settings-form [type=submit]');
    await expect(page.locator('#settings')).toBeHidden();
    await expect(page.locator('#attract')).toBeVisible();

    await page.reload();
    await expect(page.locator('.hanging-event')).toHaveText('Ultah Sari ke-30');
    await page.keyboard.press('Shift+S');
    await expect(page.locator('[name=dither][value=bayer]')).toBeChecked();
    await expect(page.locator('[name=contrast]')).toHaveValue('1.5');

    const [job] = await Promise.all([page.waitForEvent('download'), page.click('#test-strip')]);
    expect(job.suggestedFilename()).toBe('struk-muka-test-80mm.bin');
    const bytes = await readFile(await job.path());
    expect([...bytes.subarray(0, 11)]).toEqual([27, 64, 27, 97, 0, 29, 118, 48, 0, 72, 0]);
    expect([...bytes.subarray(-4)]).toEqual([29, 86, 66, 0]);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    await expect(page.locator('#actions')).toBeVisible(REVIEW);
    expect((await saveStrip(page)).png.width).toBe(576 * 3);
  });

  test('kiosk mode goes fullscreen when a guest starts', async ({ page }) => {
    await configure(page, { kiosk: true });
    await page.goto('/');
    await page.click('h1');
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  });

  test('unplugging the webcam mid-session is explained', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Space');
    await expect(page.locator('#capture')).toBeVisible();
    await page.evaluate(() => {
      const stream = (document.getElementById('video') as HTMLVideoElement).srcObject as MediaStream;
      stream.getTracks().forEach((t) => t.stop());
    });
    await expect(page.locator('#error-title-en')).toHaveText('The camera was disconnected');
    await page.click('#retry');
    await expect(page.locator('#capture')).toBeVisible();
  });
});

test('a denied camera is explained, and retry works once allowed', async ({ page, context }) => {
  // No permission granted: headless Chromium refuses, as a guest might.
  await page.goto('/');
  await page.keyboard.press('Space');
  await expect(page.locator('#error-title-id')).toHaveText('Kameranya diblokir');
  await expect(page.locator('#error-title-en')).toHaveText('Camera access is blocked');
  await expect(page.locator('#retry')).toBeInViewport();
  await context.grantPermissions(['camera']);
  await expect(page.locator('#attract')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.locator('#capture')).toBeVisible();
});

test('the attract screen fits laptops, tablets and phones', async ({ page }) => {
  await page.goto('/');
  for (const [width, height] of [
    [1920, 1080], [1366, 768], [1280, 720], [1180, 820], [1024, 768],
    [820, 1180], [768, 1024], [800, 1280], [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    for (const part of ['h1', '#start', '.hanging']) {
      const box = (await page.locator(part).boundingBox())!;
      const label = `${part} at ${width}x${height}`;
      expect(box.x, label).toBeGreaterThanOrEqual(0);
      expect(box.y, label).toBeGreaterThanOrEqual(-10); // the start button hops 8px
      expect(box.x + box.width, label).toBeLessThanOrEqual(width);
      expect(box.y + box.height, label).toBeLessThanOrEqual(height);
    }
    const [title, receipt] = await Promise.all(
      ['h1', '.hanging'].map(async (s) => (await page.locator(s).boundingBox())!),
    );
    const apart = title.x + title.width <= receipt.x || receipt.y + receipt.height <= title.y;
    expect(apart, `title clears the receipt at ${width}x${height}`).toBe(true);
  }
});
