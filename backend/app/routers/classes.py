import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import LANGUAGE_CODES
from ..db import get_db
from ..deps import get_current_user, require_role
from ..models import Classroom, LectureSession, Membership, User
from ..security import class_code, iso
from ..services.hub import hub

router = APIRouter(tags=["classrooms"])


class CreateClassBody(BaseModel):
    name: str = Field(min_length=3, max_length=80)
    subject: str = Field(default="", max_length=80)
    sourceLanguage: str = "en"
    targetLanguages: list[str] = Field(default_factory=list)


class JoinBody(BaseModel):
    studentName: str = Field(min_length=2, max_length=60)
    preferredLanguage: str


def classroom_payload(room: Classroom, live: bool = False, session_id: int | None = None) -> dict:
    try:
        targets = json.loads(room.target_languages or "[]")
    except json.JSONDecodeError:
        targets = []
    return {
        "id": room.id,
        "name": room.name,
        "subject": room.subject,
        "code": room.join_code,
        "sourceLanguage": room.source_language,
        "targetLanguages": targets,
        "status": room.status,
        "createdAt": room.created_at,
        "live": live,
        "sessionId": session_id,
    }


def _room_by_code(db: Session, code: str) -> Classroom | None:
    return db.scalar(select(Classroom).where(Classroom.join_code == code.strip().upper(), Classroom.status == "active"))


@router.post("/api/classes")
def create_class(
    body: CreateClassBody,
    user: User = Depends(require_role("teacher")),
    db: Session = Depends(get_db),
) -> dict:
    source = body.sourceLanguage if body.sourceLanguage in {"auto", *LANGUAGE_CODES} else None
    targets = []
    for code in body.targetLanguages:
        if code not in LANGUAGE_CODES or code == "en":
            raise HTTPException(status_code=422, detail="Choose supported student languages.")
        if code not in targets:
            targets.append(code)
    if source is None:
        raise HTTPException(status_code=422, detail="Choose a supported teaching language.")
    if not targets:
        raise HTTPException(status_code=422, detail="Select at least one student target language.")
    code = class_code()
    while db.scalar(select(Classroom.id).where(Classroom.join_code == code)):
        code = class_code()
    room = Classroom(
        teacher_id=user.id,
        name=body.name.strip(),
        subject=body.subject.strip(),
        join_code=code,
        source_language=source,
        target_languages=json.dumps(targets),
        status="active",
        created_at=iso(),
    )
    db.add(room)
    db.commit()
    db.refresh(room)
    return {"ok": True, "code": room.join_code, "name": room.name, "classroom": classroom_payload(room)}


@router.get("/api/classes/{code}")
def get_class(code: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    room = _room_by_code(db, code)
    if not room:
        return {"ok": True, "exists": False, "name": ""}
    if user.role == "teacher" and room.teacher_id != user.id:
        raise HTTPException(status_code=403, detail="This classroom belongs to another teacher.")
    live = hub.room_for_code(room.join_code)
    return {
        "ok": True,
        "exists": True,
        "name": room.name,
        "classroom": classroom_payload(room, bool(live and live.session_id), live.session_id if live else None),
    }


@router.post("/api/classes/{code}/join")
def join_class(
    code: str,
    body: JoinBody,
    user: User = Depends(require_role("student")),
    db: Session = Depends(get_db),
) -> dict:
    if body.preferredLanguage not in LANGUAGE_CODES or body.preferredLanguage == "en":
        raise HTTPException(status_code=422, detail="Choose a supported preferred language.")
    room = _room_by_code(db, code)
    if not room:
        raise HTTPException(status_code=404, detail="That class is not active. Check the class code and try again.")
    membership = db.scalar(select(Membership).where(Membership.classroom_id == room.id, Membership.student_id == user.id))
    if membership:
        membership.display_name = body.studentName.strip()
        membership.preferred_language = body.preferredLanguage
        membership.status = "active"
    else:
        membership = Membership(
            classroom_id=room.id,
            student_id=user.id,
            display_name=body.studentName.strip(),
            preferred_language=body.preferredLanguage,
            status="active",
            joined_at=iso(),
        )
        db.add(membership)
    user.preferred_language = body.preferredLanguage
    db.commit()
    return {"ok": True, "classroom": classroom_payload(room, bool(hub.room_for_code(room.join_code)))}


@router.get("/api/teacher/classrooms")
def my_classrooms(user: User = Depends(require_role("teacher")), db: Session = Depends(get_db)) -> dict:
    rooms = db.scalars(select(Classroom).where(Classroom.teacher_id == user.id).order_by(Classroom.id.desc())).all()
    return {"ok": True, "classrooms": [classroom_payload(room, bool(hub.room_for_code(room.join_code))) for room in rooms]}


@router.get("/api/teacher/overview")
def overview(user: User = Depends(require_role("teacher")), db: Session = Depends(get_db)) -> dict:
    lecture_count = db.scalar(select(func.count(LectureSession.id)).where(LectureSession.teacher_id == user.id)) or 0
    latency_values = db.scalars(
        select(LectureSession.avg_latency_ms).where(
            LectureSession.teacher_id == user.id,
            LectureSession.avg_latency_ms.is_not(None),
        )
    ).all()
    live_students = 0
    configured = set()
    for room in db.scalars(select(Classroom).where(Classroom.teacher_id == user.id)).all():
        try:
            configured.update(json.loads(room.target_languages or "[]"))
        except json.JSONDecodeError:
            pass
        live = hub.room_for_code(room.join_code)
        if live:
            live_students += len(live.students)
    avg = round(sum(latency_values) / len(latency_values)) if latency_values else None
    return {
        "ok": True,
        "lectureCount": lecture_count,
        "liveStudentCount": live_students,
        "languagesConfigured": len(configured),
        "avgLatencyMs": avg,
    }


@router.get("/api/teacher/live")
def live_state(user: User = Depends(require_role("teacher")), db: Session = Depends(get_db)) -> dict:
    rooms = db.scalars(select(Classroom).where(Classroom.teacher_id == user.id, Classroom.status == "active")).all()
    for room in rooms:
        live = hub.room_for_code(room.join_code)
        if live and live.teacher_user_id == user.id:
            return {"ok": True, "classroom": classroom_payload(room, True, live.session_id), "students": live.roster()}
    return {"ok": True, "classroom": None, "students": []}


@router.post("/api/classes/{code}/end")
async def end_class(code: str, user: User = Depends(require_role("teacher")), db: Session = Depends(get_db)) -> dict:
    room = _room_by_code(db, code)
    if not room or room.teacher_id != user.id:
        raise HTTPException(status_code=404, detail="No active classroom with that code.")
    await hub.end_room(room.join_code, user.id)
    return {"ok": True}
