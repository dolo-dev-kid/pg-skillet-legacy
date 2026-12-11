// PG Skillet legacy — local tests against REAL in-memory Mongo
// (mongodb-memory-server). No mockups, no test data left in the repo.
// Run: npm test
//
// The admin PINs here are TEST-ONLY PINs (TEST-PIN-1234, TEST-DAMO-9999,
// TEST-OWNER-5678). They are never real PINs: the real PINs are set by
// Wesley on Render only, never in any committed file.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { MongoMemoryServer } = require('mongodb-memory-server');

// Env BEFORE any src/ requires: src/config.js captures these values
// at require time.
process.env.JWT_SECRET = 'test-only-jwt-secret';
process.env.ADMIN_PIN = 'TEST-PIN-1234';
process.env.DAMO_PIN = 'TEST-DAMO-9999';
process.env.OWNER_PIN = 'TEST-OWNER-5678';
process.env.PORT = '0';

// mongodb-memory-server defaults its data dir to /tmp (a 512 MB tmpfs
// that fills fast and strands orphan mongods). Pin it to the home
// filesystem and wipe it first so every run starts from a clean DB.
const TEST_MONGO_DIR = path.join(process.env.HOME || '/home/hatch', 'workspace', '.pg-skillet-test-tmp', 'mongo-data');
fs.rmSync(TEST_MONGO_DIR, { recursive: true, force: true });
fs.mkdirSync(TEST_MONGO_DIR, { recursive: true });

let mongod;
let base;
let server;
let adminToken;
let damoToken;

function headersWith(token) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

async function pendingSync() {
  const r = await fetch(`${base}/api/tapin-sync`);
  assert.equal(r.status, 200);
  return r.json();
}

function countByKind(items, kind) {
  return items.filter((it) => it.kind === kind).length;
}

async function waitForHealth(timeoutMs = 30000) {
  const start = Date.now();
  for (;;) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) {
        const body = await res.json();
        if (body.db === 'connected') return body;
      }
    } catch (e) { /* not up yet */ }
    if (Date.now() - start > timeoutMs) throw new Error('timed out waiting for connected health');
    await new Promise((r) => setTimeout(r, 250));
  }
}

async function login(pin) {
  return fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
}

function authHeaders() {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` };
}

test.before(async () => {
  mongod = await MongoMemoryServer.create({ instance: { dbPath: TEST_MONGO_DIR } });
  process.env.MONGODB_URI = mongod.getUri();
  // server.js reads config at require time; env must be set first.
  delete require.cache[require.resolve('../src/config.js')];
  const srv = require('../server.js');
  server = srv.server;
  const port = server.address().port;
  base = `http://127.0.0.1:${port}`;
  await waitForHealth();
});

test.after(async () => {
  if (server) await new Promise((r) => server.close(r));
  const mongoose = require('mongoose');
  await mongoose.disconnect().catch(() => {});
  if (mongod) await mongod.stop();
});

test('health ok; page serves with Family Memories section and admin link; /admin serves the admin page', async () => {
  const health = await (await fetch(`${base}/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.app, 'pg-skillet-legacy');
  assert.equal(health.db, 'connected');

  const page = await (await fetch(`${base}/`)).text();
  assert.match(page, /id="memories"/);
  assert.match(page, /Family Memories/);
  assert.match(page, /href="\/admin"/);
  assert.match(page, /Family admin/);

  const adminPage = await fetch(`${base}/admin`);
  assert.equal(adminPage.status, 200);
  const adminHtml = await adminPage.text();
  assert.match(adminHtml, /Family Admin/);
  assert.match(adminHtml, /id="login-form"/);
  assert.match(adminHtml, /Google Photos/);
});

test('admin login gating: wrong PIN 401, empty PIN 401, correct PIN 200 with token; no token 401 on admin routes', async () => {
  const wrong = await login('nope-not-the-pin');
  assert.equal(wrong.status, 401);

  const empty = await login('');
  assert.equal(empty.status, 401);

  const good = await login('TEST-PIN-1234');
  assert.equal(good.status, 200);
  const body = await good.json();
  assert.ok(body.token, 'login returns a token');
  assert.equal(body.role, 'family-admin');
  adminToken = body.token;

  // Owner PIN signs in too, with its own role.
  const owner = await login('TEST-OWNER-5678');
  assert.equal(owner.status, 200);
  const ownerBody = await owner.json();
  assert.ok(ownerBody.token, 'owner login returns a token');
  assert.equal(ownerBody.role, 'owner');

  // No token at all -> 401 on every admin route.
  for (const url of [`${base}/api/admin/blessings`, `${base}/api/admin/memories`]) {
    const r = await fetch(url);
    assert.equal(r.status, 401, url);
  }
  const noTokenPost = await fetch(`${base}/api/admin/memories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'x', text: 'y' }),
  });
  assert.equal(noTokenPost.status, 401);
});

