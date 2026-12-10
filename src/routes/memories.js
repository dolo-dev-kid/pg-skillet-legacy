// PG Skillet legacy — public Family Memories API.
//   GET /api/memories — newest first (max 200). Anyone can read.
const express = require('express');
const { Memory } = require('../models');
const { isConnected } = require('../db');

const router = express.Router();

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

router.get('/memories', async (req, res) => {
  if (!isConnected()) {
    return res.status(503).json({ error: 'Memories are unavailable right now — please try again in a bit.' });
  }
  try {
    const rows = await Memory.find().sort({ createdAt: -1 }).limit(200).lean();
    return res.json(rows.map(publicMemory));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/memories failed', err.message);
    return res.status(500).json({ error: 'Could not load memories right now.' });
  }
});

module.exports = router;
