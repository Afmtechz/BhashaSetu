import { escapeHtml } from "../components/Brand.js";
import { transcriptLanguages, languageName } from "../data/languageCatalog.js";
import { appService } from "../services/appService.js";
import { participantList, speakingRequestList, transcriptList } from "../components/SessionDetails.js";

function transcriptForm(classroom, user) {
  const preferredLanguage = appService.getPreference(user.email, "transcriptLanguage", classroom.language);
  const options = transcriptLanguages.map((language) => `<option value="${language.code}" ${language.code === preferredLanguage ? "selected" : ""}>${language.name}</option>`).join("");
  return `<section class="panel transcript-editor"><div class="panel-heading"><div><p class="eyebrow">TRANSCRIPT WORKSPACE</p><h2>Add or edit original text</h2><p>Text is saved locally as written. No translation is generated.</p></div></div>
    <form data-form="save-transcript" data-session-id="${escapeHtml(classroom.id)}">
      <input type="hidden" name="transcriptId">
      <label class="field-label">Transcript language<select name="language" id="transcript-language" data-preference="transcriptLanguage">${options}</select></label>
      <label class="field-label">Transcript text<textarea name="text" rows="5" maxlength="20000" placeholder="Type a transcript, or use microphone input where supported." required></textarea></label>
      <div class="transcript-editor-actions"><button class="button button-primary" type="submit">Save transcript</button><button class="button button-outline" type="button" data-action="clear-transcript">Clear</button><button class="button button-outline" type="button" data-action="start-recognition">Start microphone input</button><button class="button button-outline" type="button" data-action="stop-recognition" disabled>Stop listening</button></div>
      <p class="speech-status" data-speech-status role="status" aria-live="polite">Microphone speech recognition depends on browser support and permission.</p><p class="form-error" data-transcript-error aria-live="polite"></p>
    </form>
  </section>`;
}

export function translationWorkspacePage(user, classroom) {
  if (!classroom) {
    return `<section class="empty-workspace panel"><span class="empty-symbol" aria-hidden="true">↗</span><h1>No classroom selected</h1><p>Create a classroom or join one first. You can then open its workspace to manage and save transcripts.</p><a class="button button-primary" href="#/${user.role}">Go to my classrooms <span aria-hidden="true">→</span></a></section>`;
  }
  const teacher = classroom.teacherEmail === user.email;
  const speakingRequest = classroom.speakingRequests.find((request) => request.email === user.email);
  const requestStatus = speakingRequest
    ? `Your speaking request is ${speakingRequest.status}.`
    : "Ask the teacher before speaking in class.";
  return `<section class="live-heading"><div><a class="back-link" href="#/${user.role}">← Back to your classrooms</a><p class="eyebrow">${teacher ? "TEACHER WORKSPACE" : "STUDENT WORKSPACE"} · ${escapeHtml(classroom.status.toUpperCase())}</p><h1>${escapeHtml(classroom.title)}</h1><p>${escapeHtml(classroom.subject || "Classroom session")} <span class="bullet">·</span> ${escapeHtml(languageName(classroom.language))}</p></div><div class="live-session-tag"><span class="live-dot"></span> CODE ${escapeHtml(classroom.code)}</div></section>
    <section class="live-layout"><div class="live-main-column">
      ${!teacher && classroom.status !== "ended" ? `<div class="panel student-speak-panel"><div><p class="eyebrow">CLASSROOM PARTICIPATION</p><strong>${escapeHtml(requestStatus)}</strong></div>${(!speakingRequest || speakingRequest.status !== "pending") ? `<button class="button button-outline button-small" data-action="request-speaking" data-session-id="${escapeHtml(classroom.id)}">${speakingRequest ? "Ask again" : "Request to speak"}</button>` : ""}</div>` : ""}
      ${transcriptForm(classroom, user)}
      <section class="panel translation-unavailable-panel" aria-labelledby="translation-availability"><div class="panel-heading"><div><p class="eyebrow">TRANSLATION</p><h2 id="translation-availability">Translated output unavailable</h2><p>English, Hindi, and Telugu are supported as transcript languages. A translation provider must be connected before translated text can be shown.</p></div></div></section>
      <section class="panel transcript-library"><div class="panel-heading"><div><p class="eyebrow">SAVED IN THIS BROWSER</p><h2>Session transcripts</h2><p>Original text only · ${classroom.transcripts.length} saved</p></div><button class="button button-outline button-small" data-action="export-all" data-session-id="${escapeHtml(classroom.id)}" ${classroom.transcripts.length ? "" : "disabled"}>Export all</button></div>${transcriptList(classroom, user, { manage: true })}</section>
      <p class="live-footnote"><span class="disclaimer-icon">i</span> Text is stored in this browser only. This workspace does not synchronize between devices.</p>
    </div><aside class="live-sidebar">
      <article class="panel session-side"><p class="eyebrow">CLASSROOM DETAILS</p><h2>${escapeHtml(classroom.title)}</h2><p class="side-detail">${escapeHtml(classroom.subject || "Classroom session")} · ${escapeHtml(classroom.status)}</p><div class="session-details"><div><span class="detail-label">JOIN CODE</span><strong class="mono">${escapeHtml(classroom.code)}</strong></div><div><span class="detail-label">TEACHER</span><strong>${escapeHtml(classroom.teacherName)}</strong></div><div><span class="detail-label">STUDENTS</span><strong>${classroom.participants.length} joined</strong></div></div>${teacher ? `<div class="live-session-controls">${classroom.status === "scheduled" ? `<button class="button button-primary button-small" data-action="start-session" data-session-id="${escapeHtml(classroom.id)}">Start class</button>` : ""}${classroom.status === "live" ? `<button class="button button-outline button-small" data-action="end-session" data-session-id="${escapeHtml(classroom.id)}">End class</button>` : ""}</div>` : ""}</article>
      <article class="panel session-side"><div class="panel-heading compact"><div><p class="eyebrow">PARTICIPANTS</p><h2>Students in class</h2></div><span class="mono request-count">${classroom.participants.length}</span></div>${participantList(classroom)}</article>
      ${teacher ? `<article class="panel live-requests"><div class="panel-heading compact"><div><p class="eyebrow">SPEAKING PERMISSION</p><h2>Student requests</h2></div><span class="mono request-count">${classroom.speakingRequests.filter((request) => request.status === "pending").length}</span></div>${speakingRequestList(classroom)}</article>` : ""}
    </aside></section>`;
}
