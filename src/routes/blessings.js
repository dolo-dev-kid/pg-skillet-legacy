// PG Skillet legacy — blessings API.
//   GET  /api/blessings — newest first (max 200)
//   POST /api/blessings — { name, message }, both required, capped.
const express = require('express');
const { Blessing } = require('../models');
const { isConnected } = require('../db');
const config = require('../config');
const { queueTapInSync } = require('../tapinSync');

const router = express.Router();

function publicBlessing(b) {
  return {
    id: String(b._id),
    name: b.name,
    message: b.message,
    createdAt: b.createdAt,
  };
}

router.get('/blessings', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'Blessings are unavailable right now — please try again in a bit.' });
  }
  try {
    const rows = await Blessing.find().sort({ createdAt: -1 }).limit(200).lean();
    return res.json(rows.map(publicBlessing));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/blessings failed', err.message);
    return res.status(500).json({ error: 'Could not load blessings right now.' });
  }
});

router.post('/blessings', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'Blessings are unavailable right now — please try again in a bit.' });
  }
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!name || !message) {
    return res.status(400).json({ error: 'Please add both your name and a blessing.' });
  }
  if (name.length > 80) {
    return res.status(400).json({ error: 'Please keep your name to 80 characters or fewer.' });
  }
  if (message.length > 1000) {
    return res.status(400).json({ error: 'Please keep your blessing to 1000 characters or fewer.' });
  }
  try {
    const ref = String((req.body && req.body.ref) || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24) || 'DOLO45';
    const saved = await Blessing.create({ name, message, ref });
    // Queue it for Tap In so the family only manages this one page.
    const excerpt = message.length > 280 ? message.slice(0, 280) + '…' : message;
    await queueTapInSync(
      'blessing',
      `New blessing for PG Skillet from ${name}: “${excerpt}”`,
      `${config.publicUrl}/#blessings`,
    );
    return res.status(201).json(publicBlessing(saved));
  } catch (err) {
    console.error('[pg-skillet-legacy] POST /api/blessings failed', err.message);
    return res.status(500).json({ error: 'Your blessing did not save — please try again.' });
  }
});

module.exports = router;
