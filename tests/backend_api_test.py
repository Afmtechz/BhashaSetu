import os
import subprocess
import sys
import tempfile
from pathlib import Path

os.environ["APP_ENV"] = "test"
os.environ.pop("VERCEL_ENV", None)
os.environ["DATABASE_URL"] = f"sqlite:///{Path(tempfile.gettempdir()) / 'bhashasetu-codex-test.sqlite'}"
os.environ["REDIS_URL"] = ""
os.environ["JWT_SECRET"] = "test-only-secret-that-is-long-enough"
os.environ["FRONTEND_ORIGINS"] = "http://testserver"
os.environ["SARVAM_API_KEY"] = ""
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, text

from backend.app.main import app
from backend.app import db as database
from backend.app.db import engine
from backend.app.migrate import apply_migrations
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

    sqlite_engine = database._create_engine()
    try:
        assert sqlite_engine.dialect.name == "sqlite"
        assert db_file.parent.is_dir()
    finally:
        sqlite_engine.dispose()


def test_migrations_record_timestamps_and_are_idempotent(tmp_path):
    sqlite_engine = create_engine(f"sqlite:///{tmp_path / 'migrations.sqlite'}")
    try:
        apply_migrations(sqlite_engine)
        with sqlite_engine.connect() as connection:
            initial_rows = connection.execute(
                text("SELECT version, applied_at FROM schema_migrations ORDER BY version")
            ).all()

        assert len(initial_rows) == 2
        assert all(row.applied_at for row in initial_rows)

        apply_migrations(sqlite_engine)
        with sqlite_engine.connect() as connection:
            final_count = connection.execute(
                text("SELECT COUNT(*) FROM schema_migrations")
            ).scalar_one()

        assert final_count == len(initial_rows)
    finally:
        sqlite_engine.dispose()


def test_production_postgresql_does_not_call_sqlite_path(monkeypatch):
    database_url = "postgresql+psycopg://"
    monkeypatch.setattr(database, "APP_ENV", "production")
    monkeypatch.setattr(database, "DATABASE_URL", database_url)

    def fail_if_sqlite_path_is_called():
        pytest.fail("_sqlite_path() must not be called for production PostgreSQL.")

    monkeypatch.setattr(database, "_sqlite_path", fail_if_sqlite_path_is_called)
    postgres_engine = database._create_engine()
    try:
        assert postgres_engine.dialect.name == "postgresql"
    finally:
        postgres_engine.dispose()


def test_production_missing_database_url_fails_without_sqlite_fallback(monkeypatch):
    monkeypatch.setattr(database, "APP_ENV", "production")
    monkeypatch.setattr(database, "DATABASE_URL", "")

    with pytest.raises(RuntimeError, match="DATABASE_URL must be configured"):
        database._create_engine()


def test_production_rejects_sqlite_url_without_creating_directory(tmp_path, monkeypatch):
    db_file = tmp_path / "production" / "data" / "bhashasetu.sqlite"
    monkeypatch.setattr(database, "APP_ENV", "production")
    monkeypatch.setattr(database, "DATABASE_URL", f"sqlite:///{db_file}")
    monkeypatch.setattr(database, "ROOT", tmp_path)

    with pytest.raises(RuntimeError, match="Production DATABASE_URL must use PostgreSQL"):
        database._create_engine()

    assert not db_file.parent.exists()


def test_vercel_production_selects_postgresql_even_if_app_env_is_development():
    env = os.environ.copy()
    env.update({
        "APP_ENV": "development",
        "VERCEL_ENV": "production",
        "DATABASE_URL": "postgresql://",
    })
    result = subprocess.run(
        [
            sys.executable,
            "-c",
            "from backend.app.config import APP_ENV; from backend.app.db import engine; "
            "print(APP_ENV, engine.url.drivername); engine.dispose()",
        ],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "production postgresql+psycopg"


def test_vercel_production_without_database_url_fails_clearly():
    env = os.environ.copy()
    env.update({
        "APP_ENV": "development",
        "VERCEL_ENV": "production",
        "DATABASE_URL": "",
    })
    result = subprocess.run(
        [sys.executable, "-c", "import backend.app.db"],
        cwd=Path(__file__).resolve().parents[1],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode != 0
    assert "DATABASE_URL must be configured in production" in result.stderr
    assert "Read-only file system" not in result.stderr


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


def test_password_reset_updates_password_and_rejects_token_reuse(client: TestClient, monkeypatch):
    register(client, "password-reset@example.test", "student")
    delivered_tokens = []
    monkeypatch.setattr(
        "backend.app.routers.auth.send_password_reset_email",
        lambda _recipient, token: delivered_tokens.append(token) or True,
    )

    forgot_response = client.post(
        "/api/auth/forgot-password",
        json={"email": "password-reset@example.test"},
    )
    assert forgot_response.status_code == 200
    assert forgot_response.json()["emailDelivery"] is True
    assert len(delivered_tokens) == 1

    reset_payload = {"token": delivered_tokens[0], "password": "NewSecurePass456"}
    reset_response = client.post("/api/auth/reset-password", json=reset_payload)
    assert reset_response.status_code == 200
    assert reset_response.json()["ok"] is True
    assert client.post("/api/auth/reset-password", json=reset_payload).status_code == 400

    assert client.post(
        "/api/auth/login",
        json={"email": "password-reset@example.test", "password": "SafePassword123"},
    ).status_code == 401
    assert client.post(
        "/api/auth/login",
        json={"email": "password-reset@example.test", "password": "NewSecurePass456"},
    ).status_code == 200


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
