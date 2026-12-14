const googleIssuer = 'https://accounts.google.com';
const tenantIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const cache = new Map();

function providerSettings(provider) {
  if (provider === 'google') {
    const { GOOGLE_OIDC_CLIENT_ID: clientId, GOOGLE_OIDC_CLIENT_SECRET: secret } = process.env;
    if (clientId && secret) {
      return { clientId, secret, issuer: googleIssuer, scope: 'openid email profile', field: 'googleOidcSubject' };
    }
  }

  if (provider === 'microsoft') {
    const { MICROSOFT_OIDC_CLIENT_ID: clientId, MICROSOFT_OIDC_CLIENT_SECRET: secret } = process.env;
    const tenantId = process.env.MICROSOFT_OIDC_TENANT_ID?.toLowerCase();
    if (clientId && secret && tenantIdPattern.test(tenantId || '')) {
      return {
        clientId,
        secret,
        tenantId,
        issuer: 'https://login.microsoftonline.com/' + tenantId + '/v2.0',
        scope: 'openid profile',
        field: 'microsoftOidcSubject',
      };
    }
  }
  return null;
}

function publicOrigin(value) {
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash
    || (url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && loopback && url.protocol === 'http:'))) {
    throw new Error('OIDC origins must be HTTPS origins or loopback development origins.');
  }
  return url.origin;
}

function origins() {
  return {
    frontend: publicOrigin(process.env.FRONTEND_ORIGIN || 'http://localhost:5173'),
    api: publicOrigin(process.env.OIDC_API_ORIGIN || 'http://localhost:' + (process.env.PORT || 1234)),
  };
}

async function getClient(provider, settings) {
  if (!cache.has(provider)) {
    const pending = import('openid-client').then(async (oidc) => ({
      oidc,
      config: await oidc.discovery(
        new URL(settings.issuer),
        settings.clientId,
        { client_secret: settings.secret },
        oidc.ClientSecretPost(settings.secret),
        { execute: [oidc.enableNonRepudiationChecks], timeout: 10 },
      ),
    })).catch((error) => {
      cache.delete(provider);
      throw error;
    });
    cache.set(provider, pending);
  }
  return cache.get(provider);
}

function callbackUrl(api, provider) {
  return api + '/api/auth/oidc/' + provider + '/callback';
}

exports.providerSettings = providerSettings;
exports.origins = origins;
exports.callbackUrl = callbackUrl;
exports.availableProviders = () => ['google', 'microsoft'].filter(providerSettings);

exports.begin = async (provider, settings, api) => {
  const { oidc, config } = await getClient(provider, settings);
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: callbackUrl(api, provider),
    scope: settings.scope,
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    state,
    nonce,
    prompt: 'select_account',
  });
  return { url: url.href, verifier, state, nonce };
};

exports.verify = async (provider, settings, url, login) => {
  const { oidc, config } = await getClient(provider, settings);
  const result = await oidc.authorizationCodeGrant(config, url, {
    pkceCodeVerifier: login.verifier,
    expectedState: login.state,
    expectedNonce: login.nonce,
    idTokenExpected: true,
  });
  const claims = result.claims();
  if (!claims || claims.iss !== settings.issuer || typeof claims.sub !== 'string' || !claims.sub
    || (settings.tenantId && claims.tid !== settings.tenantId)) {
    throw new Error('Unexpected OIDC identity.');
  }
  return claims;
};
