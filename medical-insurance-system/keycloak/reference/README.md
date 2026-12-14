# Historical Keycloak integration

These source files preserve the original Mirai Assurance identity flow for reference. The current app does not import this directory, mount the old linking endpoints, start Keycloak, or accept Keycloak access tokens.

| Original location | Responsibility |
| --- | --- |
| `frontend/src/auth/keycloak.js` | Initialized the browser adapter, started Authorization Code with PKCE, refreshed Keycloak access tokens, and retained password sign-in as a fallback. |
| `frontend/src/pages/OidcComplete.jsx` | Completed the browser flow, handled linking conflicts, and sent users to their role-specific dashboards. |
| `backend/middleware/authMiddleware.js` | Verified local JWTs or Keycloak tokens using the realm's JWKS, issuer, audience, and verified-email claims. Mapped realm roles to Mirai roles. |
| `backend/controllers/authController.js` and `backend/routes/authRoutes.js` | Handled password sign-in and the short-lived transaction that linked a Keycloak identity to a local account. |
| `backend/models/LinkingTransaction.js` | Stored the linking transaction hash and expiration. |
| `keycloak/docker-compose.yml`, realm, and theme | Ran the identity server locally, registered the public frontend client, and customized the sign-in experience. |

The copied files keep their original import paths to show how they were wired. They are reference source, not a runnable second authentication stack. See the [original handoff](../../docs/OIDC_HANDOFF.md) and [current provider setup](../../docs/OIDC_PROVIDERS.md).
