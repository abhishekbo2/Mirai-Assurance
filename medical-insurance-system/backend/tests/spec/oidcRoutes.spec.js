const express = require('express');
const OidcLogin = require('../../models/OidcLogin');
const User = require('../../models/User');
const providers = require('../../services/oidcProviders');
const routes = require('../../routes/oidcRoutes');

describe('OIDC browser binding', () => {
  const browser = 'A'.repeat(43);
  const frontend = 'http://localhost:5173';
  let server;
  let url;
  let oldSecret;

  beforeAll(async () => {
    const app = express();
    app.use('/api/auth/oidc', routes);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    url = 'http://127.0.0.1:' + server.address().port + '/api/auth/oidc';
  });

  afterAll(async () => new Promise((resolve) => server.close(resolve)));

  beforeEach(() => {
    oldSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-jwt-key';
    spyOn(providers, 'origins').and.returnValue({ frontend, api: 'http://localhost:1234' });
    spyOn(providers, 'providerSettings').and.returnValue({ field: 'googleOidcSubject' });
  });

  afterEach(() => {
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
  });

  it('sets an HTTP-only browser cookie and stores only its hash', async () => {
    spyOn(providers, 'begin').and.resolveTo({
      verifier: 'verifier', state: 'test-state', nonce: 'nonce', url: 'https://accounts.google.com/authorize',
    });
    spyOn(OidcLogin, 'create').and.resolveTo({});
    const response = await fetch(url + '/google/start', { redirect: 'manual' });
    const cookie = response.headers.get('set-cookie');
    expect(response.status).toBe(303);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    const binding = /^mirai_oidc_binding=([^;]+)/.exec(cookie)[1];
    const login = OidcLogin.create.calls.mostRecent().args[0];
    expect(login.browserHash).toMatch(/^[a-f0-9]{64}$/);
    expect(login.browserHash).not.toBe(binding);
  });

  it('does not exchange a callback without the initiating browser cookie', async () => {
    spyOn(OidcLogin, 'findOneAndUpdate');
    spyOn(providers, 'verify');
    const response = await fetch(url + '/google/callback?state=test-state', { redirect: 'manual' });
    expect(response.headers.get('location')).toBe(frontend + '/oidc-complete?error=sign_in_failed');
    expect(OidcLogin.findOneAndUpdate).not.toHaveBeenCalled();
    expect(providers.verify).not.toHaveBeenCalled();
  });

  it('claims the provider callback once and redirects without passing tokens to the browser', async () => {
    spyOn(OidcLogin, 'findOneAndUpdate').and.returnValues(
      Promise.resolve({ _id: 'transaction', verifier: 'verifier', nonce: 'nonce', state: 'test-state' }),
      Promise.resolve(null),
    );
    spyOn(OidcLogin, 'updateOne').and.resolveTo({ matchedCount: 1 });
    spyOn(providers, 'verify').and.resolveTo({ iss: 'https://accounts.google.com', sub: 'google-user' });
    spyOn(User, 'findOne').and.resolveTo({ _id: 'local-user' });
    const options = { redirect: 'manual', headers: { Cookie: 'mirai_oidc_binding=' + browser } };

    const first = await fetch(url + '/google/callback?state=test-state&code=authorization-code', options);
    const replay = await fetch(url + '/google/callback?state=test-state&code=authorization-code', options);

    expect(first.headers.get('location')).toBe(frontend + '/oidc-complete');
    expect(replay.headers.get('location')).toBe(frontend + '/oidc-complete?error=sign_in_failed');
    expect(providers.verify).toHaveBeenCalledTimes(1);
    expect(OidcLogin.findOneAndUpdate).toHaveBeenCalledWith(jasmine.objectContaining({
      provider: 'google', state: 'test-state', phase: 'pending',
      browserHash: jasmine.stringMatching(/^[a-f0-9]{64}$/),
    }), { $set: { phase: 'processing' } });
    expect(OidcLogin.updateOne).toHaveBeenCalledWith(jasmine.objectContaining({ _id: 'transaction' }),
      jasmine.objectContaining({ $set: { user: 'local-user', phase: 'ready' } }));
  });

  it('rejects a session exchange from another origin', async () => {
    spyOn(OidcLogin, 'findOneAndDelete');
    const response = await fetch(url + '/session', {
      method: 'POST', headers: { Origin: 'https://other.example', Cookie: 'mirai_oidc_binding=' + browser },
    });
    expect(response.status).toBe(403);
    expect(OidcLogin.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('atomically consumes a completed browser-bound transaction once', async () => {
    spyOn(OidcLogin, 'findOneAndDelete').and.returnValues(
      Promise.resolve({ user: 'local-user' }), Promise.resolve(null),
    );
    spyOn(User, 'findById').and.resolveTo({ _id: 'local-user', role: 'customer' });
    const options = { method: 'POST', headers: { Origin: frontend, Cookie: 'mirai_oidc_binding=' + browser } };
    const first = await fetch(url + '/session', options);
    const second = await fetch(url + '/session', options);
    expect(first.status).toBe(200);
    expect((await first.json()).token).toEqual(jasmine.any(String));
    expect(second.status).toBe(401);
    expect(OidcLogin.findOneAndDelete).toHaveBeenCalledWith(jasmine.objectContaining({
      browserHash: jasmine.stringMatching(/^[a-f0-9]{64}$/), phase: 'ready',
    }));
  });
});
