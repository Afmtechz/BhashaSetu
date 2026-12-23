/* Bhasha-Setu AI frontend API integration. */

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

  async function apiRequest(path, { method = "GET", body } = {}) {
    const endpoint = `${method} ${path}`;
    const config = global.BhashaSetuConfig;
    let response;

    try {
      response = await fetch(`${config.backendOrigin}${path}`, {
        method,
        credentials: "include",
        headers: body === undefined ? {} : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return {
        ok: false,
        endpoint,
        message: "Could not reach the server. Check that it is running and try again.",
      };
    }

    let data;
    try {
      data = await response.json();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return {
        ok: false,
        endpoint,
        message: `The server returned an unreadable response (${response.status}).`,
      };
    }

    if (!response.ok) {
      return {
        ...data,
        ok: false,
        endpoint,
        message: data.message || data.detail || `Request failed (${response.status}).`,
      };
    }

    return data;
  }

  const BhashaSetuServices = {
    system: {
      async health() {
        return apiRequest("/health");
      },
    },

    /* ------------------------------------------------------------------------
       AUTHENTICATION
       Sign-in, registration, session, and logout use the FastAPI auth router.
       Password reset remains pending until email delivery is configured.
       ------------------------------------------------------------------------ */
    auth: {
      /**
       * Sends credentials to POST /api/auth/login using the HttpOnly session cookie.
       * Return shape:
       *   { ok: true, user: { userId, fullName, email, role: "teacher" | "student", expiresAt } }
       * Never return or persist the password in browser storage.
       */
      async login({ email, password, rememberMe }) {
        return apiRequest("/api/auth/login", {
          method: "POST",
          body: { email, password, rememberMe: Boolean(rememberMe) },
        });
      },

      /**
       * Sends registration details to POST /api/auth/register and returns:
       *   { ok: true, user: { userId, fullName, email, role: "teacher" | "student", expiresAt } }
       */
      async register({ fullName, email, password, role }) {
        return apiRequest("/api/auth/register", {
          method: "POST",
          body: { fullName, email, password, role },
        });
      },

      /**
       * Session validation integration point.
       * Calls GET /api/auth/me to independently verify
       * identity and role against the backend (frontend checks are UX-only).
       * Expected response: { ok: true, user: { userId, fullName, email, role, expiresAt } }
       */
      async validateSession() {
        return apiRequest("/api/auth/me");
      },

      /**
       * Authoritative user role retrieval integration point.
       * Derives role only from the verified backend session.
       */
      async getUserRole() {
        const res = await this.validateSession();
        if (res && res.ok && res.user && res.user.role) {
          return { ok: true, role: res.user.role };
        }
        return res;
      },

      /**
       * Logout integration point.
       * Clears the HttpOnly session cookie via POST /api/auth/logout.
       */
      async logout() {
        return apiRequest("/api/auth/logout", { method: "POST" });
      },

      async requestPasswordReset({ email }) {
        await wait(400);
        // TODO(backend): POST ${global.BhashaSetuConfig.backendOrigin}/api/auth/forgot-password
        return pendingResponse("POST /api/auth/forgot-password", "Password reset", { email });
      },
    },

    /* ------------------------------------------------------------------------
       CLASSROOMS & HISTORY
       Classroom creation and joining use the existing FastAPI endpoints.
       History and notes hooks remain to be connected.
       ------------------------------------------------------------------------ */
    classes: {
      async createClassroom({ name, subject, sourceLanguage, targetLanguages }) {
        return apiRequest("/api/classes", {
          method: "POST",
          body: { name, subject, sourceLanguage, targetLanguages },
        });
      },

      async joinClassroom({ code, studentName, preferredLanguage }) {
        return apiRequest(`/api/classes/${encodeURIComponent(code)}/join`, {
          method: "POST",
          body: { studentName, preferredLanguage },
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