test('admin login refused when ADMIN_PIN is unset', async () => {
  const config = require('../src/config');
  const saved = config.adminPin;
  config.adminPin = '';
  try {
    const r = await login('TEST-PIN-1234');
    assert.equal(r.status, 401);
  } finally {
    config.adminPin = saved;
  }
});

test('owner PIN keeps working when ADMIN_PIN is unset', async () => {
  const config = require('../src/config');
  const saved = config.adminPin;
  config.adminPin = '';
  try {
    const r = await login('TEST-OWNER-5678');
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.role, 'owner');
  } finally {
    config.adminPin = saved;
  }
});

test('damo login: correct PIN 200 with role family-admin-damo; refused when DAMO_PIN unset; other PINs keep working', async () => {
  const good = await login('TEST-DAMO-9999');
  assert.equal(good.status, 200);
  const body = await good.json();
  assert.ok(body.token, 'Damo login returns a token');
  assert.equal(body.role, 'family-admin-damo');
  damoToken = body.token;

  // Damo's token works on admin routes.
  const list = await fetch(`${base}/api/admin/memories`, { headers: headersWith(damoToken) });
  assert.equal(list.status, 200);

  // Damo's login is refused when DAMO_PIN is unset — and the other
  // two PINs keep working.
  const config = require('../src/config');
  const saved = config.damoPin;
  config.damoPin = '';
  try {
    const refused = await login('TEST-DAMO-9999');
    assert.equal(refused.status, 401);
    const seantice = await login('TEST-PIN-1234');
    assert.equal(seantice.status, 200);
    const owner = await login('TEST-OWNER-5678');
    assert.equal(owner.status, 200);
  } finally {
    config.damoPin = saved;
  }
});

test('support links: public GET starts empty; Damo PUT round-trip; validation 400s; 401 without token; public GET shows only what is set', async () => {
  const empty = await (await fetch(`${base}/api/support`)).json();
  assert.deepEqual(empty, {}, 'support starts empty');

  // 401 without a token.
  const noToken = await fetch(`${base}/api/admin/support`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cashApp: '$Damo' }),
  });
  assert.equal(noToken.status, 401);

  // Validation failures (as Damo — she can edit support links).
  const badCases = [
    [{ cashApp: 'x'.repeat(201) }, 'field over 200 chars'],
    [{ cashApp: '<script>' }, 'angle brackets'],
    [{ crypto: 'not-a-list' }, 'crypto not a list'],
    [{ crypto: [{ label: 'BTC', address: 'a' }, { label: 'ETH', address: 'b' }, { label: 'SOL', address: 'c' }, { label: 'DOGE', address: 'd' }, { label: 'LTC', address: 'e' }, { label: 'XRP', address: 'f' }] }, 'more than 5 crypto'],
    [{ crypto: [{ label: 'x'.repeat(41), address: 'a' }] }, 'crypto label over 40 chars'],
    [{ crypto: [{ label: 'BTC', address: '<bad>' }] }, 'crypto angle brackets'],
  ];
  for (const [payload, why] of badCases) {
    const r = await fetch(`${base}/api/admin/support`, {
      method: 'PUT', headers: headersWith(damoToken), body: JSON.stringify(payload),
    });
    assert.equal(r.status, 400, why);
  }

  // Save Cash App + one crypto wallet.
  const saved = await fetch(`${base}/api/admin/support`, {
    method: 'PUT', headers: headersWith(damoToken),
    body: JSON.stringify({ cashApp: '$DamoTest', zelle: '', venmo: '', paypal: '', applePay: '', crypto: [{ label: 'Bitcoin', address: 'bc1qtestaddress' }] }),
  });
  assert.equal(saved.status, 200);
  const savedBody = await saved.json();
  assert.equal(savedBody.cashApp, '$DamoTest');
  assert.equal(savedBody.crypto.length, 1);
  assert.equal(savedBody.crypto[0].label, 'Bitcoin');

  // Public GET shows only what is set.
  const pub = await (await fetch(`${base}/api/support`)).json();
  assert.deepEqual(Object.keys(pub).sort(), ['cashApp', 'crypto']);
  assert.equal(pub.cashApp, '$DamoTest');
  assert.equal(pub.crypto[0].address, 'bc1qtestaddress');

  // PUT without a crypto key keeps the saved wallet.
  const kept = await fetch(`${base}/api/admin/support`, {
    method: 'PUT', headers: headersWith(damoToken),
    body: JSON.stringify({ cashApp: '$DamoTest2', zelle: '', venmo: '', paypal: '', applePay: '' }),
  });
  assert.equal(kept.status, 200);
  const keptBody = await kept.json();
  assert.equal(keptBody.cashApp, '$DamoTest2');
  assert.equal(keptBody.crypto.length, 1, 'crypto kept when the PUT omits it');

  // Clear everything again so the page goes back to its empty state.
  const cleared = await fetch(`${base}/api/admin/support`, {
    method: 'PUT', headers: headersWith(damoToken),
    body: JSON.stringify({ cashApp: '', zelle: '', venmo: '', paypal: '', applePay: '', crypto: [] }),
  });
  assert.equal(cleared.status, 200);
  const clearedPub = await (await fetch(`${base}/api/support`)).json();
  assert.deepEqual(clearedPub, {}, 'public support is empty again after clearing');
});

