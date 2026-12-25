// PG Skillet legacy page — Wesley Robinson, Dolo45. Memorial / legacy
// site for Joseph Prince George Fuller (PG Skillet), Prince George's
// County battle rapper who died Nov 25, 2026 of cancer.
//
// Node + Express + MongoDB (Mongoose), same shape as the Dolo45 fan
// page: the server starts and serves the page + /health even if Mongo
// is briefly down (never exit on a database hiccup). Blessings live in
// Mongo (db 'pg-skillet-legacy' on the shared Tap In Atlas cluster).
// The GoFundMe section is a placeholder on purpose — the family is
// choosing the right person to receive it, and no link exists yet.
// Family admin: Seantice Fuller (head administrator) signs in with
// her personal PIN at /admin (ADMIN_PIN env); Wesley signs in with
// his own OWNER_PIN; Damo (Joe's wife, family administrator) signs
// in with her own DAMO_PIN. All three add Family Memories, remove
// blessings, and edit the support links for Damo and the kids.
require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const config = require('./src/config');
const { connectDb, dbStatus } = require('./src/db');

const app = express();

app.use(cors());
// Link-preview thumbnail (Facebook/Messenger/Twitter og:image).
app.get('/og-thumbnail.jpg', (req, res) => {
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
  res.send(Buffer.from(require('./src/ogImage'), 'base64'));
});

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// /health and /api/health — db status, never crashes when Mongo is down.
function healthPayload() {
  return { ok: true, db: dbStatus(), app: 'pg-skillet-legacy' };
}
app.get('/health', (req, res) => res.json(healthPayload()));
app.get('/api/health', (req, res) => res.json(healthPayload()));

app.use('/api', require('./src/routes/track'));
app.use('/api', require('./src/routes/blessings'));
app.use('/api', require('./src/routes/memories'));
app.use('/api', require('./src/routes/support'));
app.use('/api', require('./src/routes/tapinSync'));
app.use('/api/admin', require('./src/routes/admin'));

// Family admin page — explicit route so /admin serves admin.html
// (express.static would not map a bare /admin path to the file).
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Page fallback — everything else serves the legacy page.
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// JSON errors, never HTML stack traces.
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Bad JSON' });
  }
  console.error('server error', err);
  return res.status(500).json({ error: 'Something went wrong' });
});

// Start listening FIRST, then connect to Mongo in the background.
const server = app.listen(config.port, () => {
  console.log(`[pg-skillet-legacy] listening on ${config.port}`);
  connectDb();
});

module.exports = { app, server };
