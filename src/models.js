// PG Skillet legacy — Blessing model. A blessing is a name and a
// message left for Joe on his page. Nothing else is stored.
const mongoose = require('mongoose');

const blessingSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  createdAt: { type: Date, default: Date.now },
});

blessingSchema.index({ createdAt: -1 });

module.exports = mongoose.models.Blessing || mongoose.model('Blessing', blessingSchema, 'blessings');
