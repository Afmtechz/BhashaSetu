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
from sqlalchemy import create_engine

from backend.app.main import app
from backend.app import db as database
from backend.app.db import engine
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


def register(client: TestClient, email: str, role: str) -> dict:
    response = client.post(
        "/api/auth/register",
        json={
            "fullName": role.title(),
            "email": email,
            "password": "SafePassword123",
            "role": role,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_local_sqlite_creates_directory(tmp_path, monkeypatch):
    db_file = tmp_path / "local" / "bhashasetu.sqlite"
    monkeypatch.setattr(database, "APP_ENV", "development")
    monkeypatch.setattr(database, "DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setattr(database, "ROOT", tmp_path)

    database._sqlite_path()

    assert db_file.parent.is_dir()


def test_production_postgresql_does_not_create_sqlite_directory(tmp_path, monkeypatch):
    database_url = "postgresql+psycopg://"
    monkeypatch.setattr(database, "APP_ENV", "production")
    monkeypatch.setattr(database, "DATABASE_URL", database_url)
    monkeypatch.setattr(database, "ROOT", tmp_path)

    database._sqlite_path()
    postgres_engine = create_engine(database_url)
    try:
        assert postgres_engine.dialect.name == "postgresql"
        assert not (tmp_path / "data").exists()
    finally:
        postgres_engine.dispose()


def test_production_sqlite_fallback_does_not_create_directory(tmp_path, monkeypatch):
    db_file = tmp_path / "production" / "data" / "bhashasetu.sqlite"
    monkeypatch.setattr(database, "APP_ENV", "production")
    monkeypatch.setattr(database, "DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setattr(database, "ROOT", tmp_path)

    database._sqlite_path()

    assert not db_file.parent.exists()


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


def test_forgot_password_never_returns_reset_token(client: TestClient):
    register(client, "reset@example.test", "student")
    response = client.post("/api/auth/forgot-password", json={"email": "reset@example.test"})
    assert response.status_code == 200
    body = response.json()
    assert body["ok"] is True
    assert "resetToken" not in body


def test_invalid_password_is_rejected(client: TestClient):
    response = client.post(
        "/api/auth/register",
        json={"fullName": "Weak", "email": "weak@example.test", "password": "short", "role": "student"},
    )
    assert response.status_code == 422


def test_websocket_payloads_are_bounded():
    assert validate_message({"type": "join", "code": "ABC123", "language": "hi"})["type"] == "join"
    with pytest.raises(ValueError):
        validate_message({"type": "audio", "audio": "x" * (512 * 1024 + 1)})
