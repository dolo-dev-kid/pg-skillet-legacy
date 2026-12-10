// PG Skillet legacy — family admin API (Seantice Fuller, PIN at /admin).
//   POST   /api/admin/login — { pin } -> { token } (7-day session)
//   GET    /api/admin/blessings — newest first
//   DELETE /api/admin/blessings/:id
//   GET    /api/admin/memories — newest first
//   POST   /api/admin/memories — { title, text, contributorName?, mediaType?, mediaUrl? }
//   DELETE /api/admin/memories/:id
// Every route except login requires the admin JWT (see src/auth.js).
// The PIN is never logged and never echoed back.
const express = require('express');
const config = require('../config');
const { Blessing, Memory, MEDIA_TYPES } = require('../models');
const { isConnected } = require('../db');
const { adminEnabled, signAdminToken, requireAdmin } = require('../auth');

const router = express.Router();

function publicBlessing(b) {
  return { id: String(b._id), name: b.name, message: b.message, createdAt: b.createdAt };
}

function publicMemory(m) {
  return {
    id: String(m._id),
    title: m.title,
    text: m.text,
    contributorName: m.contributorName,
    mediaType: m.mediaType,
    mediaUrl: m.mediaUrl || '',
    createdAt: m.createdAt,
  };
}

function needDb(res) {
  if (!isConnected()) {
    res.status(503).json({ error: 'The database is still connecting — please try again in a moment.' });
    return true;
  }
  return false;
}

// Login: wrong PIN, missing PIN, or no PIN configured all answer the
// same 401 — never say which one it was.
router.post('/login', (req, res) => {
  const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
  if (!adminEnabled() || !pin || pin !== config.adminPin) {
    return res.status(401).json({ error: 'That PIN did not work.' });
  }
  return res.json({ token: signAdminToken() });
});

router.get('/blessings', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  try {
    const rows = await Blessing.find().sort({ createdAt: -1 }).limit(200).lean();
    return res.json(rows.map(publicBlessing));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/admin/blessings failed', err.message);
    return res.status(500).json({ error: 'Could not load blessings right now.' });
  }
});

router.delete('/blessings/:id', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  try {
    const deleted = await Blessing.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'That blessing was not found.' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[pg-skillet-legacy] DELETE /api/admin/blessings failed', err.message);
    return res.status(500).json({ error: 'Could not delete that blessing right now.' });
  }
});

router.get('/memories', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  try {
    const rows = await Memory.find().sort({ createdAt: -1 }).limit(200).lean();
    return res.json(rows.map(publicMemory));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/admin/memories failed', err.message);
    return res.status(500).json({ error: 'Could not load memories right now.' });
  }
});

function isHttpUrl(v) {
  return /^https?:\/\/\S+$/i.test(v);
}

router.post('/memories', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  const body = req.body || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const contributorName = typeof body.contributorName === 'string' && body.contributorName.trim()
    ? body.contributorName.trim() : 'Seantice';
  const mediaType = typeof body.mediaType === 'string' ? body.mediaType : 'memory';
  const mediaUrl = typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : '';

  if (!title) return res.status(400).json({ error: 'Give the memory a title.' });
  if (!text) return res.status(400).json({ error: 'Write the memory itself.' });
  if (title.length > 120) return res.status(400).json({ error: 'Keep the title to 120 characters or fewer.' });
  if (text.length > 2000) return res.status(400).json({ error: 'Keep the memory to 2000 characters or fewer.' });
  if (contributorName.length > 80) return res.status(400).json({ error: 'Keep the name to 80 characters or fewer.' });
  if (!MEDIA_TYPES.includes(mediaType)) {
    return res.status(400).json({ error: 'Pick photo, video, or memory.' });
  }
  if (mediaUrl && !isHttpUrl(mediaUrl)) {
    return res.status(400).json({ error: 'The media link must start with http:// or https://.' });
  }
  if (mediaUrl.length > 1000) return res.status(400).json({ error: 'That link is too long.' });

  try {
    const saved = await Memory.create({ title, text, contributorName, mediaType, mediaUrl });
    return res.status(201).json(publicMemory(saved));
  } catch (err) {
    console.error('[pg-skillet-legacy] POST /api/admin/memories failed', err.message);
    return res.status(500).json({ error: 'That memory did not save — please try again.' });
  }
});

router.delete('/memories/:id', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  try {
    const deleted = await Memory.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'That memory was not found.' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[pg-skillet-legacy] DELETE /api/admin/memories failed', err.message);
    return res.status(500).json({ error: 'Could not delete that memory right now.' });
  }
});

module.exports = router;
