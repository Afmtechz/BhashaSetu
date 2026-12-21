export const accountRoles = Object.freeze(["teacher", "student"]);
export const classroomStatuses = Object.freeze(["scheduled", "live", "ended"]);
export const speakingRequestStatuses = Object.freeze(["pending", "approved", "declined"]);

/**
 * @typedef {"teacher" | "student"} AccountRole
 * @typedef {"en" | "hi" | "te"} TranscriptLanguage
 * @typedef {"scheduled" | "live" | "ended"} ClassroomStatus
 * @typedef {{id: string, email: string, name: string, role: AccountRole}} User
 * @typedef {{id: string, email: string, name: string, role: AccountRole, salt: string, passwordHash: string, createdAt: string}} LocalAccount
 * @typedef {{email: string, name: string, language: TranscriptLanguage, joinedAt: string}} Participant
 * @typedef {{id: string, email: string, name: string, status: "pending" | "approved" | "declined", createdAt: string, updatedAt?: string}} SpeakingRequest
 * @typedef {{id: string, text: string, language: TranscriptLanguage, createdBy: string, createdByName: string, createdAt: string, updatedAt: string}} Transcript
 * @typedef {{id: string, code: string, title: string, subject: string, language: TranscriptLanguage, teacherEmail: string, teacherName: string, status: ClassroomStatus, participants: Participant[], speakingRequests: SpeakingRequest[], transcripts: Transcript[], createdAt: string, startedAt: string | null, endedAt: string | null}} Classroom
 */
