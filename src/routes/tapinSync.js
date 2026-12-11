// PG Skillet legacy — Tap In sync outbox, public read side.
//   GET  /api/tapin-sync — pending items, oldest first, for the Tap
//        In poster (the daily Tap In run, posting as Dolo45). The text
//        is already public on the legacy page. Each item carries its
//        claimToken, which only authorizes marking that one item
//        posted — it grants no admin access and reveals no secret.
//   POST /api/tapin-sync/:id/ack — { claimToken } marks one pending
//        item posted. Wrong token, missing item, or an already-posted
//        item all answer 404 — never say which one it was.
const express = require('express');
const { TapInSync } = require('../models');
const { isConnected } = require('../db');

const router = express.Router();

function publicSyncItem(it) {
  return {
    id: String(it._id),
    kind: it.kind,
    text: it.text,
    url: it.url || '',
    claimToken: it.claimToken,
    createdAt: it.createdAt,
  };
}

router.get('/tapin-sync', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'Tap In sync is unavailable right now — please try again in a bit.' });
  }
  try {
    const rows = await TapInSync.find({ status: 'pending' }).sort({ createdAt: 1 }).limit(50).lean();
    return res.json(rows.map(publicSyncItem));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/tapin-sync failed', err.message);
    return res.status(500).json({ error: 'Could not load the Tap In sync queue right now.' });
  }
});

router.post('/tapin-sync/:id/ack', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'Tap In sync is unavailable right now — please try again in a bit.' });
  }
  const token = typeof req.body?.claimToken === 'string' ? req.body.claimToken : '';
  if (!token) return res.status(404).json({ error: 'That sync item was not found.' });
  try {
    const updated = await TapInSync.findOneAndUpdate(
      { _id: req.params.id, status: 'pending', claimToken: token },
      { status: 'posted', postedAt: new Date() },
      { new: true },
    ).lean();
    if (!updated) return res.status(404).json({ error: 'That sync item was not found.' });
    return res.json({ ok: true });
  } catch (err) {
    return res.status(404).json({ error: 'That sync item was not found.' });
  }
});

module.exports = router;
