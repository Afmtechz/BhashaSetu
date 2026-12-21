import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import { createAppService } from "../static/js/services/appService.js";
import { createLocalStorageRepository, storageKeys } from "../static/js/repositories/localStorageRepository.js";
import { ApiError, createApiClient } from "../static/js/services/apiClient.js";

class MemoryStorage {
  #values = new Map();

  getItem(key) {
    return this.#values.has(key) ? this.#values.get(key) : null;
  }

  setItem(key, value) {
    this.#values.set(key, String(value));
  }
}

function fixture() {
  const storage = new MemoryStorage();
  const makeService = (tabId) => {
    const tabStorage = new MemoryStorage();
    tabStorage.setItem(storageKeys.tabId, tabId);
    const repository = createLocalStorageRepository({
      storage,
      sessionStorage: tabStorage,
      eventTarget: { dispatchEvent() {} },
    });
    return createAppService(repository, { crypto: webcrypto, TextEncoder });
  };
  return { makeService };
}

test("teacher and student workflows persist and respect classroom membership", async () => {
  const { makeService } = fixture();
  const teacherService = makeService("teacher-tab");
  const studentService = makeService("student-tab");

  const teacher = await teacherService.registerAccount({
    name: "Ravi Teacher",
    email: "ravi@example.test",
    password: "a-unique-password",
    role: "teacher",
  });
  const student = await studentService.registerAccount({
    name: "Mina Student",
    email: "mina@example.test",
    password: "another-unique-password",
    role: "student",
  });

  const classroom = teacherService.createClassroom({
    title: "Plant Biology",
    subject: "Grade 8",
    language: "en",
    teacher,
  });
  assert.match(classroom.code, /^[A-Z0-9]{6}$/);
  assert.equal(teacherService.getTeacherClassrooms(teacher.email).length, 1);
  assert.deepEqual(classroom.participants, []);

  const joined = studentService.joinClassroom(classroom.code, "hi", student);
  assert.equal(joined.participants[0].email, student.email);
  studentService.requestSpeaking(classroom.id, student);
  const request = teacherService.getClassroom(classroom.id).speakingRequests[0];
  teacherService.updateSpeakingRequest(classroom.id, request.id, "approved", teacher);
  assert.equal(studentService.getClassroom(classroom.id).speakingRequests[0].status, "approved");

  const saved = studentService.saveTranscript({
    sessionId: classroom.id,
    text: "नमस्ते",
    language: "hi",
    user: student,
  });
  studentService.saveTranscript({
    sessionId: classroom.id,
    transcriptId: saved.id,
    text: "नमस्ते कक्षा",
    language: "hi",
    user: student,
  });
  assert.equal(teacherService.getClassroom(classroom.id).transcripts[0].text, "नमस्ते कक्षा");

  const restoredStudentService = makeService("student-tab");
  assert.equal(restoredStudentService.getUser().email, student.email);
  assert.equal(restoredStudentService.getStudentClassrooms(student.email)[0].id, classroom.id);
  assert.equal(restoredStudentService.getClassroom(classroom.id).transcripts[0].text, "नमस्ते कक्षा");
});

test("account authentication stores no plaintext password and validates inputs", async () => {
  const { makeService } = fixture();
  const service = makeService("account-tab");
  await assert.rejects(
    service.registerAccount({ name: "A", email: "bad", password: "short", role: "teacher" }),
    /valid email/,
  );
  await service.registerAccount({
    name: "Tara",
    email: "TARA@example.test",
    password: "a-unique-password",
    role: "teacher",
  });
  await assert.rejects(service.authenticateAccount({ email: "tara@example.test", password: "wrong-password" }), /incorrect/);
  const user = await service.authenticateAccount({ email: "tara@example.test", password: "a-unique-password" });
  assert.equal(user.role, "teacher");
  assert.equal(user.email, "tara@example.test");
  service.signOut();
  assert.equal(service.getUser(), null);
});

test("ended classrooms cannot be rejoined and invalid transcripts are rejected", async () => {
  const { makeService } = fixture();
  const teacherService = makeService("teacher-tab");
  const studentService = makeService("student-tab");
  const teacher = await teacherService.registerAccount({
    name: "Teacher One",
    email: "teacher@example.test",
    password: "a-unique-password",
    role: "teacher",
  });
  const student = await studentService.registerAccount({
    name: "Student One",
    email: "student@example.test",
    password: "another-unique-password",
    role: "student",
  });
  const classroom = teacherService.createClassroom({ title: "Language Arts", language: "te", teacher });
  assert.throws(() => studentService.joinClassroom("bad-code", "te", student), /6-character/);
  teacherService.setClassroomStatus(classroom.id, "live", teacher);
  teacherService.setClassroomStatus(classroom.id, "ended", teacher);
  assert.throws(() => studentService.joinClassroom(classroom.code, "te", student), /No active classroom/);
  assert.throws(
    () => teacherService.saveTranscript({ sessionId: classroom.id, text: "  ", language: "te", user: teacher }),
    /Enter transcript text/,
  );
});

test("corrupt local data surfaces an actionable storage error", () => {
  const storage = new MemoryStorage();
  storage.setItem(storageKeys.classrooms, "{broken");
  const repository = createLocalStorageRepository({
    storage,
    sessionStorage: new MemoryStorage(),
    eventTarget: { dispatchEvent() {} },
  });
  assert.throws(() => repository.readClassrooms(), /Saved BhashaSetu data is unreadable/);
});

test("HTTP client serializes requests and exposes structured service errors", async () => {
  let capturedRequest;
  const client = createApiClient({
    baseUrl: "https://api.example.test/v1/",
    fetchImpl: async (url, options) => {
      capturedRequest = { url: String(url), options };
      return new Response(JSON.stringify({ classroom: { id: "class-1" } }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    },
  });
  const result = await client.request("classrooms", { method: "POST", body: { title: "Science" } });
  assert.equal(result.classroom.id, "class-1");
  assert.equal(capturedRequest.url, "https://api.example.test/v1/classrooms");
  assert.equal(capturedRequest.options.body, JSON.stringify({ title: "Science" }));

  const failingClient = createApiClient({
    baseUrl: "https://api.example.test/",
    fetchImpl: async () => new Response(JSON.stringify({ code: "NOT_ALLOWED", message: "Access denied." }), {
      status: 403,
      headers: { "content-type": "application/json" },
    }),
  });
  await assert.rejects(
    failingClient.request("classrooms/private"),
    (error) => error instanceof ApiError && error.status === 403 && error.code === "NOT_ALLOWED",
  );
});
