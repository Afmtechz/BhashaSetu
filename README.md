# BhashaSetu AI: Personal Run and Use Guide

This guide explains how to run the project on your Windows computer and use the account and classroom features that are connected today.

## What works now

- Create teacher and student accounts from the website.
- Sign in and sign out.
- A teacher can create a classroom and get a real join code.
- A student can join that classroom with the code.
- Accounts, classrooms, and memberships are saved in a local SQLite database.
- The teacher and student dashboards show whether the backend is reachable.

## What is not ready yet

- The dashboard does not yet connect to the live classroom WebSocket flow. Joining a class saves the student as a member; it does not start live audio or video.
- Live captions, translation, translated audio, and video have not been verified through the account dashboards.
- Lecture history, notes, settings, and password-reset email are not fully connected.
- This is a local development project, not a production deployment.

`SARVAM_API_KEY` showing as `true` on the health page only means the key is present in the app environment. It does not prove that the key is valid or that live translation is working.

## Run the app on Windows

### First-time setup

Open PowerShell and go to the project folder:

```powershell
cd "D:\Bhasha\NewBhashaSetu\BhashaSetu"
```

Create a Python environment once, then install the project packages:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Create `.env` only if you do not already have one, so you do not overwrite your saved key:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

In Notepad, replace `your_sarvam_subscription_key` with your own Sarvam API key, save, and close the file. Do not send the key to anyone or put it in a browser file.

### Start the server

Run this from the project folder:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

Keep the PowerShell window open while you use the site. To stop the server, press **Ctrl+C** in that window.

### Open these pages

- Main page: <http://127.0.0.1:8000/>
- Register: <http://127.0.0.1:8000/static/register.html>
- Sign in: <http://127.0.0.1:8000/static/login.html>
- Backend health: <http://127.0.0.1:8000/health>
- Backend API page: <http://127.0.0.1:8000/docs>

The health response should include `"status":"ok"`. `"sarvam_configured":"true"` means the key was loaded; `"false"` means the app did not find a key.

## Use the working account and classroom features

### Teacher

1. Open the register page and create an account with the **Teacher** role.
2. The site sends you to the teacher dashboard after registration.
3. Open **Create Classroom**.
4. Enter a classroom name, optionally enter a subject, and select at least one student language.
5. Click **Generate Class Code**.
6. Share the displayed code with your student. You can use **Copy Code**.

### Student

1. Use a separate browser profile or a private/incognito window so the teacher and student do not share the same sign-in session.
2. Open the register page and create an account with the **Student** role.
3. On the student dashboard, enter the teacher's classroom code, your display name, and preferred language.
4. Click **Join Classroom**.
5. A success message means your membership was saved. It does not mean a live lecture has started.

### Sign in again later

Open the sign-in page and use the email and password for the account you created. Use **Logout** when you want to switch between teacher and student accounts in the same browser.

## Where your data is saved

The default database is:

```text
data\bhashasetu.sqlite
```

The server creates it automatically when it starts. It keeps account, classroom, and membership data between restarts. Do not delete or share this file if you want to keep your data private.

The `.env` file contains your private API key. Never commit or share `.env`, your database, or real account passwords.

## Production configuration

Production startup fails unless `APP_ENV=production`, a 32+ character `JWT_SECRET`, PostgreSQL `DATABASE_URL`, reachable `REDIS_URL`, `COOKIE_SECURE=true`, configured `FRONTEND_ORIGINS`, a Sarvam key, and SMTP password-reset settings are present. Set `PASSWORD_RESET_URL` to the deployed login page (for example, `https://app.example.com/static/login.html`); reset emails append the token as a query parameter. Use a secret manager for these values; do not put them in source control.

The production stack is available in [docker-compose.yml](./docker-compose.yml). Copy the required values into an ignored `.env` file, then run:

```powershell
docker compose up --build
```

Use `/health` for liveness and `/ready` for database/Redis readiness. Redis is optional in local development, but production refuses to start without a reachable Redis service.

Run the isolated backend and existing frontend tests with:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
node --test tests/appService.test.mjs
```

The backend reset endpoint never returns reset tokens. Production requires SMTP delivery. The existing frontend has no authorized reset-link screen under the frontend immutability constraint, so password-reset email UX remains an integration item for a separately approved frontend change.

## If something does not work

- **The page will not open:** make sure the server is still running in PowerShell and use port `8000`.
- **`sarvam_configured` is false:** check that your key is saved in `.env`, then stop and restart the server.
- **The dashboard says Backend Unavailable:** check the PowerShell window for errors and open `/health`.
- **Sign-in fails:** check the email and password used when you registered. The app will show an error for an incorrect password.
- **A student cannot join:** check the class code and make sure the student selected a supported language.

## Personal Word guide

See [BhashaSetu_Quick_Guide.docx](./BhashaSetu_Quick_Guide.docx) for the same run and use instructions in a Word document.
