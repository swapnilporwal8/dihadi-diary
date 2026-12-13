'use strict';
// The shared-book API and routes of server.js, against a real listening server on a free port.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-test-'));
process.env.DEMO_SHARED = '1';
process.env.DATA_DIR = dir;
process.env.BOOK_MAX_BYTES = '200000';
const { server } = require('../server');

let base;
test.before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
test.after(() => new Promise((r) => server.close(r)));

const book = (extra = {}) => ({
  v: 3, users: { w1: { id: 'w1', role: 'worker', name: 'टेस्ट', phone: '9000000001', code: 'TEST22', pin: { salt: 's', hash: 'h' } } },
  links: [], diaries: { w1: { name: 'टेस्ट', entries: [], log: [] } }, reminders: [], ...extra,
});
const post = (body, headers = { 'Content-Type': 'application/json', 'X-Diary': '4' }) =>
  fetch(base + '/api/book', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('empty server reports rev 0', async () => {
  const r = await fetch(base + '/api/book?since=0');
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(await r.json(), { rev: 0, tag: null });
});

test('writes need the X-Diary header and JSON', async () => {
  assert.strictEqual((await post({ rev: 0, tag: 'a', data: book() }, { 'Content-Type': 'application/json' })).status, 400);
  assert.strictEqual((await post('not json')).status, 400);
  assert.strictEqual((await post({ rev: 0, tag: 'a', data: { users: [] } })).status, 400);
  assert.strictEqual((await post({ rev: 0, tag: 'a', data: book({ users: { x: { id: 'y', role: 'worker', phone: '1', pin: {} } } }) })).status, 400);
});

test('first write seeds the book, a stale write gets 409 with the current copy', async () => {
  let r = await post({ rev: 0, tag: 'phone-a', data: book() });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(await r.json(), { rev: 1, tag: 'phone-a' });
  r = await post({ rev: 0, tag: 'phone-b', data: book() });
  assert.strictEqual(r.status, 409);
  const c = await r.json();
  assert.strictEqual(c.rev, 1); assert.strictEqual(c.tag, 'phone-a'); assert.ok(c.data.users.w1);
  r = await post({ rev: 1, tag: 'phone-b', data: book({ reminders: [] }) });
  assert.deepStrictEqual(await r.json(), { rev: 2, tag: 'phone-b' });
});

test('reads send data only when the phone is behind', async () => {
  const cur = await (await fetch(base + '/api/book?since=2')).json();
  assert.deepStrictEqual(cur, { rev: 2, tag: 'phone-b' });
  const old = await (await fetch(base + '/api/book?since=1')).json();
  assert.strictEqual(old.rev, 2); assert.ok(old.data);
  const r = await fetch(base + '/api/book');
  assert.strictEqual(r.headers.get('cache-control'), 'no-store');
});

test('the book is saved to disk', () => {
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'book.json'), 'utf8'));
  assert.strictEqual(saved.rev, 2);
});

test('an oversized book is refused with 413', async () => {
  const big = book({ reminders: [{ pad: 'x'.repeat(250000) }] });
  const r = await post({ rev: 2, tag: 'big', data: big });
  assert.strictEqual(r.status, 413);
});

test('app is served in shared mode with manifest and security headers', async () => {
  const r = await fetch(base + '/');
  const html = await r.text();
  assert.match(html, /<html lang="hi" data-server>/);
  assert.match(html, /rel="manifest"/);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
  for (const p of ['/manifest.webmanifest', '/sw.js', '/icon-192.png', '/icon-512.png', '/icon.svg', '/health']) assert.strictEqual((await fetch(base + p)).status, 200, p);
});

test('no files outside the public folders', async () => {
  for (const p of ['/..%2fserver.js', '/%2e%2e/package.json', '/../data/book.json']) {
    const r = await fetch(base + p);
    assert.ok([403, 404].includes(r.status), `${p} -> ${r.status}`);
  }
});

test('Round 2 app still works at /v1', async () => {
  assert.strictEqual((await fetch(base + '/v1/')).status, 200);
  const s = await (await fetch(base + '/api/state')).json();
  assert.strictEqual(s.worker.name, 'रमेश');
});
