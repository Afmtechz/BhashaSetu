import { appService } from "../services/appService.js";
import { languageName, transcriptLanguages } from "../data/languageCatalog.js";
import { escapeHtml } from "../components/Brand.js";
import { participantList, speakingRequestList, transcriptList } from "../components/SessionDetails.js";

function languageOptions(selected) {
  return transcriptLanguages.map((language) => `<option value="${language.code}" ${language.code === selected ? "selected" : ""}>${language.name}</option>`).join("");
}

function sessionCard(session, user) {
  const isLive = session.status === "live";
  const isEnded = session.status === "ended";
  return `<article class="panel managed-session">
    <div class="managed-session-heading"><div><p class="eyebrow">${escapeHtml(session.code)} · ${escapeHtml(session.status.toUpperCase())}</p><h2>${escapeHtml(session.title)}</h2><p>${escapeHtml(session.subject || "Classroom session")} · ${escapeHtml(languageName(session.language))}</p></div><span class="session-mark">${session.participants.length}</span></div>
    <div class="managed-session-actions"><a class="button button-outline button-small" target="_blank" rel="opener" href="#/live?session=${encodeURIComponent(session.id)}">Open workspace</a><button class="button button-outline button-small" data-action="copy-code" data-code="${escapeHtml(session.code)}">Copy join code</button>
      ${!isLive && !isEnded ? `<button class="button button-primary button-small" data-action="start-session" data-session-id="${escapeHtml(session.id)}">Start class</button>` : ""}
      ${isLive ? `<button class="button button-outline button-small" data-action="end-session" data-session-id="${escapeHtml(session.id)}">End class</button>` : ""}
      <button class="text-button destructive-text" data-action="delete-session" data-session-id="${escapeHtml(session.id)}">Delete</button>
    </div>
    <details class="managed-details"><summary>Edit classroom details</summary><form class="inline-edit-form" data-form="edit-session" data-session-id="${escapeHtml(session.id)}">
      <label class="field-label">Classroom name<input name="title" value="${escapeHtml(session.title)}" maxlength="100" required></label>
      <label class="field-label">Subject / group<input name="subject" value="${escapeHtml(session.subject)}" maxlength="100"></label>
      <label class="field-label">Transcript language<select name="language">${languageOptions(session.language)}</select></label>
      <button class="button button-outline button-small" type="submit">Save changes</button><span class="inline-form-status" aria-live="polite"></span>
    </form></details>
    <div class="managed-sections">
      <details class="managed-details"><summary>Joined students <span class="mono detail-count">${session.participants.length}</span></summary>${participantList(session)}</details>
      <details class="managed-details"><summary>Speaking requests <span class="mono detail-count">${session.speakingRequests.filter((request) => request.status === "pending").length} pending</span></summary>${speakingRequestList(session)}</details>
      <details class="managed-details"><summary>Saved transcripts <span class="mono detail-count">${session.transcripts.length}</span></summary>${transcriptList(session, user)}<a class="inline-link managed-link" target="_blank" rel="opener" href="#/live?session=${encodeURIComponent(session.id)}">Manage transcripts <span aria-hidden="true">→</span></a></details>
    </div>
    ${isEnded ? `<p class="small-print">Ended ${escapeHtml(new Date(session.endedAt).toLocaleString())}. This classroom remains in your history.</p>` : ""}
  </article>`;
}

export function teacherDashboard(user) {
  const sessions = appService.getTeacherClassrooms(user.email);
  return `<section class="welcome-row"><div><p class="eyebrow">TEACHER WORKSPACE</p><h1>Welcome, ${escapeHtml(user.name)}.</h1><p class="welcome-copy">Create a classroom, share its code, and manage the lesson from here.</p></div></section>
    <section class="panel create-session-panel"><div class="panel-heading"><div><p class="eyebrow">NEW CLASSROOM</p><h2>Set up a lesson</h2><p>Class codes are generated locally and shared only by you.</p></div></div>
      <form class="create-session-form" data-form="create-session">
        <label class="field-label">Classroom name<input name="title" maxlength="100" required></label>
        <label class="field-label">Subject / group<input name="subject" maxlength="100"></label>
        <label class="field-label">Transcript language<select name="language">${languageOptions("en")}</select></label>
        <button class="button button-primary" type="submit">Create classroom <span aria-hidden="true">→</span></button>
      </form><p class="form-error" data-create-error aria-live="polite"></p>
    </section>
    <section class="history-section"><div class="section-heading"><div><p class="eyebrow">CLASSROOMS & HISTORY</p><h2>Your classrooms</h2></div><span class="mono muted-label">${sessions.length} SAVED</span></div>
      ${sessions.length ? `<div class="managed-session-list">${sessions.map((session) => sessionCard(session, user)).join("")}</div>` : `<div class="panel empty-workspace"><span class="empty-symbol">↗</span><h3>No classrooms yet</h3><p>Create your first class above. It will stay available in this browser.</p></div>`}
    </section><aside class="local-disclaimer"><span class="disclaimer-icon">i</span><p><strong>Stored on this device.</strong> Classroom data is available only in this browser profile and does not sync to other devices.</p></aside>`;
}
