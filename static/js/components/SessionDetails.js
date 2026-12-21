import { escapeHtml } from "./Brand.js";
import { languageName } from "../data/languageCatalog.js";

export function transcriptList(session, user, { manage = false } = {}) {
  if (!session.transcripts.length) {
    return `<div class="empty-note compact-empty"><span class="empty-symbol">↗</span><p>No saved transcripts yet.</p><small>Saved source text will appear here.</small></div>`;
  }
  return `<div class="saved-transcripts">${session.transcripts.map((transcript) => {
    const canEdit = manage && (user.role === "teacher" || transcript.createdBy === user.email);
    return `<article class="saved-transcript"><div class="transcript-meta"><span class="language-label">${escapeHtml(languageName(transcript.language))}</span><span>${escapeHtml(transcript.createdByName)} · ${escapeHtml(new Date(transcript.updatedAt).toLocaleString())}</span></div><p class="saved-transcript-text">${escapeHtml(transcript.text)}</p>${canEdit
      ? `<div class="transcript-actions"><button class="text-button" data-action="edit-transcript" data-session-id="${escapeHtml(session.id)}" data-transcript-id="${escapeHtml(transcript.id)}">Edit</button><button class="text-button" data-action="export-transcript" data-session-id="${escapeHtml(session.id)}" data-transcript-id="${escapeHtml(transcript.id)}">Export</button><button class="text-button destructive-text" data-action="delete-transcript" data-session-id="${escapeHtml(session.id)}" data-transcript-id="${escapeHtml(transcript.id)}">Delete</button></div>`
      : `<div class="transcript-actions"><button class="text-button" data-action="export-transcript" data-session-id="${escapeHtml(session.id)}" data-transcript-id="${escapeHtml(transcript.id)}">Export</button></div>`}</article>`;
  }).join("")}</div>`;
}

export function participantList(session) {
  if (!session.participants.length) {
    return `<div class="empty-note compact-empty"><span class="empty-symbol">↗</span><p>No students have joined yet.</p><small>Share the classroom code to invite students.</small></div>`;
  }
  return `<div class="participant-list">${session.participants.map((participant) => `<div class="participant-row"><div class="avatar avatar-small">${escapeHtml(participant.name.slice(0, 1).toUpperCase())}</div><div><strong>${escapeHtml(participant.name)}</strong><span>${escapeHtml(languageName(participant.language))} · joined ${escapeHtml(new Date(participant.joinedAt).toLocaleString())}</span></div></div>`).join("")}</div>`;
}

export function speakingRequestList(session) {
  const requests = session.speakingRequests || [];
  if (!requests.length) {
    return `<div class="empty-note compact-empty"><span class="empty-symbol">↗</span><p>No speaking requests.</p><small>Students can ask from their classroom.</small></div>`;
  }
  return `<div class="request-list">${requests.map((request) => `<article class="request-row"><div class="avatar avatar-small">${escapeHtml(request.name.slice(0, 1).toUpperCase())}</div><div class="request-copy"><strong>${escapeHtml(request.name)}</strong><span>${escapeHtml(request.status)} · ${escapeHtml(new Date(request.createdAt).toLocaleString())}</span></div>${request.status === "pending"
    ? `<div class="request-actions"><button class="button button-primary button-small" data-action="speaking-approve" data-session-id="${escapeHtml(session.id)}" data-request-id="${escapeHtml(request.id)}">Approve</button><button class="text-button" data-action="speaking-decline" data-session-id="${escapeHtml(session.id)}" data-request-id="${escapeHtml(request.id)}">Reject</button></div>`
    : `<span class="status-text ${escapeHtml(request.status)}">${escapeHtml(request.status)}</span>`}</article>`).join("")}</div>`;
}
