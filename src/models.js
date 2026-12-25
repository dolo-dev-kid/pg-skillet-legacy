// PG Skillet legacy — Mongoose models.
//
// Blessing: a name and a message left for Joe on his page.
// Memory: a family memory Seantice adds from /admin — a title, the
// story, who shared it, and an optional link to a photo or video
// (Google Photos / Drive / YouTube). Files are NOT uploaded to this
// server — Render's disk is ephemeral — so memories link out.
const mongoose = require('mongoose');

const blessingSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  ref: { type: String, default: 'DOLO45', index: true },
  createdAt: { type: Date, default: Date.now },
});

blessingSchema.index({ createdAt: -1 });

const MEDIA_TYPES = ['photo', 'video', 'memory'];

const memorySchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  contributorName: { type: String, required: true, trim: true, maxlength: 80, default: 'Seantice' },
  mediaType: { type: String, enum: MEDIA_TYPES, default: 'memory' },
  mediaUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  createdAt: { type: Date, default: Date.now },
});

memorySchema.index({ createdAt: -1 });

// SupportLinks: the ways people can send money to Damo and Joe's
// kids — Cash App, Zelle, Venmo, PayPal, Apple Pay, and crypto
// wallets. One singleton document (key 'support'). Every field
// starts EMPTY — Damo fills in her own handles and addresses from
// /admin. Nothing is ever invented here; the public page only shows
// the methods that are actually set.
const cryptoSchema = new mongoose.Schema({
  label: { type: String, trim: true, maxlength: 40, default: '' },
  address: { type: String, trim: true, maxlength: 200, default: '' },
}, { _id: false });

const supportLinksSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'support' },
  cashApp: { type: String, trim: true, maxlength: 200, default: '' },
  zelle: { type: String, trim: true, maxlength: 200, default: '' },
  venmo: { type: String, trim: true, maxlength: 200, default: '' },
  paypal: { type: String, trim: true, maxlength: 200, default: '' },
  applePay: { type: String, trim: true, maxlength: 200, default: '' },
  crypto: { type: [cryptoSchema], default: [] },
  updatedAt: { type: Date, default: Date.now },
});

const SupportLinks = mongoose.models.SupportLinks || mongoose.model('SupportLinks', supportLinksSchema, 'support_links');

// GoLiveLinks: Damo's livestream destinations for the Celebration of
// Life — up to 3 of her own channels (label + URL). Admin-only; never
// shown on the public page. Tap In and PG's Facebook page are fixed
// buttons in the panel, not stored here. Everything starts EMPTY.
const goLiveLinkSchema = new mongoose.Schema({
  label: { type: String, trim: true, maxlength: 80, default: '' },
  url: { type: String, trim: true, maxlength: 1000, default: '' },
}, { _id: false });

const goLiveLinksSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'golive' },
  links: { type: [goLiveLinkSchema], default: [] },
  updatedAt: { type: Date, default: Date.now },
});

const GoLiveLinks = mongoose.models.GoLiveLinks || mongoose.model('GoLiveLinks', goLiveLinksSchema, 'golive_links');

// TapInSync: the outbox for Tap In. When something meaningful
// happens on the legacy page — a new blessing, a new family memory,
// a change to the support links, or an announcement queued from
// /admin — one pending item is recorded here. The daily Tap In run
// (posting as Dolo45) reads the pending items, posts them to the Tap
// In Feed, and marks each one posted with its claim token. The
// claimToken only authorizes marking that one item posted; it grants
// no admin access. Nothing is posted to Tap In by this server
// itself — it has no Tap In credentials.
const TAPIN_SYNC_KINDS = ['blessing', 'memory', 'support', 'announcement'];

const tapInSyncSchema = new mongoose.Schema({
  kind: { type: String, enum: TAPIN_SYNC_KINDS, required: true },
  text: { type: String, required: true, trim: true, maxlength: 500 },
  url: { type: String, trim: true, maxlength: 1000, default: '' },
  claimToken: { type: String, required: true, unique: true },
  status: { type: String, enum: ['pending', 'posted'], default: 'pending' },
  createdAt: { type: Date, default: Date.now },
  postedAt: { type: Date, default: null },
});

tapInSyncSchema.index({ status: 1, createdAt: 1 });

const TapInSync = mongoose.models.TapInSync || mongoose.model('TapInSync', tapInSyncSchema, 'tapin_sync');

const Blessing = mongoose.models.Blessing || mongoose.model('Blessing', blessingSchema, 'blessings');
const Memory = mongoose.models.Memory || mongoose.model('Memory', memorySchema, 'memories');

module.exports = { Blessing, Memory, SupportLinks, GoLiveLinks, TapInSync, TAPIN_SYNC_KINDS, MEDIA_TYPES };
