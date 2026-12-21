<div align="center">
  <h1>BhashaSetu</h1>
  <p><strong>A shared classroom space for original lesson text.</strong></p>
  <p>Create a classroom, bring learners together, and keep transcripts close to the lesson.</p>
</div>

---

BhashaSetu currently contains a **browser-local classroom workspace** and a
separate **FastAPI real-time speech prototype**. They live in the same
repository, but the current frontend does not connect to the backend.

> **Project status:** this is a working prototype, not a production-ready
> service. Local browser accounts are not secure authentication, classroom
> state in the backend is in memory, and real-time speech features require a
> Sarvam API key.

## At a glance

| Area | What is here |
| --- | --- |
| Frontend | Responsive HTML, CSS, and native JavaScript modules |
| Browser workflows | Local signup/sign-in, teacher and student workspaces, classroom participation, transcript editing and export |
| Languages | English, Hindi, and Telugu transcript selection |
| Real-time backend | FastAPI REST routes and teacher/student WebSockets |
| Speech services | Sarvam speech recognition, translation, and text-to-speech integration in the backend |
| Persistence | Browser `localStorage` for the frontend; process memory for backend classroom state |

Hindi and Telugu are transcript languages in the current frontend. It does not
display translated output. The backend has separate Sarvam-powered translation
code, but it is not wired into the frontend workspace.

## Contents

