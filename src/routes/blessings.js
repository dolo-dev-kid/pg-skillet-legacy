// PG Skillet legacy — blessings API.
//   GET  /api/blessings — newest first (max 200)
//   POST /api/blessings — { name, message }, both required, capped.
const express = require('express');
const Blessing = require('../models');
const { isConnected } = require('../db');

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
    const saved = await Blessing.create({ name, message });
    return res.status(201).json(publicBlessing(saved));
  } catch (err) {
    console.error('[pg-skillet-legacy] POST /api/blessings failed', err.message);
    return res.status(500).json({ error: 'Your blessing did not save — please try again.' });
  }
});

// TEMPORARY — added 10 Dec 2026 only to delete the one test blessing left
// by the launch check. REMOVE this route (and redeploy) once the board is empty.
router.delete('/blessings/:id', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'Blessings are unavailable right now — please try again in a bit.' });
  }
  try {
    const r = await Blessing.deleteOne({ _id: req.params.id });
    if (!r.deletedCount) return res.status(404).json({ error: 'Not found.' });
    return res.json({ ok: true });
  } catch (err) {
    console.error('[pg-skillet-legacy] DELETE /api/blessings failed', err.message);
    return res.status(500).json({ error: 'Could not delete right now.' });
  }
});

module.exports = router;
