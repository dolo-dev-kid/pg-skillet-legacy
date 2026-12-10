// PG Skillet legacy — local tests against REAL in-memory Mongo
// (mongodb-memory-server). No mockups, no test data left in the repo.
// Run: npm test
//
// The admin PIN here is a TEST-ONLY PIN (TEST-PIN-1234). It is never
// a real PIN: the real ADMIN_PIN is set by Wesley on Render only,
// never in any committed file.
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
