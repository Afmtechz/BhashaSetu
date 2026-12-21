import { localStorageRepository } from "../repositories/localStorageRepository.js";
import {
  normalizeEmail,
  validateClassroom,
  validateCredentials,
  validateJoinCode,
  validateLanguage,
  validateRegistration,
  validateTranscript,
} from "../domain/validation.js";
import { classroomStatuses } from "../domain/models.js";

function requireArray(value, entity) {
  if (!Array.isArray(value)) throw new Error(`Saved ${entity} data has an invalid format. Clear this site's saved data or restore a valid backup.`);
  return value;
}

function requireObject(value, entity) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Saved ${entity} data has an invalid format. Clear this site's saved data or restore a valid backup.`);
  }
  return value;
}

export function createAppService(repository = localStorageRepository, environment = globalThis) {
  function identifier() {
    if (environment.crypto?.randomUUID) return environment.crypto.randomUUID();
    throw new Error("Secure random identifiers are unavailable in this browser. Open BhashaSetu from localhost or a secure origin.");
  }

  function bytesToHex(bytes) {
    return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  }

  function hexToBytes(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }
    return bytes;
  }

  function randomSalt() {
    if (!environment.crypto?.getRandomValues) {
      throw new Error("Secure password storage is unavailable in this browser. Open BhashaSetu from localhost or a secure origin.");
    }
    const bytes = new Uint8Array(16);
    environment.crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }

  async function passwordHash(password, salt) {
    if (!environment.crypto?.subtle || !environment.TextEncoder) {
      throw new Error("Secure local sign-in is unavailable in this browser. Open BhashaSetu from localhost or a secure origin.");
    }
    const key = await environment.crypto.subtle.importKey(
      "raw",
      new environment.TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const derived = await environment.crypto.subtle.deriveBits({
      name: "PBKDF2",
      salt: hexToBytes(salt),
      iterations: 120000,
      hash: "SHA-256",
    }, key, 256);
    return bytesToHex(new Uint8Array(derived));
  }

  function getAccounts() {
    return requireArray(repository.readAccounts(), "account");
  }

  function getStoredClassrooms() {
    return requireArray(repository.readClassrooms(), "classroom");
  }

  function updateClassrooms(updater) {
    const classrooms = getStoredClassrooms();
    const next = updater(classrooms);
    if (JSON.stringify(next) !== JSON.stringify(classrooms)) repository.writeClassrooms(next);
    return next;
  }

  function makeClassCode(classrooms) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const random = new Uint8Array(6);
      environment.crypto.getRandomValues(random);
      const code = Array.from(random, (value) => alphabet[value % alphabet.length]).join("");
      if (!classrooms.some((classroom) => classroom.code === code)) return code;
    }
    throw new Error("A unique classroom code could not be generated. Try again.");
  }

  function activateAccount(account) {
    const user = { id: account.id, email: account.email, name: account.name, role: account.role };
    const sessions = requireObject(repository.readAuthSessions(), "sign-in session");
    sessions[repository.getTabId()] = user;
    repository.writeAuthSessions(sessions);
    return user;
  }

  async function registerAccount({ email, password, name, role }) {
    validateRegistration({ email, password, name, role });
    const normalizedEmail = normalizeEmail(email);
    const accounts = getAccounts();
    if (accounts.some((account) => account.email === normalizedEmail)) {
      throw new Error("An account already uses this email. Sign in instead.");
    }
    const salt = randomSalt();
    const account = {
      id: identifier(),
      email: normalizedEmail,
      name: name.trim(),
      role,
      salt,
      passwordHash: await passwordHash(password, salt),
      createdAt: new Date().toISOString(),
    };
    repository.writeAccounts([...accounts, account]);
    return activateAccount(account);
  }

  async function authenticateAccount({ email, password }) {
    validateCredentials({ email, password });
    const normalizedEmail = normalizeEmail(email);
    const account = getAccounts().find((item) => item.email === normalizedEmail);
    if (!account || (await passwordHash(password, account.salt)) !== account.passwordHash) {
      throw new Error("Email or password is incorrect. Check your details or create a local account.");
    }
    return activateAccount(account);
  }

  function getUser() {
    const sessions = requireObject(repository.readAuthSessions(), "sign-in session");
    return sessions[repository.getTabId()] || null;
  }

  function signOut() {
    const sessions = requireObject(repository.readAuthSessions(), "sign-in session");
    delete sessions[repository.getTabId()];
    repository.writeAuthSessions(sessions);
  }

  function getClassrooms() {
    return getStoredClassrooms();
  }

  function getTeacherClassrooms(email) {
    return getStoredClassrooms()
      .filter((classroom) => classroom.teacherEmail === normalizeEmail(email))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  function getStudentClassrooms(email) {
    const normalizedEmail = normalizeEmail(email);
    return getStoredClassrooms()
      .filter((classroom) => classroom.participants.some((student) => student.email === normalizedEmail))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  function getClassroom(id) {
    return getStoredClassrooms().find((classroom) => classroom.id === id) || null;
  }

  function canAccessClassroom(classroom, user) {
    if (!classroom || !user) return false;
    if (classroom.teacherEmail === user.email) return true;
    return classroom.participants.some((student) => student.email === user.email);
  }

  function createClassroom({ title, subject = "", language, teacher }) {
    validateClassroom({ title, subject, language });
    if (!teacher || teacher.role !== "teacher") throw new Error("Only a teacher account can create a classroom.");
    const classrooms = getStoredClassrooms();
    const now = new Date().toISOString();
    const classroom = {
      id: identifier(),
      code: makeClassCode(classrooms),
      title: title.trim(),
      subject: subject.trim(),
      language,
      teacherEmail: normalizeEmail(teacher.email),
      teacherName: teacher.name,
      status: "scheduled",
      participants: [],
      speakingRequests: [],
      transcripts: [],
      createdAt: now,
      startedAt: null,
      endedAt: null,
    };
    repository.writeClassrooms([...classrooms, classroom]);
    return classroom;
  }

  function updateClassroom(id, { title, subject = "", language }, user) {
    validateClassroom({ title, subject, language });
    let updated = null;
    updateClassrooms((classrooms) => classrooms.map((classroom) => {
      if (classroom.id !== id || classroom.teacherEmail !== user.email) return classroom;
      updated = { ...classroom, title: title.trim(), subject: subject.trim(), language };
      return updated;
    }));
    if (!updated) throw new Error("This classroom is unavailable or you do not have permission to edit it.");
    return updated;
  }

  function setClassroomStatus(id, status, user) {
    if (!classroomStatuses.includes(status)) throw new Error("Choose a valid classroom status.");
    let updated = null;
    updateClassrooms((classrooms) => classrooms.map((classroom) => {
      if (classroom.id !== id || classroom.teacherEmail !== user.email) return classroom;
      const validTransition = (classroom.status === "scheduled" && status === "live")
        || (classroom.status === "live" && status === "ended");
      if (!validTransition) return classroom;
      const now = new Date().toISOString();
      updated = {
        ...classroom,
        status,
        startedAt: status === "live" ? now : classroom.startedAt,
        endedAt: status === "ended" ? now : null,
      };
      return updated;
    }));
    if (!updated) throw new Error("This classroom is unavailable or that status change is not allowed.");
    return updated;
  }

  function deleteClassroom(id, user) {
    const classrooms = getStoredClassrooms();
    const target = classrooms.find((classroom) => classroom.id === id);
    if (!target || target.teacherEmail !== user.email) {
      throw new Error("This classroom is unavailable or you do not have permission to delete it.");
    }
    repository.writeClassrooms(classrooms.filter((classroom) => classroom.id !== id));
  }

  function joinClassroom(code, language, user) {
    validateJoinCode(code);
    validateLanguage(language);
    if (!user || user.role !== "student") throw new Error("Sign in with a student account to join a classroom.");
    const normalizedCode = code.trim().toUpperCase();
    let joined = null;
    updateClassrooms((classrooms) => classrooms.map((classroom) => {
      if (classroom.code !== normalizedCode || classroom.status === "ended") return classroom;
      const existing = classroom.participants.find((student) => student.email === user.email);
      const participant = { email: user.email, name: user.name, language, joinedAt: existing?.joinedAt || new Date().toISOString() };
      joined = { ...classroom, participants: [...classroom.participants.filter((student) => student.email !== user.email), participant] };
      return joined;
    }));
    if (!joined) throw new Error("No active classroom uses that code. Check the code with your teacher.");
    return joined;
  }

  function requestSpeaking(classroomId, user) {
    let updated = null;
    updateClassrooms((classrooms) => classrooms.map((classroom) => {
      if (classroom.id !== classroomId || classroom.status === "ended" || !classroom.participants.some((student) => student.email === user.email)) return classroom;
      const pending = classroom.speakingRequests.find((request) => request.email === user.email && request.status === "pending");
      if (pending) {
        updated = classroom;
        return classroom;
      }
      const request = {
        id: identifier(),
        email: user.email,
        name: user.name,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      updated = { ...classroom, speakingRequests: [request, ...classroom.speakingRequests] };
      return updated;
    }));
    if (!updated) throw new Error("Join this classroom before asking to speak.");
    return updated;
  }

  function updateSpeakingRequest(classroomId, requestId, status, user) {
    if (!["approved", "declined"].includes(status)) throw new Error("Choose approve or reject for a speaking request.");
    let updated = false;
    updateClassrooms((classrooms) => classrooms.map((classroom) => {
      if (classroom.id !== classroomId || classroom.teacherEmail !== user.email) return classroom;
      if (!classroom.speakingRequests.some((request) => request.id === requestId && request.status === "pending")) return classroom;
      updated = true;
      return {
        ...classroom,
        speakingRequests: classroom.speakingRequests.map((request) =>
          request.id === requestId ? { ...request, status, updatedAt: new Date().toISOString() } : request,
        ),
      };
    }));
    if (!updated) throw new Error("This classroom is unavailable or you do not have permission to manage speaking requests.");
  }

  function saveTranscript({ sessionId, transcriptId, text, language, user }) {
    validateTranscript({ text, language });
    let saved = null;
    updateClassrooms((classrooms) => classrooms.map((classroom) => {
      if (!canAccessClassroom(classroom, user)) return classroom;
      if (classroom.id !== sessionId) return classroom;
      const existing = classroom.transcripts.find((item) => item.id === transcriptId);
      if (transcriptId && !existing) return classroom;
      if (existing && existing.createdBy !== user.email && classroom.teacherEmail !== user.email) return classroom;
      const now = new Date().toISOString();
      saved = {
        id: existing?.id || identifier(),
        text: text.trim(),
        language,
        createdBy: existing?.createdBy || user.email,
        createdByName: existing?.createdByName || user.name,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      return {
        ...classroom,
        transcripts: existing
          ? classroom.transcripts.map((item) => item.id === transcriptId ? saved : item)
          : [saved, ...classroom.transcripts],
      };
    }));
    if (!saved) throw new Error("This transcript cannot be saved because you do not have access to this classroom.");
    return saved;
  }

  function deleteTranscript(classroomId, transcriptId, user) {
    let deleted = false;
    updateClassrooms((classrooms) => classrooms.map((classroom) => {
      if (classroom.id !== classroomId || !canAccessClassroom(classroom, user)) return classroom;
      const transcript = classroom.transcripts.find((item) => item.id === transcriptId);
      if (!transcript || (transcript.createdBy !== user.email && classroom.teacherEmail !== user.email)) return classroom;
      deleted = true;
      return { ...classroom, transcripts: classroom.transcripts.filter((item) => item.id !== transcriptId) };
    }));
    if (!deleted) throw new Error("This transcript is unavailable or you do not have permission to delete it.");
  }

  function getPreference(email, key, fallback) {
    const preferences = requireObject(repository.readPreferences(), "preference");
    const userPreferences = preferences[normalizeEmail(email)];
    return userPreferences?.[key] ?? fallback;
  }

  function setPreference(email, key, value) {
    if (!["preferredLanguage", "transcriptLanguage"].includes(key)) throw new Error("This preference cannot be saved.");
    validateLanguage(value);
    const preferences = requireObject(repository.readPreferences(), "preference");
    const normalizedEmail = normalizeEmail(email);
    preferences[normalizedEmail] = { ...preferences[normalizedEmail], [key]: value };
    repository.writePreferences(preferences);
  }

  return Object.freeze({
    registerAccount,
    authenticateAccount,
    getUser,
    signOut,
    getClassrooms,
    getTeacherClassrooms,
    getStudentClassrooms,
    getClassroom,
    canAccessClassroom,
    createClassroom,
    updateClassroom,
    setClassroomStatus,
    deleteClassroom,
    joinClassroom,
    requestSpeaking,
    updateSpeakingRequest,
    saveTranscript,
    deleteTranscript,
    getPreference,
    setPreference,
  });
}

export const appService = createAppService();
