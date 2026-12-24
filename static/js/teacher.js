/* ============================================================================
   Bhasha-Setu AI — Teacher Dashboard Controller (teacher.js)
   Handles sidebar navigation, classroom creation validation, target language
   chips, class code display state, copy action, and live classroom handoff.
   ============================================================================ */

document.addEventListener("DOMContentLoaded", () => {
  const Config = window.BhashaSetuConfig;
  const UI = window.BhashaSetuUI;
  const Services = window.BhashaSetuServices;
  const Auth = window.BhashaSetuAuth;
  const Globe = window.BhashaSetuGlobe;

  // Strict Teacher-only route guard
  const session = Auth ? Auth.enforceRoute({ allowedRoles: ["teacher"] }) : null;
  if (!session) return;

  Auth.hydrateSessionUI();
  const avatarEl = document.getElementById("teacherAvatar");
  if (avatarEl && session.fullName) {
    avatarEl.textContent = session.fullName.charAt(0).toUpperCase();
  }

  // Show redirect notice if a teacher was bounced back from student.html
  const roleNoticeBox = document.getElementById("teacherRoleNotice");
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

  // Populate language dropdowns
  const sourceLang = document.getElementById("teacherSourceLang");
  const quickLang = document.getElementById("quickSourceLang");
  const historyLangFilter = document.getElementById("historyLangFilter");

  UI.populateLanguageSelect(sourceLang, { includeCodes: ["en", "te", "hi"], selected: "en", includeAuto: true });
  UI.populateLanguageSelect(quickLang, { includeCodes: ["en", "te", "hi"], selected: "en", includeAuto: true });
  if (historyLangFilter) {
    Config.languages.forEach((l) => {
      const opt = document.createElement("option");
      opt.value = l.code;
      opt.textContent = `${l.name} (${l.native})`;
      historyLangFilter.appendChild(opt);
    });
  }

  // Target language multi-select chips
  const chipContainer = document.getElementById("targetLangChips");
  const targetLangCount = document.getElementById("targetLangCount");
  const selectedTargets = new Set(["te", "hi"]);
  const updateTargetCount = () => {
    if (targetLangCount) {
      targetLangCount.textContent = `${selectedTargets.size} selected`;
    }
  };
  if (chipContainer) {
    Config.languages
      .filter((l) => l.code !== "en")
      .forEach((lang) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `lang-toggle-chip${selectedTargets.has(lang.code) ? " is-selected" : ""}`;
        chip.dataset.lang = lang.code;
        chip.setAttribute("aria-pressed", String(selectedTargets.has(lang.code)));

        const dot = document.createElement("span");
        dot.className = "dot";
        const label = document.createElement("span");
        label.textContent = `${lang.name} · ${lang.native}`;
        chip.appendChild(dot);
        chip.appendChild(label);

        chip.addEventListener("click", () => {
          if (selectedTargets.has(lang.code)) {
            selectedTargets.delete(lang.code);
            chip.classList.remove("is-selected");
            chip.setAttribute("aria-pressed", "false");
          } else {
            selectedTargets.add(lang.code);
            chip.classList.add("is-selected");
            chip.setAttribute("aria-pressed", "true");
          }
          updateTargetCount();
          const err = document.getElementById("targetLangError");
          if (err && selectedTargets.size > 0) err.textContent = "";
        });

        chipContainer.appendChild(chip);
      });
    updateTargetCount();
  }

  // Create Classroom Form
  const createForm = document.getElementById("createClassForm");
  const classNameInput = document.getElementById("classroomName");
  const subjectInput = document.getElementById("classroomSubject");
  const createBtn = document.getElementById("createClassBtn");
  const createStatus = document.getElementById("createClassStatus");
  const codeDisplay = document.getElementById("activeClassCode");
  const copyCodeBtn = document.getElementById("copyClassCodeBtn");
  const launchRoomBtn = document.getElementById("launchLectureBtn");
  let activeClassCode = null; // Strictly null until backend returns a real code

  if (createForm) {
    const nameField = classNameInput.closest(".field");
    classNameInput.addEventListener("input", () => UI.setFieldError(nameField, ""));

    createForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (createStatus) createStatus.textContent = "";

      const name = classNameInput.value.trim();
      const subject = subjectInput ? subjectInput.value.trim() : "";
      const targetErr = document.getElementById("targetLangError");
      let valid = true;

      if (name.length < 3) {
        UI.setFieldError(nameField, "Enter a classroom name (at least 3 characters).");
        valid = false;
      } else {
        UI.setFieldError(nameField, "");
      }

      if (selectedTargets.size === 0) {
        if (targetErr) targetErr.textContent = "Select at least one student target language.";
        valid = false;
      } else if (targetErr) {
        targetErr.textContent = "";
      }

      if (!valid) return;

      UI.setButtonLoading(createBtn, true);
      const res = await Services.classes.createClassroom({
        name,
        subject,
        sourceLanguage: sourceLang ? sourceLang.value : "en",
        targetLanguages: Array.from(selectedTargets),
      });
      UI.setButtonLoading(createBtn, false);

      if (!res || !res.ok || !res.code) {
        const message = res?.message || "The classroom could not be created. Please try again.";
        UI.renderNotice(createStatus, {
          type: "error",
          title: "Classroom creation failed",
          message,
        });
        UI.toast({ type: "error", title: "Could not create classroom", body: message });
        return;
      }

      activeClassCode = res.code;
      if (codeDisplay) {
        codeDisplay.textContent = activeClassCode;
        codeDisplay.classList.remove("is-placeholder");
      }
      UI.renderNotice(createStatus, {
        type: "info",
        title: "Classroom created",
        message: `Share code ${activeClassCode} with your students.`,
      });
      UI.toast({ type: "info", title: "Classroom ready", body: `Class code: ${activeClassCode}` });
    });
  }

  // Copy class code button
  if (copyCodeBtn) {
    copyCodeBtn.addEventListener("click", async () => {
      if (!activeClassCode) {
        UI.toast({
          type: "pending",
          title: "No active class code",
          body: "Create a classroom once the backend endpoint is connected.",
        });
        return;
      }
      const ok = await UI.copyText(activeClassCode);
      UI.toast({
        type: ok ? "info" : "error",
        title: ok ? "Class code copied" : "Copy failed",
        body: ok ? `Share ${activeClassCode} with your students.` : "Copy the code manually.",
      });
    });
  }

  // Start Live Lecture navigation (role comes strictly from session, never URL)
  const openClassroom = () => {
    const params = new URLSearchParams({
      lang: sourceLang ? sourceLang.value : quickLang ? quickLang.value : "en",
      room: classNameInput?.value.trim() || "Classroom Session",
    });
    if (activeClassCode) params.set("code", activeClassCode);
    window.location.href = `${Config.routes.classroom}?${params.toString()}`;
  };

  if (launchRoomBtn) launchRoomBtn.addEventListener("click", openClassroom);
  const bannerStartBtn = document.getElementById("bannerStartBtn");
  if (bannerStartBtn) bannerStartBtn.addEventListener("click", openClassroom);

  // Teacher classroom management controls (End Lecture & Mic Standby toggle)
  const endLectureBtn = document.getElementById("mgmtEndLectureBtn");
  if (endLectureBtn) {
    endLectureBtn.addEventListener("click", () => {
      UI.toast({
        type: "pending",
        title: "No active lecture session",
        body: "Connect WS /ws/teacher in /static/js/services.js to start and end live broadcasts.",
      });
    });
  }

  const mgmtMicBtn = document.getElementById("mgmtMicToggleBtn");
  let mgmtMicMuted = true;
  if (mgmtMicBtn) {
    mgmtMicBtn.addEventListener("click", () => {
      mgmtMicMuted = !mgmtMicMuted;
      mgmtMicBtn.setAttribute("aria-pressed", String(!mgmtMicMuted));
      mgmtMicBtn.textContent = mgmtMicMuted ? "Unmute Mic (Standby)" : "Mute Mic (Standby)";
      mgmtMicBtn.classList.toggle("btn-primary", !mgmtMicMuted);
      mgmtMicBtn.classList.toggle("btn-glass", mgmtMicMuted);
      const micBadge = document.getElementById("mgmtMicStatus");
      if (micBadge) {
        micBadge.textContent = mgmtMicMuted ? "Muted" : "Armed (No WS)";
        micBadge.className = mgmtMicMuted ? "badge badge-error" : "badge badge-pending";
      }
      UI.toast({
        type: mgmtMicMuted ? "info" : "pending",
        title: mgmtMicMuted ? "Teacher mic muted" : "Teacher mic armed (UI only)",
        body: mgmtMicMuted ? "Audio capture remains off." : "Live streaming awaits WS /ws/teacher.",
      });
    });
  }

  // Quick class code status refresh hint
  if (codeDisplay) {
    codeDisplay.textContent = "------";
    codeDisplay.classList.add("is-placeholder");
  }

  // Reset create classroom form
  const resetCreateBtn = document.getElementById("resetCreateFormBtn");
  if (resetCreateBtn && createForm) {
    resetCreateBtn.addEventListener("click", () => {
      createForm.reset();
      if (createStatus) createStatus.textContent = "";
      activeClassCode = null;
      if (codeDisplay) {
        codeDisplay.textContent = "------";
        codeDisplay.classList.add("is-placeholder");
      }
      UI.setFieldError(classNameInput.closest(".field"), "");
      const targetErr = document.getElementById("targetLangError");
      if (targetErr) targetErr.textContent = "";
      selectedTargets.clear();
      ["te", "hi"].forEach((code) => selectedTargets.add(code));
      document.querySelectorAll("#targetLangChips .lang-toggle-chip").forEach((chip) => {
        const active = selectedTargets.has(chip.dataset.lang);
        chip.classList.toggle("is-selected", active);
        chip.setAttribute("aria-pressed", String(active));
      });
      updateTargetCount();
      UI.toast({ type: "info", title: "Form reset", body: "Classroom fields restored to defaults." });
    });
  }

  // History search & filter feedback
  const historySearch = document.getElementById("historySearch");
  const historyFilterMsg = document.getElementById("historyFilterMsg");
  const clearHistoryFilterBtn = document.getElementById("clearHistoryFilterBtn");
  const updateHistoryHint = () => {
    if (!historyFilterMsg) return;
    const q = historySearch ? historySearch.value.trim() : "";
    const lang = historyLangFilter ? historyLangFilter.value : "all";
    if (q || lang !== "all") {
      historyFilterMsg.textContent = `Filter ready (query: "${q || "any"}", language: ${lang}). Waiting for GET /api/lectures data.`;
    } else {
      historyFilterMsg.textContent = "Connect GET /api/lectures in /static/js/services.js to populate past lectures.";
    }
  };
  if (historySearch) historySearch.addEventListener("input", updateHistoryHint);
  if (historyLangFilter) historyLangFilter.addEventListener("change", updateHistoryHint);
  if (clearHistoryFilterBtn) {
    clearHistoryFilterBtn.addEventListener("click", () => {
      if (historySearch) historySearch.value = "";
      if (historyLangFilter) historyLangFilter.value = "all";
      updateHistoryHint();
    });
  }

  const historyTableBody = document.querySelector("#view-history tbody");
  const renderLectureHistory = (lectures) => {
    if (!historyTableBody) return;
    if (!lectures.length) {
      updateHistoryHint();
      return;
    }
    historyTableBody.innerHTML = lectures.map((lecture) => {
      const duration = lecture.durationSeconds == null
        ? "Live"
        : `${Math.floor(lecture.durationSeconds / 60)}m ${lecture.durationSeconds % 60}s`;
      return `<tr><td>${lecture.classroom}</td><td>${lecture.code}</td><td>${lecture.language}</td><td>${duration}</td><td>${lecture.students}</td><td>${lecture.status}</td></tr>`;
    }).join("");
  };
  Services.classes.fetchTeacherLectures().then((res) => {
    if (res?.ok && Array.isArray(res.lectures)) renderLectureHistory(res.lectures);
  });

  // Settings
  const settingsForm = document.getElementById("teacherSettingsForm");
  if (settingsForm) {
    settingsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const summaryEnabled = settingsForm.querySelector('input[type="checkbox"]');
      const res = await Services.auth.updatePreferences({
        preferredLanguage: quickLang ? quickLang.value : "en",
        aiSummaryEnabled: Boolean(summaryEnabled?.checked),
      });
      UI.toast(res?.ok
        ? { type: "info", title: "Preferences saved", body: "Your default language and summary setting are stored." }
        : { type: "error", title: "Could not save preferences", body: res?.message || "Please try again." });
    });
  }
});