test('go live links: admin GET starts empty; Damo PUT round-trip; validation 400s; 401 without token; admin page has the Go Live section, public page does not', async () => {
  const empty = await (await fetch(`${base}/api/admin/golive`, { headers: headersWith(damoToken) })).json();
  assert.deepEqual(empty, { links: [] }, 'go live links start empty');

  // 401 without a token.
  const noToken = await fetch(`${base}/api/admin/golive`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ links: [{ label: 'Test', url: 'https://example.com/live' }] }),
  });
  assert.equal(noToken.status, 401);

  // Validation failures (as Damo).
  const badCases = [
    [{ links: 'not-a-list' }, 'links not a list'],
    [{ links: [{ label: 'A', url: 'https://a.example' }, { label: 'B', url: 'https://b.example' }, { label: 'C', url: 'https://c.example' }, { label: 'D', url: 'https://d.example' }] }, 'more than 3 links'],
    [{ links: [{ label: 'x'.repeat(81), url: 'https://example.com/live' }] }, 'label over 80 chars'],
    [{ links: [{ label: 'Test', url: 'not-a-url' }] }, 'non-http url'],
    [{ links: [{ label: '<bad>', url: 'https://example.com/live' }] }, 'angle brackets in label'],
    [{ links: [{ label: 'Test', url: 'https://example.com/<live>' }] }, 'angle brackets in url'],
  ];
  for (const [payload, why] of badCases) {
    const r = await fetch(`${base}/api/admin/golive`, {
      method: 'PUT', headers: headersWith(damoToken), body: JSON.stringify(payload),
    });
    assert.equal(r.status, 400, why);
  }

  // Save two links, then clear back to empty.
  const saved = await fetch(`${base}/api/admin/golive`, {
    method: 'PUT', headers: headersWith(damoToken),
    body: JSON.stringify({ links: [{ label: 'My channel', url: 'https://example.com/live' }, { label: 'Second', url: 'https://second.example/live' }] }),
  });
  assert.equal(saved.status, 200);
  const savedBody = await saved.json();
  assert.equal(savedBody.links.length, 2);
  assert.equal(savedBody.links[0].label, 'My channel');

  const cleared = await fetch(`${base}/api/admin/golive`, {
    method: 'PUT', headers: headersWith(damoToken),
    body: JSON.stringify({ links: [] }),
  });
  assert.equal(cleared.status, 200);
  assert.deepEqual(await cleared.json(), { links: [] });

  // Admin page has the Go Live section with both fixed links;
  // the public page does not.
  const adminHtml = await (await fetch(`${base}/admin`)).text();
  assert.match(adminHtml, /Go Live/);
  assert.match(adminHtml, /tap-in-cakt\.onrender\.com/);
  assert.match(adminHtml, /facebook\.com\/pg\.skillet/);
  assert.match(adminHtml, /id="golive-form"/);
  const page = await (await fetch(`${base}/`)).text();
  assert.doesNotMatch(page, /id="golive-form"/);
});

