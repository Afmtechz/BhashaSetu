/* ============================================================================
   Bhasha-Setu AI — Frontend Configuration (config.js)
   Centralized language registry, page routes, and backend endpoint map.
   No API keys or secrets belong in frontend code.
   ============================================================================ */

(function (global) {
  const params = new URLSearchParams(window.location.search);
  const queryBackend = params.get("backend");
  // ?backend= is for local development only, so a shared link cannot redirect sign-in data.
  const isLocal = (host) => host === "localhost" || host === "127.0.0.1";
  let override = null;
  try {
    if (queryBackend && isLocal(window.location.hostname) && isLocal(new URL(queryBackend).hostname)) {
      override = queryBackend;
    }
  } catch {
    // Ignore a malformed address.
  }
  const backendOrigin = (override || window.location.origin).replace(/\/+$/, "");
  const wsOrigin = backendOrigin.startsWith("https:")
    ? backendOrigin.replace(/^https:/, "wss:")
    : backendOrigin.replace(/^http:/, "ws:");

  const BhashaSetuConfig = {
    appName: "Bhasha-Setu AI",
    tagline: "One Classroom. Every Language. Zero Barriers.",
    backendOrigin,
    wsOrigin,

    // Exact frontend page routes (work under both FastAPI /static/ and static servers)
    routes: {
      landing: "/static/index.html",
      login: "/static/login.html",
      register: "/static/register.html",
      teacher: "/static/teacher.html",
      student: "/static/student.html",
      classroom: "/static/classroom.html",
    },

    // Backend endpoints reference (for teammate integration in services.js)
    endpoints: {
      health: "GET /health",
      session: "POST /api/auth/firebase",
      me: "GET /api/auth/me",
      role: "GET /api/auth/me",
      logout: "POST /api/auth/logout",
      createClass: "POST /api/classes",
      checkClass: "GET /api/classes/{code}",
      teacherLectures: "GET /api/lectures",
      studentAvailableLectures: "GET /api/student/lectures/available",
      studentLectures: "GET /api/student/lectures",
      studentTranslations: "GET /api/student/translations",
      studentNotes: "GET/POST /api/student/notes",
      lectureNotes: "GET /api/lectures/{id}/notes",
      teacherWs: "WS /ws/teacher",
      studentWs: "WS /ws/student",
    },

    // Supported classroom languages
    languages: [
      { code: "en", bcp47: "en-IN", name: "English", native: "English", glyph: "A", scriptClass: "" },
      { code: "hi", bcp47: "hi-IN", name: "Hindi", native: "हिन्दी", glyph: "अ", scriptClass: "lang-hi" },
      { code: "te", bcp47: "te-IN", name: "Telugu", native: "తెలుగు", glyph: "తె", scriptClass: "lang-te" },
      { code: "ta", bcp47: "ta-IN", name: "Tamil", native: "தமிழ்", glyph: "த", scriptClass: "lang-ta" },
      { code: "bn", bcp47: "bn-IN", name: "Bengali", native: "বাংলা", glyph: "বা", scriptClass: "lang-bn" },
      { code: "kn", bcp47: "kn-IN", name: "Kannada", native: "ಕನ್ನಡ", glyph: "ಕ", scriptClass: "" },
      { code: "ml", bcp47: "ml-IN", name: "Malayalam", native: "മലയാളം", glyph: "മ", scriptClass: "" },
      { code: "mr", bcp47: "mr-IN", name: "Marathi", native: "मराठी", glyph: "म", scriptClass: "lang-hi" },
      { code: "gu", bcp47: "gu-IN", name: "Gujarati", native: "ગુજરાતી", glyph: "ગ", scriptClass: "" },
      { code: "pa", bcp47: "pa-IN", name: "Punjabi", native: "ਪੰਜਾਬੀ", glyph: "ਪ", scriptClass: "" },
    ],

    getLanguage(code) {
      return this.languages.find((l) => l.code === code) || this.languages[0];
    },
  };

  global.BhashaSetuConfig = BhashaSetuConfig;
})(window);
