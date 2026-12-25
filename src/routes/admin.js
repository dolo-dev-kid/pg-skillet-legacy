// PG Skillet legacy — family admin API (Seantice Fuller, Damo, and
// Wesley the owner; each signs in with their own PIN at /admin).
//   POST   /api/admin/login — { pin } -> { token } (7-day session)
//   GET    /api/admin/blessings — newest first
//   DELETE /api/admin/blessings/:id
//   GET    /api/admin/memories — newest first
//   POST   /api/admin/memories — { title, text, contributorName?, mediaType?, mediaUrl? }
//   DELETE /api/admin/memories/:id
//   GET    /api/admin/support — the support links as saved (incl. empty fields)
//   PUT    /api/admin/support — { cashApp?, zelle?, venmo?, paypal?, applePay?, crypto? [{ label, address }] }
//   GET    /api/admin/golive — Damo's own livestream destinations (up to 3)
//   PUT    /api/admin/golive — { links? [{ label, url }] }
// Every route except login requires the admin JWT (see src/auth.js).
// The PIN is never logged and never echoed back.
const express = require('express');
const { Blessing, Memory, SupportLinks, GoLiveLinks, TapInSync, MEDIA_TYPES } = require('../models');
const { isConnected } = require('../db');
const config = require('../config');
const { signAdminToken, requireAdmin, checkPin } = require('../auth');
const { queueTapInSync } = require('../tapinSync');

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
  const role = checkPin(pin);
  if (!role) {
    return res.status(401).json({ error: 'That PIN did not work.' });
  }
  return res.json({ token: signAdminToken(role), role });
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
    // Queue it for Tap In so the family only manages this one page.
    await queueTapInSync(
      'memory',
      `New family memory on PG Skillet's legacy page: ${title}`,
      `${config.publicUrl}/#memories`,
    );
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

// Support links — the ways people can send money to Damo and Joe's
// kids. Any admin (Seantice, Damo, or Wesley) can edit them. Every
// field is plain text Damo types in herself: a handle, a phone or
// email, or a link — nothing is invented, and anything left blank
// simply does not show on the public page.
const SUPPORT_TEXT_FIELDS = ['cashApp', 'zelle', 'venmo', 'paypal', 'applePay'];

function cleanSupportField(v) {
  if (typeof v !== 'string') return '';
  return v.trim();
}

function supportDocShape(doc) {
  return {
    cashApp: doc.cashApp || '',
    zelle: doc.zelle || '',
    venmo: doc.venmo || '',
    paypal: doc.paypal || '',
    applePay: doc.applePay || '',
    crypto: (Array.isArray(doc.crypto) ? doc.crypto : []).map((c) => ({
      label: c.label || '',
      address: c.address || '',
    })),
  };
}

router.get('/support', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  try {
    const doc = await SupportLinks.findOne({ key: 'support' }).lean();
    return res.json(supportDocShape(doc || {}));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/admin/support failed', err.message);
    return res.status(500).json({ error: 'Could not load support links right now.' });
  }
});

router.put('/support', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  const body = req.body || {};
  const values = {};
  for (const field of SUPPORT_TEXT_FIELDS) {
    const v = cleanSupportField(body[field]);
    if (v.length > 200) {
      return res.status(400).json({ error: `Keep ${field} to 200 characters or fewer.` });
    }
    if (/[<>]/.test(v)) {
      return res.status(400).json({ error: `That ${field} value is not allowed.` });
    }
    values[field] = v;
  }
  // What is actually set, before this save — used for the Tap In queue
  // (only a real change to a non-empty set gets announced).
  let before = null;
  try {
    before = await SupportLinks.findOne({ key: 'support' }).lean();
  } catch (err) {
    before = null;
  }
  const setFieldsOf = (doc) => {
    const out = {};
    for (const field of SUPPORT_TEXT_FIELDS) {
      if (doc && doc[field]) out[field] = doc[field];
    }
    if (doc && Array.isArray(doc.crypto) && doc.crypto.length) {
      out.crypto = doc.crypto.filter((c) => c && c.address);
    }
    return out;
  };
  const beforeSet = setFieldsOf(before);

  let crypto = [];
  if (body.crypto !== undefined) {
    if (!Array.isArray(body.crypto)) {
      return res.status(400).json({ error: 'Crypto wallets must be a list.' });
    }
    if (body.crypto.length > 5) {
      return res.status(400).json({ error: 'Keep it to 5 crypto wallets or fewer.' });
    }
    for (const entry of body.crypto) {
      const label = cleanSupportField(entry && entry.label);
      const address = cleanSupportField(entry && entry.address);
      if (label.length > 40) {
        return res.status(400).json({ error: 'Keep a crypto label to 40 characters or fewer.' });
      }
      if (address.length > 200) {
        return res.status(400).json({ error: 'Keep a crypto address to 200 characters or fewer.' });
      }
      if (/[<>]/.test(label) || /[<>]/.test(address)) {
        return res.status(400).json({ error: 'That crypto wallet value is not allowed.' });
      }
      if (address) crypto.push({ label, address });
    }
  } else {
    // No crypto key in the body: keep whatever is already saved.
    crypto = (before && Array.isArray(before.crypto)) ? before.crypto.map((c) => ({
      label: c.label || '',
      address: c.address || '',
    })) : [];
  }

  try {
    const saved = await SupportLinks.findOneAndUpdate(
      { key: 'support' },
      { ...values, crypto, updatedAt: new Date() },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
    // Queue it for Tap In — but only if the saved set is non-empty and
    // actually changed, so saving the same links twice stays quiet and
    // clearing everything does not announce an empty page.
    const afterSet = setFieldsOf(saved);
    if (Object.keys(afterSet).length > 0 && JSON.stringify(afterSet) !== JSON.stringify(beforeSet)) {
      await queueTapInSync(
        'support',
        'Support Damo & the kids — new ways to send help are on PG Skillet’s legacy page',
        `${config.publicUrl}/#support`,
      );
    }
    return res.json(supportDocShape(saved));
  } catch (err) {
    console.error('[pg-skillet-legacy] PUT /api/admin/support failed', err.message);
    return res.status(500).json({ error: 'Those support links did not save — please try again.' });
  }
});