- [Features](#features)
- [Repository layout](#repository-layout)
- [Run the frontend](#run-the-frontend)
- [Run the FastAPI backend](#run-the-fastapi-backend)
- [Backend routes and messages](#backend-routes-and-messages)
- [Architecture and current boundaries](#architecture-and-current-boundaries)
- [Data, security, and limitations](#data-security-and-limitations)
- [Checks](#checks)

## Features

### Browser-local frontend

- Create teacher and student accounts and sign in/out in the current browser.
- Create, edit, start, end, and delete classrooms with locally generated join
  codes.
- Join a classroom, request speaking permission, and approve or reject
  requests from the teacher workspace.
- Create, edit, save, delete, and export original transcripts.
- Select English, Hindi, or Telugu for transcript text.
- Use browser speech recognition where supported and permitted; typing remains
  available otherwise.
- Synchronize classroom changes between same-origin tabs using browser storage
  events.

The frontend starts with real empty states and shows only counts derived from
saved browser data. It does not seed classroom, participant, transcript, or
translation records.

### FastAPI real-time prototype

- Create and look up an active classroom code through HTTP routes.
- Connect teacher and students over WebSockets.
- Stream speech to Sarvam for recognition, translate supported speech, and
  return translated subtitles and synthesized audio to connected students.
- Request speaking permission and allow the teacher to accept or revoke it.

## Repository layout

```text
BhashaSetu/
├── main.py                         # Uvicorn entry point
├── requirements.txt                # Python dependencies
├── backend/
│   └── app/
│       ├── main.py                 # FastAPI app and router registration
│       ├── config.py               # Sarvam settings
│       ├── hub.py                  # In-memory active-classroom state
│       ├── routers/
│       │   ├── pages.py            # Frontend, health, and classroom HTTP routes
│       │   ├── teacher.py          # Teacher WebSocket
│       │   └── student.py          # Student WebSocket
│       └── services/
│           ├── pipeline.py         # Speech and translation message flow
│           └── sarvam.py           # Sarvam HTTP/WebSocket client
├── static/
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── app.js                  # Hash routing and UI event handling
│       ├── components/
│       ├── data/
│       ├── domain/                 # Models and validation
│       ├── layouts/
│       ├── pages/
│       ├── repositories/           # Browser-local persistence adapter
│       └── services/               # App service and future API scaffolding
└── tests/
    └── appService.test.mjs         # Frontend service and persistence tests
```

## Run the frontend

The frontend uses native browser modules. It has no npm dependencies or
frontend build step.

From the repository root, start a static server:

```powershell
python -m http.server 5173
```

Open <http://127.0.0.1:5173/static/index.html>.

If the server returns `404` for `/static/index.html`, make sure its working
directory is the repository root—the directory containing the `static`
folder—or start it with an explicit document root:

```powershell
python -m http.server 5173 --directory "D:\Bhasha\BhashaSetu"
```

The FastAPI server also serves the frontend at `/` and `/static/*` when it is
run from the repository root.

## Run the FastAPI backend

Use Python 3.10 or later. From the repository root, create a virtual
environment and install the declared dependency ranges:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set `SARVAM_API_KEY` in `.env` to enable the backend's Sarvam speech and
translation connections. The key is not needed to start the server or use the
separate browser-local workflows. Keep real credentials out of source control;
`.env` is ignored by Git.

Start the server:

```powershell
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Then open <http://127.0.0.1:8000/>. Check <http://127.0.0.1:8000/health> for
the server status and whether a Sarvam key was detected. A detected key does
not guarantee the external service is reachable or that a request will
succeed.

## Backend routes and messages

### HTTP

| Method | Path | Purpose | Shape |
| --- | --- | --- | --- |
| `GET` | `/health` | Report server status and Sarvam configuration | `{ "status": "ok", "sarvam_configured": "true" }` |
| `POST` | `/api/classes` | Create the current active classroom | Request `{ "name": "..." }`; response `{ "code": "...", "name": "..." }` |
| `GET` | `/api/classes/{code}` | Check whether a code is active | `{ "exists": true, "name": "..." }` |

### WebSockets

| Path | Initial message | Supported client messages |
| --- | --- | --- |
| `/ws/teacher` | `{ "type": "teacher_join", "code": "..." }` | `audio`, `stop`, `signal`, `accept_speak`, `mute_student` |
| `/ws/student` | `{ "type": "join", "code": "...", "language": "hi" or "te", "name": "..." }` | `student_ready`, `signal`, `speak_request`, `student_audio` |

The server sends events such as `ready`, `students`, `transcript_partial`,
`transcript_final`, `subtitle`, `speak_accepted`, `speak_revoked`, `error`, and
`class_ended`. Audio and translation messages depend on the Sarvam services.

## Architecture and current boundaries

```text
Browser UI
  ├── pages and components
  └── appService
        └── localStorageRepository

FastAPI prototype (separate integration)
  ├── HTTP classroom and health routes
  ├── teacher/student WebSockets
  └── Sarvam speech, translation, and TTS services
```

Frontend pages use the application service instead of accessing browser
storage directly. The repository adapter owns local persistence, and
`createAppService` accepts a repository interface.

`static/js/services/apiClient.js` and `apiContracts.js` are integration
scaffolding only. The current app does not call the FastAPI routes or these
future contracts. In particular, the proposed auth, transcript, and
translation HTTP contracts in that catalog are **not implemented by the
current backend**.

## Data, security, and limitations

- Frontend accounts, salted PBKDF2 password hashes, per-tab sign-in state,
  classrooms, participation, speaking requests, transcripts, and preferences
  are stored in this browser profile. Same-origin tabs can see classroom
  updates; other devices and browser profiles cannot.
- Browser-side role checks and password hashing are not production
  authentication or authorization. Users can inspect or modify browser
  storage.
- Backend classroom state is held in one in-memory hub. It is not a database,
  supports one active classroom per server process, and is lost when the
  process restarts.
- The backend has no user authentication or persistent storage. Its current
  CORS configuration allows all origins; review and restrict it before any
  deployment.
- Real-time transcription/translation and speech synthesis depend on
  `SARVAM_API_KEY`, network access, and the external Sarvam service.
- Browser speech recognition is a separate optional browser feature; browser
  vendors may process its audio.
- The frontend and backend are not yet integrated. Do not treat either
  browser-local data or the in-memory backend as a production classroom
  service.

## Checks

Run the frontend application-service tests with Node.js 22.7 or later:

```powershell
node --test tests/appService.test.mjs
```

Check frontend JavaScript syntax:

```powershell
Get-ChildItem .\static\js -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
```

There is no configured frontend bundler, lint command, or backend test suite
in this repository. The frontend is served as native ES modules.
