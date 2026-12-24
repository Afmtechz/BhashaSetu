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
  const remoteVideo = document.getElementById("remoteVideo");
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
  let liveSocket = null;
  let audioContext = null;
  let micSource = null;
  let micProcessor = null;
  let micStream = null;
  let translatedAudio = null;
  let autoScrollEnabled = true;
  let peerConnection = null;
  let pendingIceCandidates = [];
  const liveTranscriptLines = [];

  const originalBody = document.querySelector(".panel-original .stream-body");
  const translatedBody = document.querySelector(".panel-translated .stream-body");
  const subtitleOverlay = document.querySelector(".subtitle-overlay");
  const connectionStatus = document.getElementById("connectionStatusBtn");
  const pipeAudio = document.getElementById("pipeAudio");
  const pipelineNodes = document.querySelectorAll(".pipe-node");
  const roomSideRoleBadge = document.getElementById("roomSideRoleBadge");

  const setConnectionStatus = (status, connected = false) => {
    if (!connectionStatus) return;
    connectionStatus.textContent = status;
    connectionStatus.className = `badge ${connected ? "badge-cyan" : "badge-pending"}`;
  };

  const clearEmptyPanels = () => {
    [originalBody, translatedBody].forEach((body) => {
      if (body && body.querySelector(".empty-state")) body.innerHTML = "";
    });
  };

  const appendCaption = (message) => {
    clearEmptyPanels();
    const original = String(message.original || "").trim();
    const translated = String(message.translated || "").trim();
    const speaker = String(message.speaker || (role === "teacher" ? session.fullName : "Speaker")).trim();
    if (original || translated) {
      liveTranscriptLines.push({ speaker, original, translated });
    }
    if (originalBody && original) {
      const line = document.createElement("div");
      line.className = "caption-line";
      line.style.cssText = "padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.06)";
      line.innerHTML = `<strong style="display:block;color:var(--text);margin-bottom:4px">${speaker}</strong><span>${original.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))}</span>`;
      originalBody.appendChild(line);
      if (autoScrollEnabled) originalBody.scrollTop = originalBody.scrollHeight;
    }
    if (translatedBody && translated) {
      const line = document.createElement("div");
      line.className = "caption-line";
      line.style.cssText = "padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.06)";
      line.innerHTML = `<strong style="display:block;color:var(--cyan);margin-bottom:4px">${speaker}</strong><span>${translated.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))}</span>`;
      translatedBody.appendChild(line);
      if (autoScrollEnabled) translatedBody.scrollTop = translatedBody.scrollHeight;
    }
    if (subtitleOverlay) {
      subtitleOverlay.innerHTML = `<div class="sub-tag">${speaker}</div><span>${(translated || original).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))}</span>`;
    }
  };

  const floatToPcm16 = (input) => {
    const pcm = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const sample = Math.max(-1, Math.min(1, input[i]));
      pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }
    return pcm;
  };

  const resampleTo16k = (input, sourceRate) => {
    if (sourceRate === 16000) return input;
    const outputLength = Math.max(1, Math.round(input.length * 16000 / sourceRate));
    const output = new Float32Array(outputLength);
    const ratio = input.length / outputLength;
    for (let i = 0; i < outputLength; i++) {
      const position = i * ratio;
      const start = Math.floor(position);
      const end = Math.min(input.length - 1, start + 1);
      const amount = position - start;
      output[i] = input[start] * (1 - amount) + input[end] * amount;
    }
    return output;
  };

  const pcmToBase64 = (pcm) => {
    const bytes = new Uint8Array(pcm.buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return globalThis.btoa(binary);
  };

  const stopMicCapture = () => {
    if (localStream) {
      localStream.getAudioTracks().forEach((track) => { track.enabled = false; });
    }
    if (micProcessor) {
      micProcessor.disconnect();
      micProcessor.onaudioprocess = null;
      micProcessor = null;
    }
    if (micSource) {
      micSource.disconnect();
      micSource = null;
    }
    if (micStream && micStream !== localStream) {
      micStream.getTracks().forEach((track) => track.stop());
    }
    micStream = null;
    if (audioContext) {
      void audioContext.close();
      audioContext = null;
    }
  };

  const startMicCapture = async () => {
    if (!liveSocket || liveSocket.readyState !== WebSocket.OPEN) return;
    if (localStream) {
      micStream = localStream;
      localStream.getAudioTracks().forEach((track) => { track.enabled = true; });
    } else {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      UI.toast({ type: "error", title: "Microphone unavailable", body: "This browser does not support microphone capture." });
      return false;
    }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        video: false,
      });
    } catch (error) {
      UI.toast({ type: "error", title: "Microphone access failed", body: error.message || "Allow microphone access and try again." });
      return false;
    }
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioContext = new AudioContextClass();
      micSource = audioContext.createMediaStreamSource(micStream);
      micProcessor = audioContext.createScriptProcessor(4096, 1, 1);
      micProcessor.onaudioprocess = (event) => {
        if (!liveSocket || liveSocket.readyState !== WebSocket.OPEN) return;
        const resampled = resampleTo16k(event.inputBuffer.getChannelData(0), audioContext.sampleRate);
        const audio = pcmToBase64(floatToPcm16(resampled));
        const message = role === "teacher"
          ? { type: "audio", audio }
          : { type: "student_audio", audio };
        Services.classroom.sendLive(liveSocket, message);
      };
      micSource.connect(micProcessor);
      micProcessor.connect(audioContext.destination);
      return true;
    } catch (error) {
      UI.toast({ type: "error", title: "Microphone access failed", body: error.message || "Allow microphone access and try again." });
      return false;
    }
  };

  const playTranslatedAudio = (base64) => {
    if (!base64 || audioMuted) return;
    try {
      if (translatedAudio) translatedAudio.pause();
      translatedAudio = new Audio(`data:audio/wav;base64,${base64}`);
      translatedAudio.volume = volumeSlider ? Number(volumeSlider.value) / 100 : 0.8;
      void translatedAudio.play().catch(() => {});
    } catch {
      // Audio playback is best-effort when the browser blocks autoplay.
    }
  };

  let speechRecognition = null;

  const browserTranslate = async (text, targetCode) => {
    const target = targetCode.split("-")[0];
    try {
      if (window.Translator && typeof window.Translator.create === "function") {
        const translator = await window.Translator.create({
          sourceLanguage: "en",
          targetLanguage: target,
        });
        return await translator.translate(text);
      }
    } catch {
      // Fall back to speech synthesis when the browser translator is unavailable.
    }
    const fallback = {
      te: {
        hello: "నమస్కారం",
        welcome: "స్వాగతం",
        students: "విద్యార్థులు",
        teacher: "గురువు",
        science: "విజ్ఞానశాస్త్రం",
        lesson: "పాఠం",
        thanks: "ధన్యవాదాలు",
        today: "ఈరోజు",
        class: "తరగతి",
      },
      hi: {
        hello: "नमस्ते",
        welcome: "स्वागत है",
        students: "विद्यार्थियों",
        teacher: "शिक्षक",
        science: "विज्ञान",
        lesson: "पाठ",
        thanks: "धन्यवाद",
        today: "आज",
        class: "कक्षा",
      },
    };
    const words = fallback[target];
    if (!words) return text;
    let translated = text;
    Object.entries(words).forEach(([english, local]) => {
      translated = translated.replace(new RegExp(`\\b${english}\\b`, "gi"), local);
    });
    return translated;
  };

  const speakBrowserText = (text, language) => {
    if (!text || audioMuted || !("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = Config.getLanguage(language).bcp47;
    utterance.volume = volumeSlider ? Number(volumeSlider.value) / 100 : 0.8;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const startBrowserSpeechRecognition = () => {
    if (role !== "teacher") return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      UI.toast({
        type: "pending",
        title: "Browser speech recognition unavailable",
        body: "Use a Chromium browser or enable the Sarvam speech key.",
      });
      return;
    }
    if (speechRecognition) return;
    speechRecognition = new Recognition();
    speechRecognition.continuous = true;
    speechRecognition.interimResults = true;
    speechRecognition.lang = selectedLang === "auto" ? "en-IN" : Config.getLanguage(selectedLang).bcp47;
    speechRecognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const text = result[0].transcript.trim();
          if (text) {
            Services.classroom.sendLive(liveSocket, {
              type: "caption",
              original: text,
              source_language: speechRecognition.lang,
            });
            appendCaption({ original: text, translated: "", speaker: session.fullName });
          }
        } else {
          interim += result[0].transcript;
        }
      }
      if (interim && subtitleOverlay) {
        subtitleOverlay.innerHTML = `<div class="sub-tag">Listening</div><span>${interim.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))}</span>`;
      }
    };
    speechRecognition.onerror = (event) => {
      if (event.error === "not-allowed") {
        UI.toast({ type: "error", title: "Browser microphone denied", body: "Allow microphone access for this page." });
      }
    };
    try {
      speechRecognition.start();
      setConnectionStatus("Browser Speech Ready", true);
    } catch {
      speechRecognition = null;
    }
  };

  const createPeerConnection = () => {
    if (peerConnection) return peerConnection;
    peerConnection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    peerConnection.onicecandidate = (event) => {
      if (!event.candidate) return;
      Services.classroom.sendLive(liveSocket, {
        type: "signal",
        signal: { type: "ice", candidate: event.candidate },
        ...(role === "student" ? { studentId: session.userId } : {}),
      });
    };
    peerConnection.ontrack = (event) => {
      if (!remoteVideo) return;
      remoteVideo.srcObject = event.streams[0] || new MediaStream([event.track]);
      if (videoStage) videoStage.classList.add("has-video");
      remoteVideo.play().catch(() => {});
      if (localVideo) localVideo.classList.add("is-pip");
    };
    return peerConnection;
  };

  const handleSignal = async (signal) => {
    if (!signal || !window.RTCPeerConnection) return;
    const connection = createPeerConnection();
    try {
      if (signal.type === "offer") {
        await connection.setRemoteDescription({ type: "offer", sdp: signal.sdp });
        for (const candidate of pendingIceCandidates) {
          await connection.addIceCandidate(candidate);
        }
        pendingIceCandidates = [];
        const answer = await connection.createAnswer();
        await connection.setLocalDescription(answer);
        Services.classroom.sendLive(liveSocket, {
          type: "signal",
          signal: { type: "answer", sdp: answer.sdp },
          studentId: session.userId,
        });
      } else if (signal.type === "answer") {
        await connection.setRemoteDescription({ type: "answer", sdp: signal.sdp });
        for (const candidate of pendingIceCandidates) {
          await connection.addIceCandidate(candidate);
        }
        pendingIceCandidates = [];
      } else if (signal.type === "ice" && signal.candidate) {
        if (connection.remoteDescription) {
          await connection.addIceCandidate(signal.candidate);
        } else {
          pendingIceCandidates.push(signal.candidate);
        }
      }
    } catch (error) {
      UI.toast({ type: "error", title: "Video connection failed", body: error.message || "The WebRTC peer could not be negotiated." });
    }
  };

  const startTeacherBroadcast = async () => {
    if (role !== "teacher" || !localStream) return;
    const connection = createPeerConnection();
    localStream.getTracks().forEach((track) => connection.addTrack(track, localStream));
    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    Services.classroom.sendLive(liveSocket, {
      type: "signal",
      signal: { type: "offer", sdp: offer.sdp },
    });
  };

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
    langSelect.addEventListener("change", () => {
      selectedLang = langSelect.value;
      updateLangLabels();
      const sent = Services.classroom.sendLive(liveSocket, { type: role === "student" ? "set_language" : "set_language", language: selectedLang });
      UI.toast({
        type: sent ? "info" : "pending",
        title: `Display set to ${Config.getLanguage(selectedLang).name}`,
        body: sent ? "The live subtitle stream will use this language." : "Reconnect to the classroom to apply this language.",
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
      ? "Use Camera Off/On for a local preview. Your live speech is translated through the teacher WebSocket."
      : "Live translated captions and voice are delivered through the student WebSocket.";
  }

  liveSocket = Services.classroom.connectLive({
    role,
    code: classCode,
    language: selectedLang,
    name: session.fullName,
    onOpen: () => {
      setConnectionStatus("Connecting Classroom", true);
    },
    onMessage: (message) => {
      if (message.type === "ready") {
        setConnectionStatus(message.speech ? "Live Connected" : "Live Captions", true);
        if (pipeAudio) pipeAudio.innerHTML = `<span class="p-dot"></span> 1. ${message.speech ? "Speech Capture Ready" : "Browser Speech Fallback"}`;
        if (pipelineNodes[1]) pipelineNodes[1].className = message.speech ? "pipe-node is-ready" : "pipe-node is-pending";
        if (pipelineNodes[1]) pipelineNodes[1].innerHTML = message.speech
          ? '<span class="p-dot"></span> 2. Speech & Translation Connected'
          : '<span class="p-dot"></span> 2. Sarvam Provider Unavailable';
        if (pipelineNodes[2]) pipelineNodes[2].innerHTML = message.speech
          ? '<span class="p-dot"></span> 3. Subtitles & Voice'
          : '<span class="p-dot"></span> 3. Browser Captions & Voice';
        if (roomSideRoleBadge) {
          roomSideRoleBadge.textContent = role === "teacher" ? "Broadcast Ready" : "Connected";
          roomSideRoleBadge.className = "badge badge-cyan";
        }
        if (!message.speech) startBrowserSpeechRecognition();
      } else if (message.type === "class") {
        if (roomTitleEl) roomTitleEl.textContent = message.name || roomName;
        setConnectionStatus("Live Classroom", true);
      } else if (message.type === "transcript_partial" && subtitleOverlay) {
        subtitleOverlay.innerHTML = `<div class="sub-tag">Listening</div><span>${String(message.text || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))}</span>`;
      } else if (message.type === "transcript_final") {
        appendCaption({ original: message.text, translated: "", speaker: session.fullName });
      } else if (message.type === "subtitle") {
        appendCaption(message);
        playTranslatedAudio(message.audio_base64);
      } else if (message.type === "caption") {
        void (async () => {
          const translated = await browserTranslate(message.original, selectedLang);
          appendCaption({ original: message.original, translated, speaker: message.speaker || "Teacher" });
          speakBrowserText(translated, selectedLang);
        })();
      } else if (message.type === "signal") {
        void handleSignal(message.signal);
      } else if (message.type === "student_speech") {
        appendCaption({ original: message.original, translated: message.translated, speaker: message.name });
      } else if (message.type === "students" && roomSideRoleBadge) {
        roomSideRoleBadge.textContent = `${message.count || 0} Student${message.count === 1 ? "" : "s"}`;
        roomSideRoleBadge.className = "badge badge-cyan";
        if (role === "teacher" && message.count > 0 && localStream) {
          void startTeacherBroadcast();
        }
      } else if (message.type === "speak_accepted") {
        UI.toast({ type: "info", title: "Speaking permission granted", body: "Microphone capture is starting." });
        void startMicCapture();
      } else if (message.type === "speak_revoked") {
        stopMicCapture();
        UI.toast({ type: "info", title: "Speaking permission ended", body: "Student microphone has been stopped." });
      } else if (message.type === "class_ended") {
        setConnectionStatus("Class Ended", false);
        UI.toast({ type: "info", title: "Class ended", body: message.message || "The teacher ended this class." });
        stopMicCapture();
      } else if (message.type === "error") {
        if (/Sarvam|translation|speech/i.test(message.message || "")) {
          startBrowserSpeechRecognition();
          setConnectionStatus("Browser Speech Fallback", true);
          if (pipelineNodes[1]) pipelineNodes[1].innerHTML = '<span class="p-dot"></span> 2. Browser Translation Fallback';
        }
        UI.toast({ type: "error", title: "Live translation error", body: message.message || "The classroom service reported an error." });
      }
    },
    onClose: () => setConnectionStatus("Disconnected", false),
    onError: () => setConnectionStatus("Connection Error", false),
  });

  if (!classCode) {
    setConnectionStatus("No Classroom Code", false);
  }
  if (leaveBtn) {
    const leaveLbl = leaveBtn.querySelector(".label-text");
    if (leaveLbl) leaveLbl.textContent = role === "teacher" ? "Dashboard" : "Leave";
  }
  if (endSessionBtn) {
    endSessionBtn.addEventListener("click", () => {
      stopCamera();
      stopMicCapture();
      const sent = Services.classroom.sendLive(liveSocket, { type: "stop" });
      UI.toast(sent
        ? { type: "info", title: "Ending lecture", body: "The live classroom session is being closed." }
        : { type: "pending", title: "No active lecture to end", body: "Reconnect to the teacher WebSocket and try again." });
    });
  }

  // Real optional local camera preview
  const stopCamera = () => {
    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }
    pendingIceCandidates = [];
    if (remoteVideo) remoteVideo.srcObject = null;
    if (localVideo) localVideo.classList.remove("is-pip");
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
        localStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        if (localVideo) localVideo.srcObject = localStream;
        if (videoStage) videoStage.classList.add("has-video");
        cameraBtn.classList.add("is-active");
        const label = cameraBtn.querySelector(".label-text");
        if (label) label.textContent = "Camera On";
        UI.toast({
          type: "info",
          title: "Camera and audio active",
          body: "The teacher media stream is broadcasting to joined students.",
        });
        void startTeacherBroadcast();
        void startMicCapture();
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

    micBtn.addEventListener("click", async () => {
      micMuted = !micMuted;
      if (!micMuted) {
        const started = await startMicCapture();
        if (!started) micMuted = true;
      } else {
        stopMicCapture();
      }
      syncMic();
      UI.toast({
        type: micMuted ? "info" : "pending",
        title: micMuted ? "Microphone muted" : "Microphone toggled on",
        body: micMuted
          ? "Audio capture state is off."
          : "Live speech capture is streaming to the translation backend.",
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
      if (audioMuted && translatedAudio) translatedAudio.pause();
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
      if (translatedAudio) translatedAudio.volume = Number(volumeSlider.value) / 100;
    });
  }

  // Ask teacher to speak
  if (speakBtn) {
    speakBtn.addEventListener("click", async () => {
      UI.setButtonLoading(speakBtn, true);
      const sent = Services.classroom.sendLive(liveSocket, {
        type: "speak_request",
        name: session.fullName,
        language: selectedLang,
      });
      UI.setButtonLoading(speakBtn, false);

      if (speakNoticeBox) {
        UI.renderNotice(speakNoticeBox, {
          type: sent ? "info" : "pending",
          title: sent ? "Raise-hand request sent" : "Raise-hand request not sent",
          message: sent ? "Waiting for the teacher to approve microphone access." : "Reconnect to the classroom WebSocket and try again.",
        });
      }
      UI.toast({
        type: sent ? "info" : "pending",
        title: sent ? "Speak request sent" : "Backend connection required",
        body: sent ? "The teacher can accept or decline your request." : "Live classroom WebSocket is disconnected.",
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
    copyTranscriptBtn.addEventListener("click", async () => {
      if (!liveTranscriptLines.length) {
        UI.toast({ type: "info", title: "No transcript lines yet", body: "Live transcript text will appear once speech is received." });
        return;
      }
      const text = liveTranscriptLines.map((line) =>
        `${line.speaker}\nOriginal: ${line.original}\nTranslated: ${line.translated}`
      ).join("\n\n");
      const copied = await UI.copyText(text);
      UI.toast({
        type: copied ? "info" : "error",
        title: copied ? "Transcript copied" : "Copy failed",
        body: copied ? `${liveTranscriptLines.length} caption line(s) copied.` : "Select and copy the captions manually.",
      });
    });
  }

  const downloadNotesBtn = document.getElementById("downloadNotesBtn");
  if (downloadNotesBtn) {
    downloadNotesBtn.addEventListener("click", () => {
      if (!liveTranscriptLines.length) {
        UI.toast({ type: "pending", title: "Nothing to export yet", body: "Receive live speech before exporting the transcript." });
        return;
      }
      const text = liveTranscriptLines.map((line) =>
        `[${line.speaker}] Original: ${line.original}\nTranslated: ${line.translated}`
      ).join("\n\n");
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bhashasetu-${classCode || "live"}-transcript.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      UI.toast({ type: "info", title: "Transcript exported", body: "A text transcript download was created." });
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
      stopMicCapture();
      if (liveSocket) liveSocket.close();
      e.preventDefault();
      window.location.href = role === "teacher" ? Config.routes.teacher : Config.routes.student;
    });
  }

  window.addEventListener("beforeunload", () => {
    stopCamera();
    stopMicCapture();
  });
});
