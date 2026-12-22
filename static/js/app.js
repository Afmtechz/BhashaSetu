import { appLayout } from "./layouts/AppLayout.js";
import { appService } from "./services/appService.js";
import { storageKeys } from "./repositories/localStorageRepository.js";
import { validateCredentials, validateRegistration } from "./domain/validation.js";
import { landingPage } from "./pages/LandingPage.js";
import { loginPage } from "./pages/LoginPage.js";
import { signupPage } from "./pages/SignupPage.js";
import { teacherDashboard } from "./pages/TeacherDashboard.js";
import { studentDashboard } from "./pages/StudentDashboard.js";
import { translationWorkspacePage } from "./pages/TranslationWorkspacePage.js";

const app = document.querySelector("#app");
let toastTimer = null;
let speechRecognition = null;

function route() {
  return (location.hash.replace(/^#\/?/, "").split("?")[0] || "").replace(/\/$/, "");
}

function queryValue(name) {
  const query = location.hash.split("?")[1] || "";
  return new URLSearchParams(query).get(name);
}

function navigate(path) {
  const hash = `#/${path}`;
  if (location.hash === hash) render();
  else location.hash = `/${path}`;
}

function notify(message) {
  const node = document.querySelector("#notifications");
  if (!node) return;
  node.textContent = message;
  node.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("visible"), 3000);
}

function render() {
  try {
    const current = route();
    if (speechRecognition) {
      speechRecognition.stop();
      speechRecognition = null;
    }
    const user = appService.getUser();
    if (["teacher", "student", "live"].includes(current) && !user) {
      location.hash = "/login";
      return;
    }
    if (["teacher", "student"].includes(current) && user && user.role !== current) {
      location.hash = `/${user.role}`;
      return;
    }
    if (current === "login" || current === "signup") {
      app.innerHTML = current === "login" ? loginPage() : signupPage();
    } else if (current === "teacher") {
      app.innerHTML = appLayout(user, teacherDashboard(user));
    } else if (current === "student") {
      app.innerHTML = appLayout(user, studentDashboard(user));
    } else if (current === "live") {
      const requestedSession = queryValue("session");
      const session = requestedSession
        ? appService.getClassroom(requestedSession)
        : (user.role === "teacher" ? appService.getTeacherClassrooms(user.email) : appService.getStudentClassrooms(user.email))[0] || null;
      const accessibleSession = appService.canAccessClassroom(session, user) ? session : null;
      app.innerHTML = appLayout(user, translationWorkspacePage(user, accessibleSession));
    } else {
      app.innerHTML = landingPage();
      if (location.hash && !location.hash.startsWith("#/")) {
        const anchor = decodeURIComponent(location.hash.slice(1));
        window.requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView());
      }
    }
  } catch (error) {
    app.innerHTML = `<main class="page-width app-content"><section class="panel empty-workspace" role="alert"><h1>Workspace unavailable</h1><p data-render-error></p><button class="button button-outline" type="button" data-action="retry">Try again</button></section></main>`;
    app.querySelector("[data-render-error]").textContent = error.message || "Saved data could not be loaded.";
  }
}

function showFormError(form, message, selector = "[data-error]") {
  const error = form.querySelector(selector) || form.parentElement?.querySelector(selector);
  if (error) error.textContent = message;
}

function downloadText(filename, content) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFilename(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "transcript";
}

function exportTranscript(sessionId, transcriptId = null) {
  const session = appService.getClassroom(sessionId);
  if (!session) throw new Error("Classroom could not be found.");
  const transcripts = transcriptId
    ? session.transcripts.filter((item) => item.id === transcriptId)
    : session.transcripts;
  if (!transcripts.length) throw new Error("There are no saved transcripts to export.");
  const body = transcripts.map((item) => [
    `${item.language.toUpperCase()} · ${item.createdByName} · ${new Date(item.updatedAt).toLocaleString()}`,
    item.text,
  ].join("\n")).join("\n\n");
  downloadText(`${safeFilename(session.title)}-transcripts.txt`, `${session.title}\n${session.code}\n\n${body}`);
}

function startSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const form = document.querySelector('[data-form="save-transcript"]');
  const status = form?.querySelector("[data-speech-status]");
  const start = form?.querySelector('[data-action="start-recognition"]');
  const stop = form?.querySelector('[data-action="stop-recognition"]');
  if (!form || !status || !start || !stop) return;
  if (!SpeechRecognition) {
    status.textContent = "Speech recognition is not supported in this browser. You can still type and save a transcript.";
    status.classList.add("error-text");
    return;
  }
  const languageCode = form.elements.language.value;
  const locale = { en: "en-IN", hi: "hi-IN", te: "te-IN" }[languageCode] || "en-IN";
  const recognition = new SpeechRecognition();
  recognition.lang = locale;
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.onstart = () => {
    status.textContent = `Listening in ${locale}. Allow microphone access if your browser asks.`;
    status.classList.remove("error-text");
    start.disabled = true;
    stop.disabled = false;
    speechRecognition = recognition;
  };
  recognition.onresult = (event) => {
    const textarea = form.elements.text;
    const additions = Array.from(event.results)
      .slice(event.resultIndex)
      .map((result) => result[0].transcript.trim())
      .filter(Boolean);
    if (additions.length) textarea.value = `${textarea.value.trim()}${textarea.value.trim() ? " " : ""}${additions.join(" ")}`;
  };
  recognition.onerror = (event) => {
    const messages = {
      "not-allowed": "Microphone permission was denied. Allow it in your browser settings or type the transcript.",
      "service-not-allowed": "The browser speech service is unavailable. You can still type the transcript.",
      "no-speech": "No speech was detected. Try again or enter the transcript manually.",
      network: "The browser speech service reported a network error. Your transcript has not been changed.",
    };
    status.textContent = messages[event.error] || `Speech recognition stopped: ${event.error}. You can continue by typing.`;
    status.classList.add("error-text");
    speechRecognition = null;
    start.disabled = false;
    stop.disabled = true;
  };
  recognition.onend = () => {
    if (speechRecognition === recognition) speechRecognition = null;
    start.disabled = false;
    stop.disabled = true;
    if (!status.classList.contains("error-text")) status.textContent = "Listening stopped. Review the text before saving.";
  };
  try {
    recognition.start();
  } catch (error) {
    status.textContent = `Could not start speech recognition: ${error.message}`;
    status.classList.add("error-text");
  }
}

function editTranscript(action) {
  const session = appService.getClassroom(action.dataset.sessionId);
  const transcript = session?.transcripts.find((item) => item.id === action.dataset.transcriptId);
  const form = document.querySelector('[data-form="save-transcript"]');
  if (!transcript || !form) {
    notify("Transcript could not be opened for editing.");
    return;
  }
  form.elements.transcriptId.value = transcript.id;
  form.elements.text.value = transcript.text;
  form.elements.language.value = transcript.language;
  form.querySelector('button[type="submit"]').textContent = "Save transcript changes";
  form.scrollIntoView({ behavior: "smooth", block: "center" });
  form.elements.text.focus();
}

async function performAction(action) {
  const name = action.dataset.action;
  const user = ["retry", "menu", "site-menu"].includes(name) ? null : appService.getUser();
  if (name === "retry") {
    render();
  } else if (name === "logout") {
    appService.signOut();
    navigate("");
  } else if (name === "menu") {
    const nav = document.querySelector(".app-nav");
    const open = nav?.classList.toggle("nav-open") || false;
    action.setAttribute("aria-expanded", String(open));
  } else if (name === "site-menu") {
    const nav = document.querySelector("#site-navigation");
    const open = nav?.classList.toggle("site-nav-open") || false;
    action.setAttribute("aria-expanded", String(open));
  } else if (name === "start-session") {
    appService.setClassroomStatus(action.dataset.sessionId, "live", user);
    notify("Classroom started. Students can join with its code.");
  } else if (name === "end-session") {
    if (!window.confirm("End this classroom? Students will keep the saved transcripts, but cannot rejoin.")) return;
    appService.setClassroomStatus(action.dataset.sessionId, "ended", user);
    notify("Classroom ended and saved to your history.");
  } else if (name === "delete-session") {
    if (!window.confirm("Delete this classroom and its transcripts, participants, and speaking requests? This cannot be undone.")) return;
    appService.deleteClassroom(action.dataset.sessionId, user);
    notify("Classroom and its local data were deleted.");
    if (route() === "live") navigate(user.role);
  } else if (name === "copy-code") {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable here. Copy the code shown in the classroom card.");
    await navigator.clipboard.writeText(action.dataset.code);
    notify(`Join code ${action.dataset.code} copied.`);
  } else if (name === "request-speaking") {
    appService.requestSpeaking(action.dataset.sessionId, user);
    notify("Speaking request sent to the teacher.");
  } else if (name === "speaking-approve" || name === "speaking-decline") {
    appService.updateSpeakingRequest(action.dataset.sessionId, action.dataset.requestId, name === "speaking-approve" ? "approved" : "declined", user);
    notify(name === "speaking-approve" ? "Speaking request approved." : "Speaking request rejected.");
  } else if (name === "edit-transcript") {
    editTranscript(action);
  } else if (name === "delete-transcript") {
    if (!window.confirm("Delete this saved transcript? This cannot be undone.")) return;
    appService.deleteTranscript(action.dataset.sessionId, action.dataset.transcriptId, user);
    notify("Transcript deleted.");
  } else if (name === "export-transcript") {
    exportTranscript(action.dataset.sessionId, action.dataset.transcriptId);
    notify("Transcript export started.");
  } else if (name === "export-all") {
    exportTranscript(action.dataset.sessionId);
    notify("Session transcript export started.");
  } else if (name === "clear-transcript") {
    const form = action.closest("form");
    form?.reset();
    if (form) {
      form.elements.transcriptId.value = "";
      form.querySelector('button[type="submit"]').textContent = "Save transcript";
    }
  } else if (name === "start-recognition") {
    startSpeechRecognition();
  } else if (name === "stop-recognition") {
    speechRecognition?.stop();
  }
}

