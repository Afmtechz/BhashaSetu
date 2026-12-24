/* ============================================================================
   Bhasha-Setu AI — Shared Auth & Role-Based Route Guard (auth-guard.js)
   ----------------------------------------------------------------------------
   SECURITY NOTICE:
   Frontend role checks improve UX and prevent accidental cross-role navigation,
   but they do NOT provide real security on their own. The FastAPI backend MUST
   independently authenticate every request (e.g. HttpOnly session cookie or
   signed JWT) and enforce teacher/student authorization on every endpoint.

   STORAGE HYGIENE:
   This module NEVER stores passwords, password hashes, API keys, or secrets in
   localStorage / sessionStorage. Only allowlisted non-secret profile fields
   are persisted.
   ============================================================================ */

(function (global) {
  const SESSION_KEY = "bhasha_setu_session_v1";
  const VALID_ROLES = new Set(["teacher", "student"]);

  function getRoutes() {
    if (global.BhashaSetuConfig && global.BhashaSetuConfig.routes) {
      return global.BhashaSetuConfig.routes;
    }
    return {
      landing: "/static/index.html",
      login: "/static/login.html",
      register: "/static/register.html",
      teacher: "/static/teacher.html",
      student: "/static/student.html",
      classroom: "/static/classroom.html",
    };
  }

  function getStorage(rememberMe) {
    // Default to sessionStorage unless the user explicitly opted into Remember Me
    return rememberMe ? global.localStorage : global.sessionStorage;
  }

  /**
   * Sanitizes a backend-returned user object using a strict allowlist so
   * passwords, API keys, or tokens are NEVER written into browser storage.
   */
  function sanitizeSession(raw) {
    if (!raw || typeof raw !== "object") return null;
    const role = String(raw.role || "").trim().toLowerCase();
    if (!VALID_ROLES.has(role)) return null;

    const email = String(raw.email || "").trim().toLowerCase();
    if (!email) return null;

    const now = Date.now();
    const defaultTtlMs = raw.rememberMe ? 7 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
    const expiresAt = typeof raw.expiresAt === "number" && raw.expiresAt > now
      ? raw.expiresAt
      : now + defaultTtlMs;

    return {
      userId: raw.userId ? String(raw.userId) : null,
      fullName: String(raw.fullName || email.split("@")[0]).trim().slice(0, 80),
      email,
      role,
      rememberMe: Boolean(raw.rememberMe),
      createdAt: now,
      expiresAt,
      // Explicitly omit password, passwordHash, apiKey, secret, token, etc.
    };
  }

  /**
   * Saves a verified user session after a real backend login/registration response.
   * Returns the sanitized session or null if invalid.
   */
  function saveSession(rawSession) {
    const clean = sanitizeSession(rawSession);
    if (!clean) {
      throw new Error("Invalid session payload: valid email and role ('teacher' or 'student') required.");
    }
    clearSession();
    const target = getStorage(clean.rememberMe);
    target.setItem(SESSION_KEY, JSON.stringify(clean));
    return clean;
  }

  function readRawFrom(store) {
    try {
      const value = store.getItem(SESSION_KEY);
      if (!value) return null;
      return JSON.parse(value);
    } catch {
      return null;
    }
  }

  /**
   * Reads and validates the active frontend session.
   * Automatically clears malformed or expired entries.
   */
  function getSession() {
    const raw = readRawFrom(global.sessionStorage) || readRawFrom(global.localStorage);
    if (!raw || typeof raw !== "object") return null;

    if (!VALID_ROLES.has(String(raw.role || "").toLowerCase())) {
      clearSession();
      return null;
    }
    if (!raw.email || typeof raw.email !== "string") {
      clearSession();
      return null;
    }
    if (typeof raw.expiresAt === "number" && Date.now() >= raw.expiresAt) {
      clearSession();
      return null;
    }

    return {
      userId: raw.userId || null,
      fullName: String(raw.fullName || "User"),
      email: raw.email,
      role: String(raw.role).toLowerCase(),
      rememberMe: Boolean(raw.rememberMe),
      createdAt: raw.createdAt || null,
      expiresAt: raw.expiresAt || null,
    };
  }

  function isAuthenticated() {
    return getSession() !== null;
  }

  function getUserRole() {
    const session = getSession();
    return session ? session.role : null;
  }

  function clearSession() {
    try {
      global.sessionStorage.removeItem(SESSION_KEY);
      global.localStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  function getRoleHome(role) {
    const routes = getRoutes();
    if (role === "teacher") return routes.teacher;
    if (role === "student") return routes.student;
    return routes.login;
  }

  function redirectToRoleHome(role, reason) {
    const target = getRoleHome(role || getUserRole());
    const url = reason ? `${target}?reason=${encodeURIComponent(reason)}` : target;
    global.location.replace(url);
  }

  /**
   * Enforces authentication and role restrictions BEFORE revealing a protected page.
   * Returns the validated session if allowed; otherwise triggers an immediate redirect
   * and returns null.
   */
  function enforceRoute(options = {}) {
    const {
      allowedRoles = [],
      requireAuth = true,
      redirectUnauth = getRoutes().login,
    } = options;

    const session = getSession();

    if (requireAuth && !session) {
      const current = encodeURIComponent(global.location.pathname + global.location.search);
      global.location.replace(`${redirectUnauth}?reason=auth_required&next=${current}`);
      return null;
    }

    if (session && Array.isArray(allowedRoles) && allowedRoles.length > 0) {
      if (!allowedRoles.includes(session.role)) {
        redirectToRoleHome(session.role, "role_restricted");
        return null;
      }
    }

    // Reveal protected DOM only after guard passes
    document.documentElement.classList.remove("auth-guard-pending");
    document.documentElement.classList.add("auth-guard-ready");
    return session;
  }

  /**
   * On login/register pages, automatically sends already-authenticated users to
   * their assigned role dashboard so they cannot pick a different dashboard manually.
   */
  function redirectIfAuthenticated() {
    const session = getSession();
    if (session) {
      redirectToRoleHome(session.role);
      return true;
    }
    document.documentElement.classList.remove("auth-guard-pending");
    document.documentElement.classList.add("auth-guard-ready");
    return false;
  }

  /**
   * Logs out cleanly: notifies backend logout endpoint (when wired), clears local
   * session immediately, and redirects to login.html.
   */
  async function logout() {
    try {
      if (global.BhashaSetuServices && global.BhashaSetuServices.auth && global.BhashaSetuServices.auth.logout) {
        await global.BhashaSetuServices.auth.logout();
      }
    } catch {
      // Always clear local session even if backend call fails
    }
    clearSession();
    global.location.replace(`${getRoutes().login}?reason=logged_out`);
  }

  /**
   * Wires all [data-logout] buttons and populates [data-session-name],
   * [data-session-email], and [data-session-role] placeholders on the page.
   */
  function hydrateSessionUI() {
    const session = getSession();
    if (session) {
      document.querySelectorAll("[data-session-name]").forEach((el) => {
        el.textContent = session.fullName;
      });
      document.querySelectorAll("[data-session-email]").forEach((el) => {
        el.textContent = session.email;
      });
      document.querySelectorAll("[data-session-role]").forEach((el) => {
        el.textContent = session.role === "teacher" ? "Teacher" : "Student";
      });
    }

    document.querySelectorAll("[data-logout]").forEach((btn) => {
      if (btn.dataset.logoutBound === "1") return;
      btn.dataset.logoutBound = "1";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        logout();
      });
    });
  }

  /**
   * Returns a user-friendly status banner payload for redirect reason query params.
   */
  function getRedirectNotice() {
    const reason = new URLSearchParams(global.location.search).get("reason");
    switch (reason) {
      case "auth_required":
        return {
          type: "pending",
          title: "Sign in required",
          message: "Please log in with your Teacher or Student account to access that dashboard.",
        };
      case "role_restricted":
        return {
          type: "error",
          title: "Access restricted by role",
          message: "You were redirected back to your assigned dashboard because that page is restricted to another role.",
        };
      case "logged_out":
        return {
          type: "info",
          title: "Logged out",
          message: "Your browser session has been cleared. Sign in again to continue.",
        };
      default:
        return null;
    }
  }

  global.BhashaSetuAuth = {
    SESSION_KEY,
    VALID_ROLES: Array.from(VALID_ROLES),
    saveSession,
    getSession,
    isAuthenticated,
    getUserRole,
    clearSession,
    getRoleHome,
    redirectToRoleHome,
    enforceRoute,
    redirectIfAuthenticated,
    logout,
    hydrateSessionUI,
    getRedirectNotice,
  };
})(window);
