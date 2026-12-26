import os
import sys
import tempfile
from pathlib import Path

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = f"sqlite:///{Path(tempfile.gettempdir()) / 'bhashasetu-codex-test.sqlite'}"
os.environ["REDIS_URL"] = ""
os.environ["JWT_SECRET"] = "test-only-secret-that-is-long-enough"
os.environ["FRONTEND_ORIGINS"] = "http://testserver"
os.environ["SARVAM_API_KEY"] = ""
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
import pytest

from backend.app.main import app
from backend.app.db import engine
from backend.app.routers import auth as auth_router
from backend.app.websocket_protocol import validate_message


@pytest.fixture(scope="module")
def client():
    db_file = Path(os.environ["DATABASE_URL"].removeprefix("sqlite:///"))
    if db_file.exists():
        db_file.unlink()
    with TestClient(app) as test_client:
        yield test_client
    engine.dispose()
    if db_file.exists():
        db_file.unlink()


@pytest.fixture(autouse=True)
def fake_firebase(monkeypatch):
    def verify(token: str) -> dict:
        _, email, verified = token.split("|")
        return {"sub": f"uid-{email}", "email": email, "email_verified": verified == "yes"}

    monkeypatch.setattr(auth_router, "verify_firebase_token", verify)


def sign_in(client: TestClient, email: str, role: str | None, verified: str = "yes"):
    return client.post("/api/auth/firebase", json={"idToken": f"test-token-padding|{email}|{verified}", "role": role})


def register(client: TestClient, email: str, role: str) -> dict:
    response = sign_in(client, email, role)
    assert response.status_code == 200, response.text
    return response.json()


def test_auth_and_role_isolation(client: TestClient):
    teacher = TestClient(app)
    student = TestClient(app)
    with teacher, student:
        register(teacher, "teacher@example.test", "teacher")
        register(student, "student@example.test", "student")

        response = teacher.post(
            "/api/classes",
            json={"name": "Physics", "subject": "Science", "sourceLanguage": "en", "targetLanguages": ["hi"]},
        )
        assert response.status_code == 200
        code = response.json()["code"]

        assert student.get("/api/teacher/classrooms").status_code == 403
        joined = student.post(
            f"/api/classes/{code}/join",
            json={"studentName": "Learner", "preferredLanguage": "hi"},
        )
        assert joined.status_code == 200

        other_teacher = TestClient(app)
        with other_teacher:
            register(other_teacher, "other-teacher@example.test", "teacher")
            assert other_teacher.get(f"/api/classes/{code}").status_code == 403


def test_unverified_email_gets_no_session_but_keeps_role(client: TestClient):
    with TestClient(app) as fresh:
        assert sign_in(fresh, "new@example.test", "teacher", "no").status_code == 403
        assert fresh.get("/api/auth/me").status_code == 401
        assert sign_in(fresh, "new@example.test", None).json()["user"]["role"] == "teacher"


def test_unknown_user_must_choose_role(client: TestClient):
    response = sign_in(client, "norole@example.test", None)
    assert response.status_code == 409
    assert response.json()["code"] == "ROLE_REQUIRED"


def test_old_password_routes_are_gone(client: TestClient):
    for path in ("register", "login", "forgot-password", "reset-password"):
        assert client.post(f"/api/auth/{path}", json={}).status_code == 404


def test_websocket_payloads_are_bounded():
    assert validate_message({"type": "join", "code": "ABC123", "language": "hi"})["type"] == "join"
    with pytest.raises(ValueError):
        validate_message({"type": "audio", "audio": "x" * (512 * 1024 + 1)})
