// Both password and provider sign-in use the same Mirai API session format.
export function getSession() {
  const token = sessionStorage.getItem("localToken");
  const role = sessionStorage.getItem("localRole");
  return token && role ? { token, role } : null;
}

export function saveSession({ token, user }) {
  sessionStorage.setItem("localToken", token);
  sessionStorage.setItem("localRole", user.role);
}

export const isAuthenticated = () => Boolean(getSession());
export const getUserRole = () => getSession()?.role || null;
export const dashboardPath = (role = getUserRole()) =>
  role === "admin" ? "/admin-dashboard" : "/customer-dashboard";

export function logout() {
  sessionStorage.removeItem("localToken");
  sessionStorage.removeItem("localRole");
  window.location.assign(window.location.origin);
}