test('public page renders the Support Damo & the Kids section; admin page has the support form, Tap In sync section, and Damo role label', async () => {
  const page = await (await fetch(`${base}/`)).text();
  assert.match(page, /id="support"/);
  assert.match(page, /Support Damo &amp; the Kids/);
  assert.match(page, /id="support-card"/);
  assert.match(page, /loadSupport\(\)/);

  const adminHtml = await (await fetch(`${base}/admin`)).text();
  assert.match(adminHtml, /id="support-form"/);
  assert.match(adminHtml, /id="crypto-rows"/);
  assert.match(adminHtml, /Support Damo &amp; the Kids/);
  assert.match(adminHtml, /family-admin-damo/);
  assert.match(adminHtml, /Family Administrator — Damo/);
  assert.match(adminHtml, /id="sync-list"/);
  assert.match(adminHtml, /id="announce-form"/);
});

test('tapin sync: blessing, memory, and support changes queue pending items; identical PUT queues nothing; ack marks posted; announce needs admin', async () => {
  const baseline = await pendingSync();
  const baseBlessings = countByKind(baseline, 'blessing');
  const baseMemories = countByKind(baseline, 'memory');
  const baseSupport = countByKind(baseline, 'support');
  const baseAnnounce = countByKind(baseline, 'announcement');

  // A new public blessing queues one 'blessing' item.
  const bless = await fetch(`${base}/api/blessings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'SyncTester', message: 'A blessing for the sync test.' }),
  });
  assert.equal(bless.status, 201);
  const blessBody = await bless.json();

  let items = await pendingSync();
  assert.equal(countByKind(items, 'blessing'), baseBlessings + 1);
  const blessItem = items.find((it) => it.kind === 'blessing' && it.text.includes('SyncTester'));
  assert.ok(blessItem, 'blessing sync item carries the name');
  assert.match(blessItem.text, /A blessing for the sync test/);
  assert.match(blessItem.url, /#blessings$/);
  assert.ok(blessItem.claimToken, 'item carries a claim token');

  // A new memory queues one 'memory' item.
  const mem = await fetch(`${base}/api/admin/memories`, {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ title: 'Sync test memory', text: 'A memory for the sync test.' }),
  });
  assert.equal(mem.status, 201);
  const memBody = await mem.json();

  items = await pendingSync();
  assert.equal(countByKind(items, 'memory'), baseMemories + 1);
  const memItem = items.find((it) => it.kind === 'memory' && it.text.includes('Sync test memory'));
  assert.ok(memItem, 'memory sync item carries the title');
  assert.match(memItem.url, /#memories$/);

  // A support change queues one 'support' item; saving the same
  // values again queues nothing; clearing to empty queues nothing.
  const put1 = await fetch(`${base}/api/admin/support`, {
    method: 'PUT', headers: headersWith(damoToken),
    body: JSON.stringify({ cashApp: '$SyncTest', zelle: '', venmo: '', paypal: '', applePay: '', crypto: [] }),
  });
  assert.equal(put1.status, 200);
  items = await pendingSync();
  assert.equal(countByKind(items, 'support'), baseSupport + 1);
  const supItem = items.find((it) => it.kind === 'support');
  assert.ok(supItem, 'support sync item queued');
  assert.match(supItem.url, /#support$/);

  const put2 = await fetch(`${base}/api/admin/support`, {
    method: 'PUT', headers: headersWith(damoToken),
    body: JSON.stringify({ cashApp: '$SyncTest', zelle: '', venmo: '', paypal: '', applePay: '', crypto: [] }),
  });
  assert.equal(put2.status, 200);
  items = await pendingSync();
  assert.equal(countByKind(items, 'support'), baseSupport + 1, 'identical PUT queues nothing');

  const put3 = await fetch(`${base}/api/admin/support`, {
    method: 'PUT', headers: headersWith(damoToken),
    body: JSON.stringify({ cashApp: '', zelle: '', venmo: '', paypal: '', applePay: '', crypto: [] }),
  });
  assert.equal(put3.status, 200);
  items = await pendingSync();
  assert.equal(countByKind(items, 'support'), baseSupport + 1, 'clearing to empty queues nothing');

  // Wrong claim token -> 404; ack with the right token marks it
  // posted; acking again -> 404.
  const wrongAck = await fetch(`${base}/api/tapin-sync/${blessItem.id}/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ claimToken: 'not-the-token' }),
  });
  assert.equal(wrongAck.status, 404);

  const ack = await fetch(`${base}/api/tapin-sync/${blessItem.id}/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ claimToken: blessItem.claimToken }),
  });
  assert.equal(ack.status, 200);
  const ackAgain = await fetch(`${base}/api/tapin-sync/${blessItem.id}/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ claimToken: blessItem.claimToken }),
  });
  assert.equal(ackAgain.status, 404);

  items = await pendingSync();
  assert.ok(!items.some((it) => it.id === blessItem.id), 'acked item leaves the pending list');
  assert.equal(countByKind(items, 'blessing'), baseBlessings, 'blessing count back to baseline after ack');

  // Announce needs an admin token; with one it queues an item.
  const noTokenAnn = await fetch(`${base}/api/admin/tapin-sync/announce`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Should not queue.' }),
  });
  assert.equal(noTokenAnn.status, 401);
  const badAnn = await fetch(`${base}/api/admin/tapin-sync/announce`, {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ text: '' }),
  });
  assert.equal(badAnn.status, 400);

  const ann = await fetch(`${base}/api/admin/tapin-sync/announce`, {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ text: 'Sync test announcement', url: 'https://pg-skillet-legacy.onrender.com/' }),
  });
  assert.equal(ann.status, 201);
  items = await pendingSync();
  assert.equal(countByKind(items, 'announcement'), baseAnnounce + 1);
  const annItem = items.find((it) => it.kind === 'announcement' && it.text === 'Sync test announcement');
  assert.ok(annItem, 'announcement queued');

  // Admin list shows pending and posted items.
  const adminList = await (await fetch(`${base}/api/admin/tapin-sync`, { headers: authHeaders() })).json();
  assert.ok(Array.isArray(adminList));
  assert.ok(adminList.some((it) => it.id === annItem.id && it.status === 'pending'));
  assert.ok(adminList.some((it) => it.id === blessItem.id && it.status === 'posted'));

  // Clean up the test blessing and memory (their sync items stay in
  // the queue as evidence, except the acked blessing which is posted).
  const delBless = await fetch(`${base}/api/admin/blessings/${blessBody.id}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  assert.equal(delBless.status, 200);
  const delMem = await fetch(`${base}/api/admin/memories/${memBody.id}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  assert.equal(delMem.status, 200);
});