document.addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]");
  if (!action) return;
  performAction(action).catch((error) => notify(error.message || "That action could not be completed."));
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-form]");
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  const submit = form.querySelector('button[type="submit"]');
  const originalLabel = submit?.textContent.trim();
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Saving…";
  }
  try {
    if (form.dataset.form === "signup" || form.dataset.form === "login") {
      const email = String(data.get("email") || "").trim();
      const password = String(data.get("password") || "");
      let user;
      if (form.dataset.form === "signup") {
        const name = String(data.get("name") || "").trim();
        const role = String(data.get("role") || "");
        validateRegistration({ email, password, name, role });
        user = await appService.registerAccount({ email, password, name, role });
      } else {
        validateCredentials({ email, password });
        user = await appService.authenticateAccount({ email, password });
      }
      notify(`Signed in as ${user.role}. Your account stays in this browser.`);
      navigate(user.role);
      return;
    }
    if (form.dataset.form === "create-session") {
      const title = String(data.get("title") || "").trim();
      const subject = String(data.get("subject") || "").trim();
      const session = appService.createClassroom({ title, subject, language: String(data.get("language")), teacher: appService.getUser() });
      navigate(`live?session=${encodeURIComponent(session.id)}`);
      notify(`Classroom created. Share code ${session.code} with students.`);
    } else if (form.dataset.form === "edit-session") {
      const title = String(data.get("title") || "").trim();
      appService.updateClassroom(form.dataset.sessionId, {
        title,
        subject: String(data.get("subject") || ""),
        language: String(data.get("language")),
      }, appService.getUser());
      notify("Classroom details saved.");
    } else if (form.dataset.form === "join-class") {
      const code = String(data.get("code") || "").trim();
      const session = appService.joinClassroom(code, String(data.get("language")), appService.getUser());
      navigate(`live?session=${encodeURIComponent(session.id)}`);
      notify(`Joined ${session.title}.`);
    } else if (form.dataset.form === "save-transcript") {
      const text = String(data.get("text") || "").trim();
      const sessionId = form.dataset.sessionId;
      const wasEditing = Boolean(String(data.get("transcriptId") || ""));
      appService.saveTranscript({
        sessionId,
        transcriptId: String(data.get("transcriptId") || ""),
        text,
        language: String(data.get("language")),
        user: appService.getUser(),
      });
      notify(wasEditing ? "Transcript changes saved." : "Transcript saved to this classroom.");
    }
  } catch (error) {
    const selector = {
      signup: "[data-error]",
      login: "[data-error]",
      "create-session": "[data-create-error]",
      "join-class": "[data-join-error]",
      "save-transcript": "[data-transcript-error]",
    }[form.dataset.form] || ".inline-form-status";
    showFormError(form, error.message || "The change could not be saved.", selector);
  } finally {
    if (submit && submit.isConnected) {
      submit.disabled = false;
      submit.textContent = originalLabel || "Save";
    }
  }
});

window.addEventListener("hashchange", () => {
  if (!location.hash || location.hash === "#" || location.hash.startsWith("#/")) {
    render();
    return;
  }
  document.querySelector("#site-navigation")?.classList.remove("site-nav-open");
  document.querySelector('[data-action="site-menu"]')?.setAttribute("aria-expanded", "false");
});
window.addEventListener("storage", (event) => {
  try {
    if (event.key === storageKeys.classrooms) {
      render();
    } else if (event.key === storageKeys.preferences) {
      const user = appService.getUser();
      if (!user) return;
      document.querySelectorAll("[data-preference]").forEach((field) => {
        field.value = appService.getPreference(user.email, field.dataset.preference, field.value);
      });
    }
  } catch (error) {
    notify(error.message || "Browser data could not be synchronized.");
  }
});
window.addEventListener("bhashasetu:change", (event) => {
  if (event.detail?.key === storageKeys.classrooms) render();
});
document.addEventListener("change", (event) => {
  const field = event.target.closest("[data-preference]");
  if (!field) return;
  try {
    const user = appService.getUser();
    if (!user) return;
    appService.setPreference(user.email, field.dataset.preference, field.value);
  } catch (error) {
    notify(error.message || "Preference could not be saved.");
  }
});
render();
