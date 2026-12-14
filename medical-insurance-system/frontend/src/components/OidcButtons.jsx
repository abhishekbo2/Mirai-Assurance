import useOidcProviders, { providerLabels } from "../auth/useOidcProviders";
import { API_ORIGIN } from "../api";

export default function OidcButtons() {
  const providers = useOidcProviders();
  if (!providers.length) return null;

  return (
    <>
      <div className="my-6 flex items-center gap-3 text-sm text-gray-500">
        <span className="h-px flex-1 bg-gray-200" />OR<span className="h-px flex-1 bg-gray-200" />
      </div>
      <div className="space-y-3">
        {providers.map((provider) => (
          <a
            key={provider}
            href={API_ORIGIN + "/api/auth/oidc/" + provider + "/start"}
            className="block w-full rounded-xl border border-blue-600 py-3 text-center font-bold text-blue-700 hover:bg-blue-50"
          >
            Continue with {providerLabels[provider]}
          </a>
        ))}
        {providers.includes("microsoft") && (
          <p className="text-center text-xs text-gray-600">
            Link your Microsoft work or school account from your Mirai profile before your first Microsoft sign-in.
          </p>
        )}
      </div>
    </>
  );
}
