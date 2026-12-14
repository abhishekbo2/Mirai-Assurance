import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import API from "../api";
import { dashboardPath, isAuthenticated, saveSession } from "../auth/session";

const messages = {
  link_required: "Sign in with your Mirai password, then link this provider from your profile.",
  identity_in_use: "This provider is already linked to another account, or you already linked a different identity.",
  email_required: "Google sign-in requires a verified email address.",
  sign_in_failed: "Provider sign-in could not be completed. Start again from the sign-in page.",
};

export default function OidcComplete() {
  const [params] = useSearchParams();
  const error = params.get("error");
  const [sessionError, setSessionError] = useState("");
  const started = useRef(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (error || started.current) return;
    started.current = true;
    API.post("/auth/oidc/session", null, { withCredentials: true })
      .then(({ data }) => {
        saveSession(data);
        navigate(dashboardPath(data.user.role), { replace: true });
      })
      .catch(() => setSessionError(messages.sign_in_failed));
  }, [error, navigate]);

  const message = (error && (Object.hasOwn(messages, error) ? messages[error] : messages.sign_in_failed)) || sessionError;
  return (
    <section className="mx-auto mt-16 max-w-lg rounded-2xl bg-white p-6 text-center shadow-lg">
      <p role={message ? "alert" : "status"}>{message || "Completing sign-in…"}</p>
      {message && (
        <Link to={isAuthenticated() ? dashboardPath() : "/login"} replace className="mt-4 inline-block font-semibold text-blue-700 underline">
          {isAuthenticated() ? "Return to dashboard" : "Return to sign-in"}
        </Link>
      )}
    </section>
  );
}
