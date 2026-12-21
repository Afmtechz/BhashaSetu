import { appService } from "../services/appService.js";
import { transcriptLanguages, languageName } from "../data/languageCatalog.js";
import { escapeHtml } from "../components/Brand.js";
import { transcriptList } from "../components/SessionDetails.js";

function sessionCard(session, user) {
  const request = session.speakingRequests.find((item) => item.email === user.email);
  const joinStatus = request
    ? `Speaking request: ${escapeHtml(request.status)}`
    : session.status === "ended" ? "This class has ended." : "You can ask the teacher for permission to speak.";
  return `<article class="student-session">
    <div class="student-session-top"><span class="mono">${escapeHtml(session.code)}</span><span class="session-status ${escapeHtml(session.status)}">${escapeHtml(session.status)}</span></div>
    <h3>${escapeHtml(session.title)}</h3><p>${escapeHtml(session.subject || "Classroom session")} · ${escapeHtml(session.teacherName)}</p>
    <div class="student-session-bottom"><span>${escapeHtml(languageName(session.language))} · ${session.participants.length} joined</span><a class="inline-link" href="#/live?session=${encodeURIComponent(session.id)}">Open classroom <span aria-hidden="true">→</span></a></div>
    <div class="student-speaking">${session.status !== "ended" && (!request || request.status !== "pending")
      ? `<button class="button button-outline button-small" data-action="request-speaking" data-session-id="${escapeHtml(session.id)}">${request ? "Ask again" : "Request to speak"}</button>`
      : ""}<span>${joinStatus}</span></div>
    <details class="managed-details"><summary>Available transcripts <span class="mono detail-count">${session.transcripts.length}</span></summary>${transcriptList(session, user)}</details>
  </article>`;
}

export function studentDashboard(user) {
  const sessions = appService.getStudentClassrooms(user.email);
  const languages = transcriptLanguages.filter((language) => language.code !== "en");
  const preferredLanguage = appService.getPreference(user.email, "preferredLanguage", "hi");
  return `<section class="welcome-row"><div><p class="eyebrow">STUDENT WORKSPACE</p><h1>Welcome, ${escapeHtml(user.name)}.</h1><p class="welcome-copy">Join a classroom with your teacher’s code and keep your notes close.</p></div></section>
    <section class="panel join-class-panel"><div class="panel-heading"><div><p class="eyebrow">JOIN A CLASSROOM</p><h2>Have a class code?</h2><p>Enter the code shared by your teacher. The code is checked against classrooms saved in this browser.</p></div></div>
      <form class="join-class-form" data-form="join-class">
        <label class="field-label">Classroom code<input name="code" maxlength="6" autocomplete="off" placeholder="6-character code" required></label>
        <label class="field-label">Preferred language<select name="language" data-preference="preferredLanguage">${languages.map((language) => `<option value="${language.code}" ${language.code === preferredLanguage ? "selected" : ""}>${language.name}</option>`).join("")}</select></label>
        <button class="button button-primary" type="submit">Join classroom <span aria-hidden="true">→</span></button>
      </form><p class="form-error" data-join-error aria-live="polite"></p>
    </section>
    <section class="history-section"><div class="section-heading"><div><p class="eyebrow">YOUR CLASSROOMS</p><h2>Lessons you’ve joined</h2></div><span class="mono muted-label">${sessions.length} SAVED</span></div>
      ${sessions.length ? `<div class="student-session-list">${sessions.map((session) => sessionCard(session, user)).join("")}</div>` : `<div class="panel empty-workspace"><span class="empty-symbol">↗</span><h3>No classrooms joined yet</h3><p>Ask your teacher for a class code, then join above.</p></div>`}
    </section><aside class="local-disclaimer"><span class="disclaimer-icon">i</span><p><strong>Stored on this device.</strong> Hindi and Telugu are transcript languages only; translated text is unavailable until a translation provider is connected.</p></aside>`;
}
