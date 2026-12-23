/* ============================================================================
   Bhasha-Setu AI — Student Dashboard Controller (student.js)
   Handles sidebar navigation, join classroom validation, preferred language
   selection, recent lectures & translation history filter states.
   ============================================================================ */

document.addEventListener("DOMContentLoaded", () => {
  const Config = window.BhashaSetuConfig;
  const UI = window.BhashaSetuUI;
  const Services = window.BhashaSetuServices;
  const Auth = window.BhashaSetuAuth;
  const Globe = window.BhashaSetuGlobe;

  // Strict Student-only route guard
  const session = Auth ? Auth.enforceRoute({ allowedRoles: ["student"] }) : null;
  if (!session) return;

  Auth.hydrateSessionUI();
  const avatarEl = document.getElementById("studentAvatar");
  if (avatarEl && session.fullName) {
    avatarEl.textContent = session.fullName.charAt(0).toUpperCase();
  }

  // Pre-fill display name from verified session
  const joinNameField = document.getElementById("joinStudentName");
  if (joinNameField && !joinNameField.value && session.fullName) {
    joinNameField.value = session.fullName;
  }

  // Show redirect notice if a student was bounced back from teacher.html
  const roleNoticeBox = document.getElementById("studentRoleNotice");
  if (roleNoticeBox) {
    const notice = Auth.getRedirectNotice();
    if (notice) UI.renderNotice(roleNoticeBox, notice);
  }

  if (Globe) Globe.initAmbientOcean("dashAmbient");
  UI.initSidebar();
  const backendStatus = document.getElementById("backendStatus");
  if (backendStatus) {
    Services.system.health().then((health) => {
      const connected = health?.status === "ok";
      backendStatus.textContent = connected ? "Backend Connected" : "Backend Unavailable";
      backendStatus.className = `badge ${connected ? "badge-cyan" : "badge-pending"}`;
    });
  }

  const prefLang = document.getElementById("studentPrefLang");
  const defaultLang = document.getElementById("studentDefaultLang");
  const transLangFilter = document.getElementById("translationLangFilter");

  UI.populateLanguageSelect(prefLang, { includeCodes: ["te", "hi", "ta", "bn", "kn", "ml", "mr", "gu", "pa"], selected: "te" });
  UI.populateLanguageSelect(defaultLang, { includeCodes: ["te", "hi", "ta", "bn", "kn", "ml", "mr", "gu", "pa"], selected: "te" });

  // Live selected output language spotlight card
  const glyphOrb = document.getElementById("studentLangGlyph");
  const langNameEl = document.getElementById("studentLangName");
  const langNativeEl = document.getElementById("studentLangNative");
  const langBcpEl = document.getElementById("studentLangBcp");
  const syncLanguageSpotlight = () => {
    if (!prefLang || !glyphOrb) return;
    const lang = Config.getLanguage(prefLang.value);
    glyphOrb.textContent = lang.glyph;
    glyphOrb.className = `lang-glyph-orb ${lang.scriptClass || ""}`;
    void glyphOrb.offsetWidth;
    glyphOrb.classList.add("is-pop");
    setTimeout(() => glyphOrb.classList.remove("is-pop"), 280);
    if (langNameEl) langNameEl.textContent = lang.name;
    if (langNativeEl) langNativeEl.textContent = lang.native;
    if (langBcpEl) langBcpEl.textContent = `${lang.bcp47} · Voice & Captions`;
  };
  if (prefLang) {
    prefLang.addEventListener("change", syncLanguageSpotlight);
    syncLanguageSpotlight();
  }

  if (transLangFilter) {
    Config.languages
      .filter((l) => l.code !== "en")
      .forEach((l) => {
        const opt = document.createElement("option");
        opt.value = l.code;
        opt.textContent = `${l.name} (${l.native})`;
        transLangFilter.appendChild(opt);
      });
  }

  // Join Classroom Form
  const joinForm = document.getElementById("joinClassForm");
  const codeInput = document.getElementById("joinClassCode");
  const nameInput = document.getElementById("joinStudentName");
  const joinBtn = document.getElementById("joinClassBtn");
  const joinStatus = document.getElementById("joinClassStatus");
  const previewBtn = document.getElementById("previewClassroomBtn");

  if (codeInput) {
    codeInput.addEventListener("input", () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 12);
      UI.setFieldError(codeInput.closest(".field"), "");
    });
  }

  if (nameInput) {
    nameInput.addEventListener("input", () => UI.setFieldError(nameInput.closest(".field"), ""));
  }

  if (joinForm) {
    joinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (joinStatus) joinStatus.textContent = "";

      const code = codeInput.value.trim().toUpperCase();
      const studentName = nameInput.value.trim();
      const preferredLanguage = prefLang ? prefLang.value : "te";
      let valid = true;

      if (code.length < 4) {
        UI.setFieldError(codeInput.closest(".field"), "Enter a valid classroom code (at least 4 characters).");
        valid = false;
      } else {
        UI.setFieldError(codeInput.closest(".field"), "");
      }

      if (studentName.length < 2) {
        UI.setFieldError(nameInput.closest(".field"), "Enter your display name (at least 2 characters).");
        valid = false;
      } else {
        UI.setFieldError(nameInput.closest(".field"), "");
      }

      if (!valid) return;

      UI.setButtonLoading(joinBtn, true);
      const res = await Services.classes.joinClassroom({ code, studentName, preferredLanguage });
      UI.setButtonLoading(joinBtn, false);

      if (!res || !res.ok) {
        const message = res?.message || "Could not join this classroom. Check the code and try again.";
        UI.renderNotice(joinStatus, {
          type: "error",
          title: "Could not join classroom",
          message,
        });
        UI.toast({ type: "error", title: "Classroom join failed", body: message });
        return;
      }

      UI.renderNotice(joinStatus, {
        type: "info",
        title: "Classroom joined",
        message: `${res.classroom?.name || "Classroom"} is saved to your account. You can connect when the teacher starts a live lecture.`,
      });
      UI.toast({ type: "info", title: "Classroom joined", body: res.classroom?.name || code });
    });
  }

  // Open live classroom UI (role comes strictly from session, never URL)
  if (previewBtn) {
    previewBtn.addEventListener("click", () => {
      const params = new URLSearchParams({
        lang: prefLang ? prefLang.value : "te",
        room: "Classroom Session",
      });
      if (codeInput?.value.trim()) params.set("code", codeInput.value.trim().toUpperCase());
      window.location.href = `${Config.routes.classroom}?${params.toString()}`;
    });
  }

  // Personal Notes form (honest backend integration placeholder)
  const noteForm = document.getElementById("personalNoteForm");
  const noteTitle = document.getElementById("personalNoteTitle");
  const noteBody = document.getElementById("personalNoteBody");
  const noteBtn = document.getElementById("saveNoteBtn");
  const noteStatus = document.getElementById("personalNoteStatus");
  if (noteForm) {
    noteForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (noteStatus) noteStatus.textContent = "";
      const title = noteTitle.value.trim();
      const body = noteBody.value.trim();
      let valid = true;

      if (title.length < 2) {
        UI.setFieldError(noteTitle.closest(".field"), "Enter a short note title.");
        valid = false;
      } else {
        UI.setFieldError(noteTitle.closest(".field"), "");
      }
      if (body.length < 4) {
        UI.setFieldError(noteBody.closest(".field"), "Write at least a few words for your note.");
        valid = false;
      } else {
        UI.setFieldError(noteBody.closest(".field"), "");
      }
      if (!valid) return;

      UI.setButtonLoading(noteBtn, true);
      const res = await Services.classes.savePersonalNote({
        title,
        body,
        language: prefLang ? prefLang.value : "te",
      });
      UI.setButtonLoading(noteBtn, false);

      UI.renderNotice(noteStatus, {
        type: "pending",
        title: "Personal notes API not connected",
        message: "Note validated cleanly, not saved remotely yet. Connect",
        code: res.endpoint,
      });
    });
  }

  // Translation history filter feedback
  const transSearch = document.getElementById("translationSearch");
  const transHint = document.getElementById("translationFilterMsg");
  const clearTransBtn = document.getElementById("clearTranslationFilterBtn");
  const updateTransHint = () => {
    if (!transHint) return;
    const q = transSearch ? transSearch.value.trim() : "";
    const lang = transLangFilter ? transLangFilter.value : "all";
    transHint.textContent = q || lang !== "all"
      ? `Filter ready (query: "${q || "any"}", language: ${lang}). Waiting for GET /api/student/translations.`
      : "Connect GET /api/student/translations in /static/js/services.js to load saved translations.";
  };
  if (transSearch) transSearch.addEventListener("input", updateTransHint);
  if (transLangFilter) transLangFilter.addEventListener("change", updateTransHint);
  if (clearTransBtn) {
    clearTransBtn.addEventListener("click", () => {
      if (transSearch) transSearch.value = "";
      if (transLangFilter) transLangFilter.value = "all";
      updateTransHint();
    });
  }

  // Settings placeholder
  const settingsForm = document.getElementById("studentSettingsForm");
  if (settingsForm) {
    settingsForm.addEventListener("submit", (e) => {
      e.preventDefault();
      UI.toast({
        type: "pending",
        title: "Preferences endpoint pending",
        body: "Saved language preferences will sync once backend user APIs are connected.",
      });
    });
  }
});
