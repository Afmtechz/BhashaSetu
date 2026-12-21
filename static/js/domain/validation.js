import { accountRoles } from "./models.js";
import { transcriptLanguages } from "../data/languageCatalog.js";

const languageCodes = new Set(transcriptLanguages.map((language) => language.code));

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function validateCredentials({ email, password }) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email))) {
    throw new Error("Enter a valid email address.");
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw new Error("Use a password between 8 and 128 characters.");
  }
}

export function validateRegistration({ email, password, name, role }) {
  validateCredentials({ email, password });
  if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 60) {
    throw new Error("Enter a name between 2 and 60 characters.");
  }
  if (!accountRoles.includes(role)) throw new Error("Choose a teacher or student account.");
}

export function validateClassroom({ title, subject = "", language }) {
  if (typeof title !== "string" || title.trim().length < 3 || title.trim().length > 100) {
    throw new Error("Classroom name must be between 3 and 100 characters.");
  }
  if (typeof subject !== "string" || subject.trim().length > 100) {
    throw new Error("Subject or group must be 100 characters or fewer.");
  }
  validateLanguage(language);
}

export function validateJoinCode(code) {
  if (typeof code !== "string" || !/^[A-Z0-9]{6}$/.test(code.trim().toUpperCase())) {
    throw new Error("Enter the 6-character classroom code.");
  }
}

export function validateTranscript({ text, language }) {
  if (typeof text !== "string" || !text.trim()) throw new Error("Enter transcript text before saving.");
  if (text.length > 20000) throw new Error("Transcript text must be 20,000 characters or fewer.");
  validateLanguage(language);
}

export function validateLanguage(language) {
  if (!languageCodes.has(language)) throw new Error("Choose English, Hindi, or Telugu.");
}
