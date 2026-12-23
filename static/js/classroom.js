/* ============================================================================
   Bhasha-Setu AI — Live Classroom UI Controller (classroom.js)
   Interactive controls for video stage (real optional local camera preview),
   microphone & audio toggles, language switcher, caption layout & size,
   lecture notes tabs, and honest backend-pending placeholders.
   ============================================================================ */

document.addEventListener("DOMContentLoaded", () => {
  const Config = window.BhashaSetuConfig;
  const UI = window.BhashaSetuUI;
  const Services = window.BhashaSetuServices;
  const Auth = window.BhashaSetuAuth;

  // Strict authenticated route guard: role is read ONLY from verified session,
  // NEVER from URL ?role= parameter so users cannot spoof another role's controls.
  const session = Auth ? Auth.enforceRoute({ allowedRoles: ["teacher", "student"] }) : null;
  if (!session) return;

  Auth.hydrateSessionUI();

  const params = new URLSearchParams(window.location.search);
  const role = session.role;
  let selectedLang = params.get("lang") || (role === "teacher" ? "en" : "te");
  const roomName = params.get("room") || "Live Classroom";
  const classCode = params.get("code") || "";

  // DOM References
  const roomTitleEl = document.getElementById("roomTitle");
  const roomCodeBadge = document.getElementById("roomCodeBadge");
  const backLink = document.getElementById("roomBackLink");
  const langSelect = document.getElementById("classroomLangSelect");
  const translatedLangTag = document.getElementById("translatedLangTag");
  const overlayLangTag = document.getElementById("overlayLangTag");
  const videoStage = document.getElementById("videoStage");
  const localVideo = document.getElementById("localVideo");
  const cameraBtn = document.getElementById("cameraToggleBtn");
  const micBtn = document.getElementById("micToggleBtn");
  const audioBtn = document.getElementById("audioToggleBtn");
  const volumeSlider = document.getElementById("volumeSlider");
  const speakBtn = document.getElementById("askToSpeakBtn");
  const endSessionBtn = document.getElementById("endLectureDockBtn");
  const leaveBtn = document.getElementById("leaveRoomBtn");
  const captionGrid = document.getElementById("captionGrid");
  const layoutBtns = document.querySelectorAll("[data-caption-mode]");
  const fontDecBtn = document.getElementById("fontDecBtn");
  const fontIncBtn = document.getElementById("fontIncBtn");
  const connectionBtn = document.getElementById("connectionStatusBtn");
  const copyTranscriptBtn = document.getElementById("copyTranscriptBtn");
  const sideTabs = document.querySelectorAll(".side-tab");
  const sidePanes = document.querySelectorAll(".side-pane");
  const wsEndpointHint = document.getElementById("wsEndpointHint");
  const speakNoticeBox = document.getElementById("speakNoticeBox");

  // Local media state (strictly local preview when user clicks camera)
  let localStream = null;
  let micMuted = true;
  let audioMuted = false;
  let captionFontSize = 15;

  // Initialize header
  if (roomTitleEl) roomTitleEl.textContent = roomName;
  if (roomCodeBadge) {
    roomCodeBadge.textContent = classCode ? `CODE · ${classCode}` : "NO ACTIVE CODE";
  }

  // Language dropdown
  UI.populateLanguageSelect(langSelect, { selected: selectedLang, compact: true });
  const updateLangLabels = () => {
    const langObj = Config.getLanguage(selectedLang);
    if (translatedLangTag) translatedLangTag.textContent = `${langObj.name} · ${langObj.native}`;
    if (overlayLangTag) overlayLangTag.textContent = `${langObj.name} Subtitles`;
  };
  updateLangLabels();

  if (langSelect) {
    langSelect.addEventListener("change", async () => {
      selectedLang = langSelect.value;
      updateLangLabels();
      const res = await Services.classroom.changePreferredLanguage({ language: selectedLang });
      UI.toast({
        type: "pending",
        title: `Display set to ${Config.getLanguage(selectedLang).name}`,
        body: `Live stream switching awaits backend hook (${res.endpoint}).`,
      });
    });
  }

  // Strictly apply session role UI — remove unauthorized role controls from DOM
  document.body.dataset.role = role;
  if (role === "teacher") {
    document.querySelectorAll("[data-student-only]").forEach((el) => el.remove());
  } else {
    document.querySelectorAll("[data-teacher-only]").forEach((el) => el.remove());
  }

  if (backLink) {
    backLink.href = role === "teacher" ? Config.routes.teacher : Config.routes.student;
  }
  if (wsEndpointHint) {
    wsEndpointHint.textContent = Services.classroom.getSocketUrl(role);
  }
  const roleBadgeTop = document.getElementById("roomRoleBadgeTop");
  if (roleBadgeTop) {
    roleBadgeTop.textContent = role === "teacher" ? "Teacher Session" : "Student Session";
    roleBadgeTop.className = role === "teacher" ? "badge badge-cyan" : "badge badge-violet";
  }
  const modeBadge = document.getElementById("sessionModeBadge");
  if (modeBadge) {
    modeBadge.textContent = role === "teacher" ? "Teacher UI" : "Student UI";
    modeBadge.className = role === "teacher" ? "badge badge-cyan" : "badge badge-violet";
  }
  const roleLabel = document.getElementById("roomSideRoleLabel");
  if (roleLabel) {
    roleLabel.textContent = role === "teacher" ? "Connected Students" : "Audio Stream";
  }
  const videoRoleLabel = document.getElementById("videoRoleLabel");
  if (videoRoleLabel) {
    videoRoleLabel.textContent = role === "teacher"
      ? "Teacher Broadcast Stage"
      : "Awaiting Teacher Video Stream";
  }
  const videoRoleDesc = document.getElementById("videoRoleDesc");
  if (videoRoleDesc) {
    videoRoleDesc.textContent = role === "teacher"
      ? "Use Camera Off/On below to test your local camera preview. WebRTC broadcast requires WS /ws/teacher."
      : "Live video will appear once connected to an active teacher stream via WebRTC and WS /ws/student.";
  }
  if (leaveBtn) {
    const leaveLbl = leaveBtn.querySelector(".label-text");
    if (leaveLbl) leaveLbl.textContent = role === "teacher" ? "Dashboard" : "Leave";
  }
  if (endSessionBtn) {
    endSessionBtn.addEventListener("click", () => {
      stopCamera();
      UI.toast({
        type: "pending",
        title: "No active lecture to end",
        body: "Connect WS /ws/teacher to stop a live broadcast session.",
      });
    });
  }

  // Real optional local camera preview
  const stopCamera = () => {
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
    }
    if (localVideo) localVideo.srcObject = null;
    if (videoStage) videoStage.classList.remove("has-video");
    if (cameraBtn) {
      cameraBtn.classList.remove("is-active");
      const label = cameraBtn.querySelector(".label-text");
      if (label) label.textContent = "Camera Off";
    }
  };

  if (cameraBtn) {
    cameraBtn.addEventListener("click", async () => {
      if (localStream) {
        stopCamera();
        UI.toast({ type: "info", title: "Local camera stopped", body: "Preview turned off." });
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        UI.toast({
          type: "error",
          title: "Camera unavailable",
          body: "Your browser requires HTTPS or localhost for camera access.",
        });
        return;
      }

      try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (localVideo) localVideo.srcObject = localStream;
        if (videoStage) videoStage.classList.add("has-video");
        cameraBtn.classList.add("is-active");
        const label = cameraBtn.querySelector(".label-text");
        if (label) label.textContent = "Camera On";
        UI.toast({
          type: "info",
          title: "Local camera preview active",
          body: "Not broadcasting yet — connect WebRTC signaling in services.js.",
        });
      } catch (err) {
        UI.toast({
          type: "error",
          title: "Camera permission denied",
          body: err.message || "Allow camera access in your browser settings.",
        });
      }
    });
  }

  // Microphone toggle (UI state + honest notice — no fake transcription)
  if (micBtn) {
    const syncMic = () => {
      micBtn.classList.toggle("is-muted", micMuted);
      micBtn.classList.toggle("is-active", !micMuted);
      micBtn.setAttribute("aria-pressed", String(!micMuted));
      const label = micBtn.querySelector(".label-text");
      if (label) label.textContent = micMuted ? "Mic Muted" : "Mic Ready";
    };
    syncMic();

    micBtn.addEventListener("click", () => {
      micMuted = !micMuted;
      syncMic();
      UI.toast({
        type: micMuted ? "info" : "pending",
        title: micMuted ? "Microphone muted" : "Microphone toggled on",
        body: micMuted
          ? "Audio capture state is off."
          : `Live STT streaming awaits connection to ${Services.classroom.getSocketUrl(role)}.`,
      });
    });
  }

  // Speaker Audio mute & volume controls
  if (audioBtn) {
    const syncAudio = () => {
      audioBtn.classList.toggle("is-muted", audioMuted);
      audioBtn.setAttribute("aria-pressed", String(audioMuted));
      const label = audioBtn.querySelector(".label-text");
      if (label) label.textContent = audioMuted ? "Audio Muted" : "Audio On";
    };
    syncAudio();

    audioBtn.addEventListener("click", () => {
      audioMuted = !audioMuted;
      syncAudio();
      if (volumeSlider) volumeSlider.disabled = audioMuted;
      UI.toast({
        type: "info",
        title: audioMuted ? "Translated audio muted" : "Translated audio enabled",
        body: audioMuted ? "Incoming TTS playback will stay silent." : `Volume set to ${volumeSlider ? volumeSlider.value : 80}%.`,
      });
    });
  }

  if (volumeSlider) {
    volumeSlider.addEventListener("input", () => {
      volumeSlider.title = `Volume: ${volumeSlider.value}%`;
    });
  }

  // Ask teacher to speak
  if (speakBtn) {
    speakBtn.addEventListener("click", async () => {
      UI.setButtonLoading(speakBtn, true);
      const res = await Services.classroom.requestToSpeak({
        classCode,
        studentName: "Student",
        preferredLanguage: selectedLang,
      });
      UI.setButtonLoading(speakBtn, false);

      if (speakNoticeBox) {
        UI.renderNotice(speakNoticeBox, {
          type: "pending",
          title: "Raise-hand request not sent",
          message: "Backend WebSocket is disconnected. Connect",
          code: res.endpoint,
        });
      }
      UI.toast({
        type: "pending",
        title: "Backend connection required",
        body: `Speak requests send via ${res.endpoint}.`,
      });
    });
  }

  // Caption layout switcher
  layoutBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.captionMode;
      layoutBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      if (captionGrid) {
        captionGrid.classList.remove("mode-bilingual", "mode-translated", "mode-original");
        captionGrid.classList.add(`mode-${mode}`);
      }
    });
  });

  // Caption font size controls
  const applyFontSize = () => {
    document.documentElement.style.setProperty("--caption-size", `${captionFontSize}px`);
  };
  if (fontDecBtn) {
    fontDecBtn.addEventListener("click", () => {
      captionFontSize = Math.max(12, captionFontSize - 1);
      applyFontSize();
    });
  }
  if (fontIncBtn) {
    fontIncBtn.addEventListener("click", () => {
      captionFontSize = Math.min(22, captionFontSize + 1);
      applyFontSize();
    });
  }

  // Copy active class code badge
  if (roomCodeBadge) {
    roomCodeBadge.addEventListener("click", async () => {
      if (!classCode) {
        UI.toast({
          type: "pending",
          title: "No active class code",
          body: "Create or join a classroom once POST /api/classes is connected.",
        });
        return;
      }
      const ok = await UI.copyText(classCode);
      UI.toast({
        type: ok ? "info" : "error",
        title: ok ? "Class code copied" : "Copy failed",
        body: ok ? `Share ${classCode} with participants.` : "Please copy manually.",
      });
    });
  }

  // Auto-scroll toggle
  const autoScrollBtn = document.getElementById("autoScrollBtn");
  let autoScrollEnabled = true;
  if (autoScrollBtn) {
    autoScrollBtn.addEventListener("click", () => {
      autoScrollEnabled = !autoScrollEnabled;
      autoScrollBtn.classList.toggle("is-toggled", autoScrollEnabled);
      autoScrollBtn.setAttribute("aria-pressed", String(autoScrollEnabled));
      UI.toast({
        type: "info",
        title: autoScrollEnabled ? "Auto-scroll enabled" : "Auto-scroll paused",
        body: autoScrollEnabled ? "Newest sentences will stay in view." : "Caption scroll position locked.",
      });
    });
  }

  // Copy transcript & Export buttons (handle empty state honestly)
  if (copyTranscriptBtn) {
    copyTranscriptBtn.addEventListener("click", () => {
      UI.toast({
        type: "info",
        title: "No transcript lines yet",
        body: "Live transcript text will appear here once the backend STT stream connects.",
      });
    });
  }

  const downloadNotesBtn = document.getElementById("downloadNotesBtn");
  if (downloadNotesBtn) {
    downloadNotesBtn.addEventListener("click", () => {
      UI.toast({
        type: "pending",
        title: "Nothing to export yet",
        body: "Lecture notes and transcripts download once connected to GET /api/lectures/{id}/notes.",
      });
    });
  }

  // Side panel tabs (Notes / Key Terms / Requests)
  sideTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.sideTab;
      sideTabs.forEach((t) => t.classList.toggle("is-active", t === tab));
      sidePanes.forEach((p) => p.classList.toggle("is-active", p.id === `pane-${target}`));
    });
  });

  // Connection status button opens detail toast/modal
  if (connectionBtn) {
    connectionBtn.addEventListener("click", () => {
      const modal = document.getElementById("connectionModal");
      if (modal) modal.classList.add("is-open");
    });
  }

  UI.initModals();

  // Leave button cleans up local camera safely
  if (leaveBtn) {
    leaveBtn.addEventListener("click", (e) => {
      stopCamera();
      e.preventDefault();
      window.location.href = role === "teacher" ? Config.routes.teacher : Config.routes.student;
    });
  }

  window.addEventListener("beforeunload", stopCamera);
});
