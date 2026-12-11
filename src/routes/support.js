// PG Skillet legacy — public support-links API.
//   GET /api/support — the ways people can send money to Damo and
//   Joe's kids. Only methods that are actually set are returned;
//   anything empty is left out entirely, so the page never shows a
//   blank or made-up payment detail. Damo fills these in from /admin.
const express = require('express');
const { SupportLinks } = require('../models');
const { isConnected } = require('../db');

const router = express.Router();

function publicSupportLinks(doc) {
  const out = {};
  if (!doc) return out;
  for (const field of ['cashApp', 'zelle', 'venmo', 'paypal', 'applePay']) {
    const v = typeof doc[field] === 'string' ? doc[field].trim() : '';
    if (v) out[field] = v;
  }
  const crypto = Array.isArray(doc.crypto) ? doc.crypto : [];
  const kept = crypto
    .map((c) => ({ label: (c.label || '').trim(), address: (c.address || '').trim() }))
    .filter((c) => c.address);
  if (kept.length) out.crypto = kept;
  return out;
}

router.get('/support', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'Support links are unavailable right now — please try again in a bit.' });
  }
  try {
    const doc = await SupportLinks.findOne({ key: 'support' }).lean();
    return res.json(publicSupportLinks(doc));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/support failed', err.message);
    return res.status(500).json({ error: 'Could not load support links right now.' });
  }
});

module.exports = router;
