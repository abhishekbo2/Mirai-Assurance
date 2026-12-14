const mongoose = require('mongoose');

const oidcLoginSchema = new mongoose.Schema({
  browserHash: { type: String, required: true, unique: true },
  provider: { type: String, required: true, enum: ['google', 'microsoft'] },
  state: { type: String, required: true },
  nonce: { type: String, required: true },
  verifier: { type: String, required: true },
  linkUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  phase: { type: String, enum: ['pending', 'processing', 'ready'], default: 'pending' },
  expiresAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model('OidcLogin', oidcLoginSchema);
