// Screenshots of "Save image" at a phone's width (390) and a desktop's (1280), and the checks a reader's browser can make
// that `pnpm test` can't: the open row's link carries the row, the worker points the page's own link at the address's
// board, the preview opens and closes. Needs the local site behind the local worker, which reports nothing:
//   pnpm run build && pnpm run preview        (4173)
//   pnpm run worker:dev                       (8787, NO_REPORT=1)
//   node scripts/shots-save-image.mjs [dir]   (default: shots/save-image)
// The installed Chrome draws them (playwright-core brings no browser). Every analytics script is blocked, so a run sends
// nothing to Mixpanel.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const SITE = process.env.SITE ?? 'http://localhost:8787/cfb-all-time-records/';
const OUT = process.argv[2] ?? 'shots/save-image';
mkdirSync(OUT, { recursive: true });

const SCREENS = [
  { name: '390', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: '1280', viewport: { width: 1280, height: 900 } },
];
const BLOCKED = /drewhoover\.com\/embed\/|mixpanel|cloudflareinsights|giscus/;

const browser = await chromium.launch({ channel: 'chrome' });
// JPEG: the page's paper grain makes a PNG of it 1 to 2 MB, and a palette PNG bands the dimmed page
const shot = (page, file) => page.screenshot({ path: `${OUT}/${file}`, type: 'jpeg', quality: 88 });

for (const s of SCREENS) {
  const context = await browser.newContext({ viewport: s.viewport, deviceScaleFactor: 2, isMobile: s.isMobile, hasTouch: s.hasTouch });
  await context.route(BLOCKED, (r) => r.abort());
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(SITE).origin });
  const page = await context.newPage();
  const go = async (search) => {
    await page.goto(`${SITE}${search}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
  };

  // the default board: the button in the icon row, linking the committed card, and nothing in the sentence
  await go('');
  assert.equal(await page.getAttribute('.dateline .save-image', 'href'), '/cfb-all-time-records/og.png');
  assert.equal(await page.locator('.sentence .save-image').count(), 0);
  await shot(page, `button.default.${s.name}.jpg`);

  // a board the sentence picked: the worker's card of it, in the HTML as it arrives and after the script runs
  const sec = '?sort=winPct&conf=SEC';
  const arrived = await (await context.request.get(`${SITE}${sec}`)).text();
  assert.match(arrived, /<a class="save-image in-row" href="\/cfb-all-time-records\/share\/og\.png\?sort=winPct&(amp;)?conf=SEC"/);
  await go(sec);
  assert.equal(await page.getAttribute('.dateline .save-image', 'href'), '/cfb-all-time-records/share/og.png?sort=winPct&conf=SEC');
  await shot(page, `button.board.${s.name}.jpg`);

  // its preview, from the icon row's button
  await page.click('.dateline .save-image');
  await page.waitForSelector('.preview .preview-image');
  await page.waitForFunction(() => document.querySelector('.preview .preview-image')?.complete);
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Save image');
  await shot(page, `preview.board.${s.name}.jpg`);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.preview', { state: 'detached' });
  assert.ok(await page.evaluate(() => document.activeElement?.matches('.dateline .save-image')), 'focus went back to the button');

  // "Copy link" copies the page's address, never the image's; a tap on the page behind closes it, and on a phone so
  // does a swipe down
  await page.click('.dateline .save-image');
  await page.waitForSelector('.preview .preview-actions');
  await page.click('.preview-button.second');
  await page.waitForSelector('.preview-button.second:text("Copied")');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${SITE}${sec}`);
  await page.mouse.click(5, 5);
  await page.waitForSelector('.preview', { state: 'detached' });
  if (s.isMobile) {
    await page.click('.dateline .save-image');
    const box = await (await page.waitForSelector('.preview .preview-actions')).boundingBox();
    await page.waitForTimeout(600);
    await page.mouse.move(box.x + box.width / 2, box.y - 30);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2, box.y - 30 + i * 40);
    await page.mouse.up();
    await page.waitForSelector('.preview', { state: 'detached' });
  }

  // a program open, far down its board: the row's button carries the row, the icon row's doesn't
  for (const [name, search] of [['row', `${sec}&t=vanderbilt`], ['row-long', '?sort=bowlPct&t=jacksonville-state']]) {
    await go(search);
    const slug = new URLSearchParams(search).get('t');
    const rowHref = await page.getAttribute(`#t-${slug} .panel .save-image`, 'href');
    assert.match(rowHref, new RegExp(`[?&]t=${slug}$`));
    assert.doesNotMatch(await page.getAttribute('.dateline .save-image', 'href'), /[?&]t=/);
    await page.locator(`#t-${slug}`).scrollIntoViewIfNeeded();
    await page.evaluate((id) => document.getElementById(id).scrollIntoView({ block: 'center' }), `t-${slug}`);
    await page.waitForTimeout(300);
    await shot(page, `${name}.${s.name}.jpg`);
  }

  // the row's preview, the open program lit on the card
  await go(`${sec}&t=vanderbilt`);
  await page.click('#t-vanderbilt .panel .save-image');
  await page.waitForSelector('.preview .preview-image');
  await page.waitForFunction(() => document.querySelector('.preview .preview-image')?.complete);
  await page.waitForTimeout(700);
  assert.match(await page.getAttribute('.preview .preview-image', 'src'), /t=vanderbilt/);
  await shot(page, `preview.row.${s.name}.jpg`);
  await page.keyboard.press('Escape');

  // the footer's line
  await go('');
  await page.evaluate(() => document.querySelector('footer').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('footer .credit'), /^Using a number from this page\? Credit it as “Source: All-Time Records, drewhoover\.com\/cfb-all-time-records”\.$/);
  await shot(page, `footer.${s.name}.jpg`);

  await context.close();
  console.log(`${s.name}: shots and checks done`);
}
await browser.close();
