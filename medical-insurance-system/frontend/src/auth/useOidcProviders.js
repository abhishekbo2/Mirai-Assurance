import { useEffect, useState } from "react";
import API from "../api";

export const providerLabels = { google: "Google", microsoft: "Microsoft" };

export default function useOidcProviders(enabled = true) {
  const [providers, setProviders] = useState([]);

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    API.get("/auth/oidc/providers", { signal: controller.signal })
      .then(({ data }) => setProviders(data.filter((provider) => Object.hasOwn(providerLabels, provider))))
      .catch(() => {});
    return () => controller.abort();
  }, [enabled]);

  return providers;
}
