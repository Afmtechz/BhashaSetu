# BhashaSetu

BhashaSetu is a browser-local classroom workspace. Teachers can create and
manage classrooms; students can join with a code, request permission to speak,
and access saved transcripts in English, Hindi, or Telugu.

This frontend is not production-ready authentication or a multi-device
classroom service. Accounts and classroom data remain in one browser profile.
There is no backend, shared server persistence, real-time service, or
translation provider connected.

## Run locally

No package installation, API key, environment file, build step, or backend
process is required. From the repository root, run:

```powershell
python -m http.server 5173
```

Open <http://localhost:5173/static/index.html>. If starting the server from
outside the repository root, point it at the project explicitly:

```powershell
python -m http.server 5173 --directory "D:\Bhasha\BhashaSetu"
```

The existing Python backend is not required for these frontend workflows and
has not been modified.

## Current workflows

- Create a local teacher or student account, sign in, and sign out. Each tab
  retains its own signed-in identity across refreshes.
- Teachers create, edit, start, end, and delete classrooms; classroom codes
  are generated uniquely within the current browser data.
- Students join using a classroom code and submit speaking requests. Teachers
  can approve or reject requests.
- Classroom participants, session history, and saved transcripts are based
  only on data actually stored in this browser. New accounts start with useful
  empty states rather than seeded records.
- Create, edit, save, delete, and export original transcript text. Hindi and
  Telugu are transcript languages; translated output is unavailable until a
  translation provider is connected.
- Optional browser speech recognition uses `SpeechRecognition` or
  `webkitSpeechRecognition` where available. It requires browser support and
  microphone permission; a browser vendor may process speech. Typing remains
  available when speech recognition is unsupported or denied.

## Architecture

```text
static/
├── index.html
├── css/style.css
└── js/
    ├── app.js                         # hash routing, UI events, view updates
    ├── components/                    # shared UI renderers
    ├── data/languageCatalog.js        # supported transcript languages
    ├── domain/                        # application models and validation
    ├── layouts/
    ├── pages/
    ├── repositories/
    │   └── localStorageRepository.js  # browser persistence adapter
    └── services/
        ├── appService.js              # account/classroom use cases
        ├── apiClient.js               # future HTTP client; not configured or called
        └── apiContracts.js            # proposed endpoint contract catalog
tests/
└── appService.test.mjs
```

Pages call the application service; persistence is isolated in a repository
adapter. `createAppService` accepts a repository interface, so a future HTTP
service can replace local persistence without changing page renderers. The
central HTTP client and endpoint catalog describe an integration boundary
only; the application does not call any endpoint that does not exist.

## Local persistence and security limitations

Accounts, salted PBKDF2 password hashes, per-tab sign-in state, classrooms,
participants, speaking requests, transcripts, and language preferences are
stored in `localStorage` (with the per-tab identifier in `sessionStorage`).
Same-origin tabs receive classroom updates using the browser `storage` event.
This does not synchronize data between devices or browser profiles. Use the
browser's site-data controls to remove local records.

Password hashing and browser-side role checks are convenience features only.
Users can inspect or change browser storage; it must not be treated as secure
authentication, authorization, or durable storage. Do not use a password
shared with another service. Production requires server-side authentication,
authorization, storage, and real-time communication.

## Proposed backend API contract

These are proposed shapes for a future integration, not implemented endpoints.
An authenticated API should derive access rights from the server-side user
identity rather than trust client-provided roles or IDs. JSON error responses
should use `{ "code": "ERROR_CODE", "message": "Readable explanation" }`.

| Area | Method and path | Request | Response |
| --- | --- | --- | --- |
| Register | `POST /auth/register` | `{ name, email, password, role }` | `{ user, accessToken, refreshToken }` |
| Login | `POST /auth/login` | `{ email, password }` | `{ user, accessToken, refreshToken }` |
| Logout | `POST /auth/logout` | `{ refreshToken }` | `{ success: true }` |
| Current user | `GET /auth/me` | Bearer access token | `{ user }` |
| List classrooms | `GET /classrooms` | Optional status/owner/participant filters | `{ items: Classroom[], nextCursor }` |
| Create classroom | `POST /classrooms` | `{ title, subject, language }` | `{ classroom }` |
| Read classroom | `GET /classrooms/:classroomId` | Classroom ID | `{ classroom }` |
| Edit classroom | `PATCH /classrooms/:classroomId` | `{ title?, subject?, language? }` | `{ classroom }` |
| Start/end classroom | `POST /classrooms/:classroomId/start` or `/end` | `{}` | `{ classroom }` |
| Delete classroom | `DELETE /classrooms/:classroomId` | Classroom ID | `204 No Content` |
| Join classroom | `POST /classrooms/join` | `{ code, preferredLanguage }` | `{ classroom, participant }` |
| List participants | `GET /classrooms/:classroomId/participants` | Classroom ID | `{ items: Participant[] }` |
| Speaking request | `POST /classrooms/:classroomId/speaking-requests` | `{}` | `{ request }` |
| List speaking requests | `GET /classrooms/:classroomId/speaking-requests` | Classroom ID | `{ items: SpeakingRequest[] }` |
| Approve/reject request | `PATCH /classrooms/:classroomId/speaking-requests/:requestId` | `{ status: "approved" \| "declined" }` | `{ request }` |
| List transcripts | `GET /classrooms/:classroomId/transcripts` | Classroom ID | `{ items: Transcript[] }` |
| Create transcript | `POST /classrooms/:classroomId/transcripts` | `{ text, language }` | `{ transcript }` |
| Edit transcript | `PATCH /classrooms/:classroomId/transcripts/:transcriptId` | `{ text, language }` | `{ transcript }` |
| Delete transcript | `DELETE /classrooms/:classroomId/transcripts/:transcriptId` | Transcript ID | `204 No Content` |
| Translate text | `POST /translations` | `{ text, sourceLanguage, targetLanguage }` | `{ text, sourceLanguage, targetLanguage, provider }` |

`static/js/domain/models.js` documents the current user, classroom, participant,
speaking-request, and transcript model fields. The endpoint catalog in
`static/js/services/apiContracts.js` is the machine-readable counterpart to
this table.

## Checks

Run the focused service and persistence tests with Node.js:

```powershell
node --experimental-default-type=module --test tests/appService.test.mjs
```

The repository does not currently define a frontend build or lint command:
the app uses native browser ES modules, HTML, and CSS and has no npm
manifest. JavaScript syntax can be checked with:

```powershell
Get-ChildItem .\static\js -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
```

## Future integration steps

1. Implement the documented server API with server-side validation,
   authentication, authorization, and persistent storage.
2. Add an HTTP-backed repository adapter that implements the application
   service's repository operations and configure its base URL outside source
   control.
3. Add a real-time transport for classroom changes and speaking requests.
4. Connect an approved translation provider and expose honest loading,
   provider-error, and unavailable states.
5. Add integration tests against the implemented server before describing
   authentication, synchronization, or translation as production features.
