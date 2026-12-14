# Google and Microsoft sign-in

Use Node.js 22 or newer. The Express backend is the OIDC client. It uses Authorization Code with PKCE S256, a browser-bound state transaction, and nonce and ID token signature validation. The frontend receives a Mirai session after a one-time exchange. Provider tokens and secrets remain server-side. Mirai roles come from the application database.

## Provider registration

1. In Google Auth Platform, configure the consent screen and create a **Web application** OAuth client. Register the exact Google callback below.
2. In Microsoft Entra ID, create an **App registration** restricted to accounts in your organization. Add the exact Microsoft callback as a **Web** redirect URI and create a client secret. Copy the secret **value**, the application client ID, and the directory tenant ID.
3. Set the corresponding variables from [the backend environment example](../backend/.env.example). Leave a provider's values empty to disable it. Set a strong, shared `JWT_SECRET` across API replicas and keep all secrets out of frontend configuration and version control.

| Provider | Redirect URI for local development |
| --- | --- |
| Google | `http://localhost:1234/api/auth/oidc/google/callback` |
| Microsoft | `http://localhost:1234/api/auth/oidc/microsoft/callback` |

Use `localhost` consistently during development. For production, set `OIDC_API_ORIGIN` and `FRONTEND_ORIGIN` to their public HTTPS origins. The browser exchange requires the frontend and API to be on the same site, such as `app.example.com` and `api.example.com`. Register the resulting exact HTTPS callbacks at each provider and configure the frontend's `VITE_API_BASE_URL` with the public API origin plus `/api`.

The application supports one configured Entra tenant. Personal Microsoft accounts and users outside that tenant are outside this setup. For a reverse proxy, set `TRUST_PROXY_HOPS` only when the number of trusted hops is fixed and the ingress overwrites forwarded headers. The OIDC initiation routes have a per-process rate limiter. Apply a shared rate limit at the ingress when deploying multiple replicas. Ensure the MongoDB unique identity indexes and the OIDC transaction TTL index exist before enabling sign-in.

## Existing accounts

- Password sign-in still works. Sign in with a Mirai password, open the profile, and re-enter the password to link a provider. Both provider buttons use the same Mirai account once linked.
- A verified Google identity can create a new customer account. An email match requires explicit linking and never grants entry into an existing account.
- Microsoft requires an explicit link for first-time sign-in. Mirai uses the verified tenant issuer and subject to identify returning users, without treating a Microsoft email claim as proof of ownership.
- Keycloak-only users without a local password require a verified recovery and migration process before production cutover. Their records remain in the database. Review legacy accounts whose role was managed by Keycloak. The API treats a legacy Keycloak-linked administrator as a customer until an operator independently confirms their entitlement and sets `legacyKeycloakAdminReviewed` on that account.

## Deployment check

Run a browser sign-in with each registered provider before enabling it for users. For Microsoft, link a test account first and then sign out and sign in with Microsoft. Verify that password login still works and that a customer reaches only the customer dashboard. Confirm legacy Keycloak endpoints are no longer exposed and old Keycloak bearer tokens are rejected.

- [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
- [Microsoft OpenID Connect](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc)
- [Microsoft ID token claims](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference)
