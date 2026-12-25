from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import Engine

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"


def apply_migrations(engine: Engine) -> None:
    files = sorted(MIGRATIONS.glob("*.sql"))
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)"
        ))
        applied = {row[0] for row in connection.execute(text("SELECT version FROM schema_migrations"))}
        for file in files:
            if file.name in applied:
                continue
            script = file.read_text(encoding="utf-8")
            if engine.dialect.name == "postgresql":
                script = script.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "SERIAL PRIMARY KEY")
                script = script.replace("datetime('now')", "CURRENT_TIMESTAMP")
            for statement in [part.strip() for part in script.split(";") if part.strip()]:
                connection.execute(text(statement))
            connection.execute(
                text(
                    "INSERT INTO schema_migrations (version, applied_at) "
                    "VALUES (:version, CAST(CURRENT_TIMESTAMP AS TEXT))"
                ),
                {"version": file.name},
            )
