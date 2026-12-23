/* ============================================================================
   Bhasha-Setu AI — Frontend Backend-Integration Layer (services.js)
   IMPORTANT: This file contains clean placeholder contracts for the backend
   teammate. NO function simulates fake login, fake class creation, fake
   student connections, or fake translations.
   ============================================================================ */

(function (global) {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function pendingResponse(endpoint, actionLabel, payload) {
    return {
      ok: false,
      connected: false,
      status: "INTEGRATION_PENDING",
      endpoint,
      action: actionLabel,
      message: `${actionLabel} requires the backend endpoint (${endpoint}). Wire this function in /static/js/services.js once ready.`,
      payloadSent: payload || null,
    };
  }

  const BhashaSetuServices = {
    /* ------------------------------------------------------------------------
       AUTHENTICATION
       Teammate TODO: Replace placeholders with fetch() calls to your FastAPI
       auth router (returning JWT / session cookies).
       ------------------------------------------------------------------------ */
    auth: {
      /**
       * Login integration point.
       * Teammate TODO: Send credentials to POST /api/auth/login (with credentials: "include"
       * for HttpOnly cookies OR handle server-issued session). Return shape:
       *   { ok: true, user: { userId, fullName, email, role: "teacher" | "student", expiresAt } }
       * Never return or persist the password in browser storage.
       */
      async login({ email, password, rememberMe }) {
        await wait(420);
        // TODO(backend): POST ${global.BhashaSetuConfig.backendOrigin}/api/auth/login
        return pendingResponse("POST /api/auth/login", "Login", {
          email,
          rememberMe: Boolean(rememberMe),
          passwordLength: password ? password.length : 0,
        });
      },

      /**
       * Registration integration point.
       * Teammate TODO: Send payload to POST /api/auth/register and return:
       *   { ok: true, user: { userId, fullName, email, role: "teacher" | "student", expiresAt } }
       */
      async register({ fullName, email, password, role }) {
        await wait(480);
        // TODO(backend): POST ${global.BhashaSetuConfig.backendOrigin}/api/auth/register
        return pendingResponse("POST /api/auth/register", "Account registration", {
          fullName,
          email,
          role,
          passwordLength: password ? password.length : 0,
        });
      },

      /**
       * Session validation integration point.
       * Teammate TODO: Call GET /api/auth/me on page load to independently verify
       * identity and role against the backend (frontend checks are UX-only).
       * Expected response: { ok: true, user: { userId, fullName, email, role, expiresAt } }
       */
      async validateSession() {
        // TODO(backend): GET ${global.BhashaSetuConfig.backendOrigin}/api/auth/me
        return pendingResponse("GET /api/auth/me", "Session validation");
      },

      /**
       * Authoritative user role retrieval integration point.
       * Teammate TODO: Derive role ONLY from the verified backend session (never trust
       * client-side flags for teacher-only APIs).
       */
      async getUserRole() {
        // TODO(backend): GET ${global.BhashaSetuConfig.backendOrigin}/api/auth/me
        const res = await this.validateSession();
        if (res && res.ok && res.user && res.user.role) {
          return { ok: true, role: res.user.role };
        }
        return pendingResponse("GET /api/auth/me", "User role retrieval");
      },

      /**
       * Logout integration point.
       * Teammate TODO: Revoke server session / clear HttpOnly cookie via POST /api/auth/logout.
       */
      async logout() {
        // TODO(backend): POST ${global.BhashaSetuConfig.backendOrigin}/api/auth/logout
        return pendingResponse("POST /api/auth/logout", "Logout");
      },

      async requestPasswordReset({ email }) {
        await wait(400);
        // TODO(backend): POST ${global.BhashaSetuConfig.backendOrigin}/api/auth/forgot-password
        return pendingResponse("POST /api/auth/forgot-password", "Password reset", { email });
      },
    },

    /* ------------------------------------------------------------------------
       CLASSROOMS & HISTORY
       Note: Existing FastAPI backend already defines POST /api/classes and
       GET /api/classes/{code}. This frontend keeps them as clean integration
       hooks without mutating or calling live APIs prematurely.
       ------------------------------------------------------------------------ */
    classes: {
      async createClassroom({ name, subject, sourceLanguage, targetLanguages }) {
        await wait(480);
        // TODO(backend): POST ${config.backendOrigin}/api/classes
        // Expected response: { code: "ABC123", name, subject, sourceLanguage, targetLanguages }
        return pendingResponse("POST /api/classes", "Classroom creation", {
          name,
          subject,
          sourceLanguage,
          targetLanguages,
        });
      },

      async joinClassroom({ code, studentName, preferredLanguage }) {
        await wait(420);
        // TODO(backend): GET ${config.backendOrigin}/api/classes/${encodeURIComponent(code)}
        // Then open WebSocket: ${config.wsOrigin}/ws/student
        return pendingResponse("GET /api/classes/{code}", "Joining classroom", {
          code,
          studentName,
          preferredLanguage,
        });
      },

      async fetchTeacherLectures() {
        // TODO(backend): GET ${config.backendOrigin}/api/lectures
        return pendingResponse("GET /api/lectures", "Loading lecture history");
      },

      async fetchStudentLectures() {
        // TODO(backend): GET ${config.backendOrigin}/api/student/lectures
        return pendingResponse("GET /api/student/lectures", "Loading recent lectures");
      },

      async fetchAvailableLectures() {
        // TODO(backend): GET ${config.backendOrigin}/api/student/lectures/available
        return pendingResponse("GET /api/student/lectures/available", "Loading available lectures");
      },

      async savePersonalNote({ title, body, language }) {
        await wait(280);
        // TODO(backend): POST ${config.backendOrigin}/api/student/notes
        return pendingResponse("POST /api/student/notes", "Saving personal note", {
          title,
          bodyLength: body ? body.length : 0,
          language,
        });
      },

      async fetchTranslationHistory() {
        // TODO(backend): GET ${config.backendOrigin}/api/student/translations
        return pendingResponse("GET /api/student/translations", "Loading translation history");
      },
    },

    /* ------------------------------------------------------------------------
       LIVE CLASSROOM (WebSockets + WebRTC + AI Notes)
       ------------------------------------------------------------------------ */
    classroom: {
      getSocketUrl(role) {
        const cfg = global.BhashaSetuConfig;
        return role === "teacher" ? `${cfg.wsOrigin}/ws/teacher` : `${cfg.wsOrigin}/ws/student`;
      },

      async requestToSpeak({ classCode, studentName, preferredLanguage }) {
        await wait(300);
        // TODO(backend): Send { type: "speak_request", name: studentName } over WS /ws/student
        return pendingResponse("WS /ws/student (speak_request)", "Request to speak", {
          classCode,
          studentName,
          preferredLanguage,
        });
      },

      async changePreferredLanguage({ language }) {
        await wait(180);
        // TODO(backend): Notify WS /ws/student or reconnect with updated language code
        return pendingResponse("WS /ws/student", "Updating translation language", { language });
      },

      async fetchLectureNotes({ lectureId, language }) {
        // TODO(backend): GET ${config.backendOrigin}/api/lectures/${lectureId}/notes?lang=${language}
        return pendingResponse("GET /api/lectures/{id}/notes", "Fetching AI lecture notes", {
          lectureId,
          language,
        });
      },
    },
  };

  global.BhashaSetuServices = BhashaSetuServices;
})(window);