// Go Live links — Damo's own livestream destinations (up to 3).
// Admin-only, never public, never queued to Tap In.
function goLiveDocShape(doc) {
  return {
    links: (Array.isArray(doc && doc.links) ? doc.links : []).map((l) => ({
      label: l.label || '',
      url: l.url || '',
    })),
  };
}

router.get('/golive', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  try {
    const doc = await GoLiveLinks.findOne({ key: 'golive' }).lean();
    return res.json(goLiveDocShape(doc || {}));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/admin/golive failed', err.message);
    return res.status(500).json({ error: 'Could not load Go Live links right now.' });
  }
});

router.put('/golive', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  const body = req.body || {};
  if (!Array.isArray(body.links)) {
    return res.status(400).json({ error: 'Go Live links must be a list.' });
  }
  if (body.links.length > 3) {
    return res.status(400).json({ error: 'Keep it to 3 other channels or fewer.' });
  }
  const links = [];
  for (const entry of body.links) {
    const label = typeof entry.label === 'string' ? entry.label.trim() : '';
    const url = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (label.length > 80) return res.status(400).json({ error: 'Keep a channel name to 80 characters or fewer.' });
    if (url.length > 1000) return res.status(400).json({ error: 'That link is too long.' });
    if (url && !/^https?:\/\/\S+$/i.test(url)) return res.status(400).json({ error: 'Each channel link must start with http:// or https://.' });
    if (/[<>]/.test(label) || /[<>]/.test(url)) return res.status(400).json({ error: 'That value is not allowed.' });
    if (url) links.push({ label, url });
  }
  try {
    const saved = await GoLiveLinks.findOneAndUpdate(
      { key: 'golive' },
      { links, updatedAt: new Date() },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
    return res.json(goLiveDocShape(saved));
  } catch (err) {
    console.error('[pg-skillet-legacy] PUT /api/admin/golive failed', err.message);
    return res.status(500).json({ error: 'Those Go Live links did not save — please try again.' });
  }
});

// Tap In sync — what is queued to go out on Tap In, newest first.
// (The daily Tap In run reads the pending items from the public
// /api/tapin-sync and posts them as Dolo45.)
router.get('/tapin-sync', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  try {
    const rows = await TapInSync.find({}).sort({ createdAt: -1 }).limit(50).lean();
    return res.json(rows.map((it) => ({
      id: String(it._id),
      kind: it.kind,
      text: it.text,
      url: it.url || '',
      status: it.status,
      createdAt: it.createdAt,
      postedAt: it.postedAt || null,
    })));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/admin/tapin-sync failed', err.message);
    return res.status(500).json({ error: 'Could not load the Tap In sync queue right now.' });
  }
});

// Queue a one-off announcement for Tap In — used for tribute or
// funeral updates and anything else that is a page edit, not a
// blessing, memory, or support-links save.
router.post('/tapin-sync/announce', requireAdmin, async (req, res) => {
  if (needDb(res)) return;
  const body = req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  if (!text) return res.status(400).json({ error: 'Write the update first.' });
  if (text.length > 500) return res.status(400).json({ error: 'Keep the update to 500 characters or fewer.' });
  if (url && !/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'That link must start with http:// or https://.' });
  if (url.length > 1000) return res.status(400).json({ error: 'Keep the link to 1000 characters or fewer.' });
  const item = await queueTapInSync('announcement', text, url);
  if (!item) return res.status(500).json({ error: 'That update did not queue — please try again.' });
  return res.status(201).json({ id: String(item._id), kind: item.kind, text: item.text, url: item.url || '', status: item.status, createdAt: item.createdAt });
});

// Referral analytics (25 Dec 2026 rollout) — same requireAdmin gate as
// every other Family Admin route; the three-PIN auth is untouched.
router.get('/analytics', requireAdmin, async (req, res) => {
  try {
    const { referralSummary } = require('../track');
    return res.json(await referralSummary(req));
  } catch (err) {
    console.error('[pg-skillet-legacy] GET /api/admin/analytics failed', err.message);
    return res.status(500).json({ error: 'Could not load analytics right now.' });
  }
});

module.exports = router;
