export const apiContracts = Object.freeze({
  authentication: {
    register: { method: "POST", path: "/auth/register", request: "{ name, email, password, role }", response: "{ user, accessToken, refreshToken }" },
    login: { method: "POST", path: "/auth/login", request: "{ email, password }", response: "{ user, accessToken, refreshToken }" },
    logout: { method: "POST", path: "/auth/logout", request: "{ refreshToken }", response: "{ success: true }" },
    currentUser: { method: "GET", path: "/auth/me", request: "Bearer access token", response: "{ user }" },
  },
  classrooms: {
    list: { method: "GET", path: "/classrooms", request: "Optional status, owner, or participant filters", response: "{ items: Classroom[], nextCursor }" },
    create: { method: "POST", path: "/classrooms", request: "{ title, subject, language }", response: "{ classroom }" },
    read: { method: "GET", path: "/classrooms/:classroomId", request: "Classroom identifier", response: "{ classroom }" },
    update: { method: "PATCH", path: "/classrooms/:classroomId", request: "{ title?, subject?, language? }", response: "{ classroom }" },
    start: { method: "POST", path: "/classrooms/:classroomId/start", request: "{}", response: "{ classroom }" },
    end: { method: "POST", path: "/classrooms/:classroomId/end", request: "{}", response: "{ classroom }" },
    delete: { method: "DELETE", path: "/classrooms/:classroomId", request: "{}", response: "204 No Content" },
  },
  participation: {
    join: { method: "POST", path: "/classrooms/join", request: "{ code, preferredLanguage }", response: "{ classroom, participant }" },
    list: { method: "GET", path: "/classrooms/:classroomId/participants", request: "Classroom identifier", response: "{ items: Participant[] }" },
  },
  speakingRequests: {
    create: { method: "POST", path: "/classrooms/:classroomId/speaking-requests", request: "{}", response: "{ request }" },
    list: { method: "GET", path: "/classrooms/:classroomId/speaking-requests", request: "Classroom identifier", response: "{ items: SpeakingRequest[] }" },
    update: { method: "PATCH", path: "/classrooms/:classroomId/speaking-requests/:requestId", request: '{ status: "approved" | "declined" }', response: "{ request }" },
  },
  transcripts: {
    list: { method: "GET", path: "/classrooms/:classroomId/transcripts", request: "Classroom identifier", response: "{ items: Transcript[] }" },
    create: { method: "POST", path: "/classrooms/:classroomId/transcripts", request: "{ text, language }", response: "{ transcript }" },
    update: { method: "PATCH", path: "/classrooms/:classroomId/transcripts/:transcriptId", request: "{ text, language }", response: "{ transcript }" },
    delete: { method: "DELETE", path: "/classrooms/:classroomId/transcripts/:transcriptId", request: "Transcript identifier", response: "204 No Content" },
  },
  translation: {
    translate: { method: "POST", path: "/translations", request: "{ text, sourceLanguage, targetLanguage }", response: "{ text, sourceLanguage, targetLanguage, provider }" },
  },
});
