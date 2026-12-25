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
       Password reset uses the FastAPI auth endpoints and configured SMTP delivery.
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
        return apiRequest("/api/auth/forgot-password", {
          method: "POST",
          body: { email },
        });
      },

      async resetPassword({ token, password }) {
        return apiRequest("/api/auth/reset-password", {
          method: "POST",
          body: { token, password },
        });
      },

      async updatePreferences(preferences) {
        return apiRequest("/api/auth/me", {
          method: "PATCH",
          body: preferences,
        });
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
        return apiRequest("/api/lectures");
      },

      async fetchStudentLectures() {
        return apiRequest("/api/student/lectures");
      },

      async fetchAvailableLectures() {
        return apiRequest("/api/student/lectures/available");
      },

      async savePersonalNote({ title, body, language }) {
        return apiRequest("/api/student/notes", {
          method: "POST",
          body: { title, body, language },
        });
      },

      async fetchTranslationHistory() {
        return apiRequest("/api/student/translations");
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

      connectLive({ role, code, language, name, onOpen, onMessage, onClose, onError }) {
        if (!code) return null;
        let socket;
        try {
          socket = new WebSocket(this.getSocketUrl(role));
        } catch (error) {
          if (onError) onError(error);
          return null;
        }

        socket.addEventListener("open", () => {
          if (role === "teacher") {
            socket.send(JSON.stringify({ type: "teacher_join", code }));
          } else {
            socket.send(JSON.stringify({ type: "join", code, language, name }));
          }
          if (onOpen) onOpen(socket);
        });
        socket.addEventListener("message", (event) => {
          let message;
          try {
            message = JSON.parse(event.data);
          } catch {
            return;
          }
          if (onMessage) onMessage(message, socket);
        });
        socket.addEventListener("close", (event) => {
          if (onClose) onClose(event);
        });
        socket.addEventListener("error", (event) => {
          if (onError) onError(event);
        });
        return socket;
      },

      sendLive(socket, message) {
        if (!socket || socket.readyState !== WebSocket.OPEN) return false;
        socket.send(JSON.stringify(message));
        return true;
      },

      async requestToSpeak({ classCode, studentName, preferredLanguage }) {
        return pendingResponse("WS /ws/student (speak_request)", "Request to speak", {
          classCode,
          studentName,
          preferredLanguage,
        });
      },

      async changePreferredLanguage({ language }) {
        return { ok: true, endpoint: "WS /ws/student (set_language)", language };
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
