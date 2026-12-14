const providers = require('../../services/oidcProviders');

describe('OIDC protocol checks', () => {
  const issuer = 'https://accounts.google.com';
  const clientId = 'test-mirai-app';
  const api = 'http://localhost:1234';
  const settings = { issuer, clientId, secret: 'test-secret', scope: 'openid email profile' };
  let signedToken;
  let tokenResponse;
  let jose;
  let keyPair;
  let publicKey;
  let login;

  beforeAll(async () => {
    jose = await import('jose');
    keyPair = await jose.generateKeyPair('RS256', { extractable: true });
    publicKey = { ...await jose.exportJWK(keyPair.publicKey), kid: 'test-key', alg: 'RS256', use: 'sig' };
  });

  beforeEach(async () => {
    tokenResponse = undefined;
    const metadata = {
      issuer,
      authorization_endpoint: issuer + '/authorize',
      token_endpoint: issuer + '/token',
      jwks_uri: issuer + '/keys',
      id_token_signing_alg_values_supported: ['RS256'],
    };
    spyOn(globalThis, 'fetch').and.callFake(async (url, options) => {
      switch (new URL(url).pathname) {
        case '/.well-known/openid-configuration':
          return Response.json(metadata);
        case '/keys':
          return Response.json({ keys: [publicKey] });
        case '/token':
          tokenResponse = new URLSearchParams(options.body);
          return Response.json({ access_token: 'test-provider-token', token_type: 'Bearer', id_token: signedToken });
        default:
          throw new Error('Unexpected provider endpoint.');
      }
    });

    login = await providers.begin('google', settings, api);
  });

  const callback = (state) => new URL(providers.callbackUrl(api, 'google') + '?code=test-code&state=' + state);

  function providerToken(nonce, key = keyPair.privateKey) {
    return new jose.SignJWT({ nonce })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(issuer).setSubject('customer-1').setAudience(clientId)
      .setIssuedAt().setExpirationTime('10m').sign(key);
  }

  it('uses nonce, state and S256 PKCE and verifies the signed ID token', async () => {
    const authorize = new URL(login.url);
    expect(authorize.searchParams.get('response_type')).toBe('code');
    expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authorize.searchParams.get('code_challenge')).not.toBe(login.verifier);
    expect(authorize.searchParams.get('nonce')).toBe(login.nonce);
    signedToken = await providerToken(login.nonce);

    const claims = await providers.verify('google', settings, callback(login.state), login);

    expect(claims.sub).toBe('customer-1');
    expect(tokenResponse.get('code_verifier')).toBe(login.verifier);
    expect(tokenResponse.get('client_secret')).toBe('test-secret');
  });

  it('rejects mismatched state before exchanging a code', async () => {
    await expectAsync(providers.verify('google', settings, callback('wrong-state'), login)).toBeRejected();
    expect(tokenResponse).toBeUndefined();
  });

  it('rejects a signed ID token with the wrong nonce', async () => {
    signedToken = await providerToken('wrong-nonce');
    await expectAsync(providers.verify('google', settings, callback(login.state), login)).toBeRejected();
  });

  it('rejects an ID token signed with an unknown key', async () => {
    const wrongKey = await jose.generateKeyPair('RS256');
    signedToken = await providerToken(login.nonce, wrongKey.privateKey);
    await expectAsync(providers.verify('google', settings, callback(login.state), login)).toBeRejected();
  });
});
