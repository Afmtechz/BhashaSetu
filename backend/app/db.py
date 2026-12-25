from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import APP_ENV, DATABASE_URL, ROOT


class Base(DeclarativeBase):
    pass


def _sqlite_path() -> None:
    if APP_ENV == "production" or not DATABASE_URL.startswith("sqlite:///"):
        return
    raw = DATABASE_URL.removeprefix("sqlite:///")
    if raw in {":memory:", ""} or raw.startswith("file:"):
        return
    from pathlib import Path
    file_path = Path(raw)
    if not file_path.is_absolute():
        file_path = ROOT / raw
    file_path.parent.mkdir(parents=True, exist_ok=True)


_sqlite_path()

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)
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
