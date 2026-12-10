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

const Blessing = mongoose.models.Blessing || mongoose.model('Blessing', blessingSchema, 'blessings');
const Memory = mongoose.models.Memory || mongoose.model('Memory', memorySchema, 'memories');

module.exports = { Blessing, Memory, MEDIA_TYPES };
