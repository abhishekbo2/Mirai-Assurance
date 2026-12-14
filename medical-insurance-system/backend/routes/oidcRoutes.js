const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const User = require('../models/User');
const OidcLogin = require('../models/OidcLogin');
const { protect, createSession } = require('../middleware/authMiddleware');
const providers = require('../services/oidcProviders');
const { getOrLinkUser } = require('../services/oidcAccounts');

const router = express.Router();
const loginLimit = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });
const cookieName = 'mirai_oidc_binding';
const cookiePath = '/api/auth/oidc';
const loginLifetime = 10 * 60 * 1000;
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const cookieOptions = (api) => ({ httpOnly: true, sameSite: 'lax', secure: api.startsWith('https:'), path: cookiePath });

function getBinding(req) {
  const cookie = (req.header('Cookie') || '').split(';')
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(cookieName + '='));
  const value = cookie?.slice(cookieName.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(value || '') ? hash(value) : null;
}

async function start(req, res, linking = false) {
  const { provider } = req.params;
  const settings = providers.providerSettings(provider);
  if (!settings) return res.status(404).json({ msg: 'Sign-in provider is not configured.' });
  if (!process.env.JWT_SECRET) return res.status(503).json({ msg: 'Sign-in is unavailable.' });

  try {
    const { api } = providers.origins();
    if (linking) {
      const { password } = req.body || {};
      const user = await User.findById(req.user.id).select('+password');
      if (typeof password !== 'string' || Buffer.byteLength(password) > 72
        || !user?.password || !(await bcrypt.compare(password, user.password))) {
        return res.status(403).json({ msg: 'Enter your current Mirai password to link a provider.' });
      }
    }

    const { url, state, nonce, verifier } = await providers.begin(provider, settings, api);
    const browser = crypto.randomBytes(32).toString('base64url');
    await OidcLogin.create({
      browserHash: hash(browser), provider, state, nonce, verifier,
      linkUser: linking ? req.user.id : undefined,
      expiresAt: new Date(Date.now() + loginLifetime),
    });
    res.cookie(cookieName, browser, { ...cookieOptions(api), maxAge: loginLifetime });
    if (linking) return res.json({ url });
    return res.redirect(303, url);
  } catch (error) {
    console.error('Unable to start OIDC:', error.code || error.name);
    return res.status(503).json({ msg: 'Unable to start provider sign-in.' });
  }
}

router.use((req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  next();
});
router.get('/providers', (req, res) => res.json(providers.availableProviders()));
router.get('/:provider/start', loginLimit, (req, res) => start(req, res));
router.post('/:provider/link', loginLimit, protect, (req, res) => start(req, res, true));

router.get('/:provider/callback', loginLimit, async (req, res) => {
  let destination;
  try {
    const { api, frontend } = providers.origins();
    destination = new URL('/oidc-complete', frontend);
    const { provider } = req.params;
    const settings = providers.providerSettings(provider);
    const browserHash = getBinding(req);
    const { state } = req.query;
    if (!settings || !browserHash || typeof state !== 'string') {
      return res.redirect(303, destination.href + '?error=sign_in_failed');
    }

    const login = await OidcLogin.findOneAndUpdate(
      { browserHash, provider, state, phase: 'pending', expiresAt: { $gt: new Date() } },
      { $set: { phase: 'processing' } },
    );
    if (!login) return res.redirect(303, destination.href + '?error=sign_in_failed');

    const callback = new URL(providers.callbackUrl(api, provider));
    callback.search = req.originalUrl.slice(req.originalUrl.indexOf('?'));
    const claims = await providers.verify(provider, settings, callback, login);
    const user = await getOrLinkUser(provider, settings, claims, login.linkUser);
    const result = await OidcLogin.updateOne(
      { _id: login._id, phase: 'processing', expiresAt: { $gt: new Date() } },
      { $set: { user: user._id, phase: 'ready' }, $unset: { verifier: '', nonce: '', state: '' } },
    );
    if (!result.matchedCount) throw new Error('Login expired.');
    return res.redirect(303, destination.href);
  } catch (error) {
    console.error('OIDC callback rejected:', error.oidcCode || error.code || error.name);
    if (!destination) return res.status(503).json({ msg: 'Sign-in is unavailable.' });
    destination.searchParams.set('error', error.oidcCode || 'sign_in_failed');
    return res.redirect(303, destination.href);
  }
});

router.post('/session', loginLimit, async (req, res) => {
  try {
    const { api, frontend } = providers.origins();
    if (req.header('Origin') !== frontend) return res.status(403).json({ msg: 'Invalid sign-in origin.' });
    const browserHash = getBinding(req);
    if (!browserHash) return res.status(401).json({ msg: 'Sign-in expired.' });
    const login = await OidcLogin.findOneAndDelete({
      browserHash, phase: 'ready', expiresAt: { $gt: new Date() },
    });
    if (!login) return res.status(401).json({ msg: 'Sign-in expired.' });

    const user = await User.findById(login.user);
    if (!user) return res.status(401).json({ msg: 'Sign-in expired.' });
    res.clearCookie(cookieName, cookieOptions(api));
    return res.json(createSession(user));
  } catch (error) {
    console.error('Unable to issue OIDC session:', error.code || error.name);
    return res.status(503).json({ msg: 'Sign-in is unavailable.' });
  }
});

module.exports = router;
