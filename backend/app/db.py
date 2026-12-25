from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import APP_ENV, DATABASE_URL, ROOT


class Base(DeclarativeBase):
    pass


def _sqlite_path() -> None:
    if APP_ENV not in {"development", "test"} or not DATABASE_URL.startswith("sqlite:///"):
        return
    raw = DATABASE_URL.removeprefix("sqlite:///")
    if raw in {":memory:", ""} or raw.startswith("file:"):
        return
    from pathlib import Path
    file_path = Path(raw)
    if not file_path.is_absolute():
        file_path = ROOT / raw
    file_path.parent.mkdir(parents=True, exist_ok=True)


def _create_engine() -> Engine:
    if APP_ENV == "production":
        if not DATABASE_URL:
            raise RuntimeError(
                "DATABASE_URL must be configured in production with a persistent PostgreSQL connection string."
            )
        if not DATABASE_URL.startswith("postgresql+psycopg://"):
            raise RuntimeError("Production DATABASE_URL must use PostgreSQL via the psycopg driver.")
    elif APP_ENV not in {"development", "test"}:
        raise RuntimeError("APP_ENV must be development, test, or production.")

    if APP_ENV in {"development", "test"} and DATABASE_URL.startswith("sqlite:///"):
        _sqlite_path()

    connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
    return create_engine(DATABASE_URL, connect_args=connect_args, future=True)


engine = _create_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


@event.listens_for(engine, "connect")
def _enable_sqlite_fk(dbapi_connection, _record) -> None:
    if DATABASE_URL.startswith("sqlite"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
