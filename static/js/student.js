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

      if (res?.ok) {
        noteTitle.value = "";
        noteBody.value = "";
        UI.renderNotice(noteStatus, {
          type: "info",
          title: "Personal note saved",
          message: "Your study note is stored in your account.",
        });
        UI.toast({ type: "info", title: "Note saved", body: "Personal note added successfully." });
      } else {
        UI.renderNotice(noteStatus, {
          type: "error",
          title: "Could not save note",
          message: res?.message || "Please try again.",
        });
      }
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

  const translationTableBody = document.querySelector("#view-translations tbody");
  Services.classes.fetchTranslationHistory().then((res) => {
    if (!res?.ok || !translationTableBody) return;
    const translations = res.translations || [];
    if (!translations.length) {
      updateTransHint();
      return;
    }
    translationTableBody.innerHTML = translations.map((item) => `
      <tr>
        <td>${item.session}</td>
        <td>${item.original}</td>
        <td>${item.translated}</td>
        <td>${item.language}</td>
        <td>${item.createdAt || ""}</td>
      </tr>
    `).join("");
  });

  Services.classes.fetchAvailableLectures().then((res) => {
    const container = document.querySelector("#view-notes .dash-grid aside");
    if (!res?.ok || !container) return;
    const lectures = res.lectures || [];
    container.innerHTML = `<div class="panel-head"><div><h2>Available Lecture Info</h2><p>Open sessions shared with you</p></div></div>` +
      (lectures.length
        ? lectures.map((lecture) => `<div class="spec-item" style="margin:8px 12px;"><span>${lecture.name}</span><span class="badge ${lecture.live ? "badge-cyan" : "badge-pending"}">${lecture.live ? "Live" : lecture.code}</span></div>`).join("")
        : `<div class="empty-state" style="padding:26px 12px;"><div class="empty-title">No active lectures</div><p class="empty-desc">Join a classroom to see live session details.</p></div>`);
  });

  Services.classes.fetchStudentLectures().then((res) => {
    const container = document.querySelector("#view-lectures .panel-card");
    if (!res?.ok || !container) return;
    const lectures = res.lectures || [];
    const existing = container.querySelector(".empty-state");
    if (existing) existing.remove();
    if (!lectures.length) return;
    container.insertAdjacentHTML("beforeend", `
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Classroom</th><th>Code</th><th>Status</th><th>Students</th></tr></thead>
      <tbody>${lectures.map((lecture) => `<tr><td>${lecture.classroom}</td><td>${lecture.code}</td><td>${lecture.status}</td><td>${lecture.students}</td></tr>`).join("")}</tbody></table></div>
    `);
  });

  // Settings
  const settingsForm = document.getElementById("studentSettingsForm");
  if (settingsForm) {
    settingsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const res = await Services.auth.updatePreferences({
        preferredLanguage: defaultLang ? defaultLang.value : "te",
      });
      UI.toast(res?.ok
        ? { type: "info", title: "Preferences saved", body: "Your default subtitle and voice language is stored." }
        : { type: "error", title: "Could not save preferences", body: res?.message || "Please try again." });
    });
  }
});