test('damo can add a video memory: link-based, shows publicly, deletes clean', async () => {
  // Damo adds a video memory (a real PG Skillet YouTube link, already
  // on the page's catalog — nothing invented).
  const created = await fetch(`${base}/api/admin/memories`, {
    method: 'POST', headers: headersWith(damoToken),
    body: JSON.stringify({
      title: 'Damo video test',
      text: 'A test video memory from Damo.',
      contributorName: 'Damo',
      mediaType: 'video',
      mediaUrl: 'https://www.youtube.com/watch?v=e49CyDj1bMU',
    }),
  });
  assert.equal(created.status, 201);
  const body = await created.json();
  assert.equal(body.mediaType, 'video');
  assert.equal(body.contributorName, 'Damo');
  assert.equal(body.mediaUrl, 'https://www.youtube.com/watch?v=e49CyDj1bMU');

  // It shows on the public list right away.
  const pub = await (await fetch(`${base}/api/memories`)).json();
  assert.ok(pub.some((m) => m.id === body.id && m.title === 'Damo video test' && m.mediaType === 'video'));

  // The public page embeds YouTube video memories inline.
  const page = await (await fetch(`${base}/`)).text();
  assert.match(page, /youTubeEmbed/);
  assert.match(page, /Watch on YouTube/);

  // And the admin panel has the video-first form — nothing to add
  // lives on the public page.
  const adminHtml = await (await fetch(`${base}/admin`)).text();
  assert.match(adminHtml, /Add a video or memory/);
  assert.match(adminHtml, /A video \(YouTube, Facebook, or Drive link\)/);
  assert.match(adminHtml, /Shared by \(who it is from\)/);
  assert.doesNotMatch(page, /id="memory-form"/);

  // Delete it again — the test entry leaves nothing behind.
  const del = await fetch(`${base}/api/admin/memories/${body.id}`, {
    method: 'DELETE', headers: headersWith(damoToken),
  });
  assert.equal(del.status, 200);
  const after = await (await fetch(`${base}/api/memories`)).json();
  assert.ok(!after.some((m) => m.id === body.id));
});

