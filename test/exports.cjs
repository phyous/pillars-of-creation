// node test/exports.cjs [viewer URL] — use an isolated, in-memory clipboard.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createReadStream, statSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8861/';
async function digest(path) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
}

async function checkDownloads(page, mobile) {
  await page.locator('#save').click();
  const dialog = page.locator('#downloads');
  await dialog.waitFor();
  assert.equal(await dialog.locator('a[download]').count(), 2);
  for (const [size, file] of [[2160, 'pillars.mp4'], [1080, 'pillars-1080.mp4']]) {
    const local = join(__dirname, '../public', file);
    const link = dialog.locator(`a[download][href="${file}"]`);
    const label = await link.innerText();
    assert(label.includes(`${size} × ${size}`));
    assert(label.includes(`${(statSync(local).size / 1e6).toFixed(1)} MB`));
    if (mobile) continue; // Download each full file once.
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    assert(download.suggestedFilename().endsWith(`${size}.mp4`));
    assert.equal(await download.failure(), null);
    assert.equal(await digest(await download.path()), await digest(local), file);
    await download.delete();
  }
  await dialog.locator('.close').click();
}

async function checkPrompt(page, mobile) {
  const open = page.getByRole('button', {name: 'Build your own', exact: true});
  if (mobile) await open.tap();
  else await open.click();
  const dialog = page.locator('#prompt-dialog');
  await dialog.waitFor();
  const target = dialog.locator('#target');
  const copy = dialog.locator('#copy-prompt');
  const text = () => dialog.locator('#prompt-text p').allTextContents().then(parts => parts.join('\n\n'));
  const template = await text();
  for (const phrase of ['[TARGET]', '3D', 'https://github.com/phyous/pillars-of-creation', '2160 × 2160', '1080 × 1080']) assert(template.includes(phrase));
  const checkCopy = async (subject) => {
    const expected = template.replace('[TARGET]', subject);
    assert.equal(await text(), expected);
    await copy.click();
    assert.equal(await page.evaluate(() => window.clipboardTest.value), expected);
    assert.match(await copy.innerText(), /copied/i);
  };
  if (mobile) {
    assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Prompt overflows horizontally');
    for (const control of [target, copy]) {
      const rect = await control.boundingBox();
      const { width, height } = page.viewportSize();
      assert(rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width && rect.y + rect.height <= height,
        'Target field and copy action must fit in the phone viewport');
    }
  }
  await checkCopy('[TARGET]');
  for (const name of ['Whirlpool Galaxy (M51)', '05h 35m 17s, −05° 23′ 28″']) {
    await target.fill('  ' + name + '  ');
    await checkCopy(name);
    await dialog.locator('#clear-target').click();
    assert.equal(await target.inputValue(), '');
    assert.equal(await text(), template);
  }
  const presets = dialog.locator('.examples button');
  assert(await presets.count() >= 2);
  for (const preset of await presets.all()) {
    const name = await preset.getAttribute('data-target');
    await preset.click();
    assert.equal(await target.inputValue(), name);
    assert.equal(await preset.getAttribute('aria-pressed'), 'true');
    await checkCopy(name);
    await preset.click();
    assert.equal(await text(), template);
  }
  await target.fill('NGC 1300');
  await page.evaluate(() => { window.clipboardTest.deny = true; });
  await copy.click();
  assert.match(await dialog.locator('#copy-message').innerText(), /selected/i);
  const selection = await page.evaluate(() => window.getSelection().toString());
  assert.equal(selection.trim().replace(/\s+/gu, ' '), (await text()).replace(/\s+/gu, ' '));
  await dialog.locator('.close').click();
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
  try {
    for (const mobile of [false, true]) {
      const page = await browser.newPage({
        reducedMotion: 'reduce', isMobile: mobile, hasTouch: mobile,
        viewport: mobile ? { width: 360, height: 740 } : { width: 1365, height: 820 }
      });
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      await page.addInitScript(forceFilm => {
        window.clipboardTest = { deny: false, value: '' };
        Object.defineProperty(navigator, 'clipboard', { value: {
          async writeText(text) {
            if (window.clipboardTest.deny) throw new DOMException('Denied', 'NotAllowedError');
            window.clipboardTest.value = text;
          }
        }});
        if (forceFilm) {
          const get = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(type, ...args) {
            return type === 'webgl2' ? null : get.call(this, type, ...args);
          };
        }
      }, mobile);
      await page.goto(base);
      await page.waitForSelector(mobile ? '.fallback #film' : '.ready #space');
      await checkPrompt(page, mobile);
      await checkDownloads(page, mobile);
      assert.deepEqual(errors, []);
      await page.close();
      console.log((mobile ? 'Phone film fallback' : 'Desktop 3D') + ' passed prompt and download checks');
    }
  } finally { await browser.close(); }
})();
