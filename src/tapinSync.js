// PG Skillet legacy — Tap In sync outbox helper.
//
// queueTapInSync(kind, text, url) records one pending item for the
// Tap In poster (the daily Tap In run, posting as Dolo45). It is
// fire-and-forget safe: a queue failure is logged and swallowed, so
// it can never break the page action that triggered it (a blessing,
// a memory, a support-links save). This server never posts to Tap In
// itself — it has no Tap In credentials.
const crypto = require('crypto');
const { TapInSync, TAPIN_SYNC_KINDS } = require('./models');

async function queueTapInSync(kind, text, url) {
  try {
    if (!TAPIN_SYNC_KINDS.includes(kind)) return null;
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean) return null;
    const item = await TapInSync.create({
      kind,
      text: clean.slice(0, 500),
      url: typeof url === 'string' ? url.trim().slice(0, 1000) : '',
      claimToken: crypto.randomBytes(16).toString('hex'),
      status: 'pending',
    });
    return item;
  } catch (err) {
    console.error('[pg-skillet-legacy] Tap In sync queue failed', err.message);
    return null;
  }
}

module.exports = { queueTapInSync };