test('memories: create/list/delete as admin; validation 400s; public list', async () => {
  // Public list starts empty.
  const empty = await (await fetch(`${base}/api/memories`)).json();
  assert.deepEqual(empty, []);

  // Validation failures.
  const badCases = [
    [{ text: 'no title' }, 'missing title'],
    [{ title: 'no text' }, 'missing text'],
    [{ title: 't', text: 'x', mediaType: 'audio' }, 'bad mediaType'],
    [{ title: 't', text: 'x', mediaUrl: 'not-a-url' }, 'bad mediaUrl'],
    [{ title: 't', text: 'x', mediaUrl: 'ftp://example.com/x.jpg' }, 'non-http mediaUrl'],
  ];
  for (const [payload, why] of badCases) {
    const r = await fetch(`${base}/api/admin/memories`, {
      method: 'POST', headers: authHeaders(), body: JSON.stringify(payload),
    });
    assert.equal(r.status, 400, why);
  }

  // Create a photo memory and a story memory.
  const photo = await fetch(`${base}/api/admin/memories`, {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({
      title: 'Joe at the cookout',
      text: 'The day he held court at the grill.',
      contributorName: 'Seantice',
      mediaType: 'photo',
      mediaUrl: 'https://photos.example.com/cookout.jpg',
    }),
  });
  assert.equal(photo.status, 201);
  const photoBody = await photo.json();
  assert.equal(photoBody.title, 'Joe at the cookout');
  assert.equal(photoBody.mediaType, 'photo');

  const story = await fetch(`${base}/api/admin/memories`, {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ title: 'His laugh', text: 'Nobody laughed like Joe.' }),
  });
  assert.equal(story.status, 201);
  const storyBody = await story.json();
  assert.equal(storyBody.contributorName, 'Seantice', 'contributor defaults to Seantice');
  assert.equal(storyBody.mediaType, 'memory');

  // Public list shows both, newest first.
  const list = await (await fetch(`${base}/api/memories`)).json();
  assert.equal(list.length, 2);
  assert.equal(list[0].title, 'His laugh');

  // Admin list works too.
  const adminList = await (await fetch(`${base}/api/admin/memories`, { headers: authHeaders() })).json();
  assert.equal(adminList.length, 2);

  // Delete without a token -> 401; delete with token -> 200; delete again -> 404.
  const noTokenDel = await fetch(`${base}/api/admin/memories/${photoBody.id}`, { method: 'DELETE' });
  assert.equal(noTokenDel.status, 401);
  const del = await fetch(`${base}/api/admin/memories/${photoBody.id}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  assert.equal(del.status, 200);
  const delAgain = await fetch(`${base}/api/admin/memories/${photoBody.id}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  assert.equal(delAgain.status, 404);

  const after = await (await fetch(`${base}/api/memories`)).json();
  assert.equal(after.length, 1);
  assert.equal(after[0].title, 'His laugh');
});

test('blessings: admin list and delete gating; public endpoints unchanged', async () => {
  const created = await fetch(`${base}/api/blessings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Tester', message: 'Rest easy, Joe.' }),
  });
  assert.equal(created.status, 201);
  const saved = await created.json();

  const adminList = await (await fetch(`${base}/api/admin/blessings`, { headers: authHeaders() })).json();
  assert.equal(adminList.length, 1);
  assert.equal(adminList[0].name, 'Tester');

  const noTokenDel = await fetch(`${base}/api/admin/blessings/${saved.id}`, { method: 'DELETE' });
  assert.equal(noTokenDel.status, 401);

  const del = await fetch(`${base}/api/admin/blessings/${saved.id}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  assert.equal(del.status, 200);

  const after = await (await fetch(`${base}/api/blessings`)).json();
  assert.deepEqual(after, []);

  const delAgain = await fetch(`${base}/api/admin/blessings/${saved.id}`, {
    method: 'DELETE', headers: authHeaders(),
  });
  assert.equal(delAgain.status, 404);
});
