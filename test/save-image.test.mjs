// "Save image": which image each button hands over, and what the page's HTML says before any script runs.
// Run with `pnpm test`, after `pnpm run build` (the HTML checks read dist/index.html).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let vite, F, S, html;
before(async () => {
  // the site's own modules, through vite so the JSON imports resolve, as the prerender and gen:og load them
  vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'warn' });
  F = await vite.ssrLoadModule('/src/lib/football.js');
  S = await vite.ssrLoadModule('/src/lib/share.js');
  html = readFileSync(resolve(ROOT, 'dist/index.html'), 'utf8');
});
after(() => vite?.close());

const q = (search) => F.parseUrl(search);

test('the page as it arrives has the button as a plain link to the default board’s card', () => {
  const link = html.match(/<a class="save-image[^"]*"[^>]*>/)?.[0];
  assert.ok(link, 'no Save image link in dist/index.html');
  assert.match(link, /href="\/cfb-all-time-records\/og\.png"/);
  assert.match(link, /download="cfb-all-time-records\.png"/);
  // the words, after the picture
  assert.match(html, /<a class="save-image in-row"[^>]*><svg[\s\S]*?<\/svg>Save image<\/a>/);
});

test('the page’s button is in the icon row, and the sentence is only the sentence', () => {
  // on a site whose lead is centered the button is in the icon row (Drew, 2026-11-30)
  const row = html.match(/<span class="dateline-acts">([\s\S]*?)<\/span><\/div>/)?.[1];
  assert.ok(row, 'no icon row');
  assert.match(row, /<a class="save-image in-row" href="\/cfb-all-time-records\/og\.png"/);
  const sentence = html.match(/<p class="sentence">([\s\S]*?)<\/p>/)?.[1];
  assert.ok(sentence, 'no sentence');
  assert.doesNotMatch(sentence, /save-image/);
});

test('the footer says how to credit a number, with the site’s address', () => {
  const credit = html.match(/<p class="credit">([\s\S]*?)<\/p>/)?.[1];
  assert.ok(credit, 'no credit line in the footer');
  assert.equal(
    credit.replace(/<!-- -->|<[^>]+>/g, ''),
    'Using a number from this page? Credit it as “Source: All-Time Records, drewhoover.com/cfb-all-time-records”.',
  );
  assert.ok(html.indexOf('<p class="credit">') > html.indexOf('<footer'), 'the line is in the footer');
});

test('the default board hands over the card its link unfurls with, og.png', () => {
  assert.deepEqual(S.footballImage(F.DEFAULT), { path: 'og.png', file: 'cfb-all-time-records.png' });
  // a default spelled out is still the default board
  assert.equal(S.footballImage(q('?sort=wins&games=all')).path, 'og.png');
});

test('any other board hands over the worker’s card of that board', () => {
  const sec = q('?sort=winPct&conf=SEC&since=1978');
  assert.equal(S.footballImage(sec).path, `share/og.png${F.toUrl(sec)}`);
  assert.equal(S.footballImage(sec).file, 'cfb-all-time-records-sort-winPct-since-1978-conf-SEC.png');
});

test('the icon row’s button leaves the open program out; the open row’s carries it', () => {
  const open = q('?sort=winPct&conf=SEC&t=vanderbilt');
  assert.equal(open.t, 'vanderbilt');
  const board = S.footballImage(S.boardOnly(open));
  const row = S.footballImage(open);
  assert.doesNotMatch(board.path, /[?&]t=/);
  assert.match(row.path, /^share\/og\.png\?.*\bt=vanderbilt\b/);
  assert.match(row.file, /-t-vanderbilt\.png$/);
  // a program open on the default board: the row's card is drawn, the icon row's is the default board's file
  assert.equal(S.footballImage(S.boardOnly(q('?t=alabama'))).path, 'og.png');
  assert.equal(S.footballImage(q('?t=alabama')).path, 'share/og.png?t=alabama');
});

test('no state hands over another state’s card: og.png is the default board’s alone', () => {
  // every board the sentence can say, with and without a program open
  for (const sort of F.SORT_KEYS)
    for (const conf of [null, ...F.CONFERENCES])
      for (const t of [null, 'alabama']) {
        const state = { ...F.DEFAULT, sort, conf, t };
        const { path } = S.footballImage(state);
        if (F.toUrl(state) === '') assert.equal(path, 'og.png');
        else assert.equal(path, `share/og.png${F.toUrl(state)}`);
      }
});
