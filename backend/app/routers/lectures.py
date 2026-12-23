import json

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user, require_role
from ..models import (
    Classroom,
    LectureAttendance,
    LectureSession,
    Membership,
    Note,
    Quiz,
    QuizAttempt,
    QuizQuestion,
    TranscriptSegment,
    Translation,
    User,
)
from ..security import iso

router = APIRouter(tags=["lectures"])


def _duration(session: LectureSession) -> int | None:
    if not session.ended_at:
        return None
    from datetime import datetime
    start = datetime.fromisoformat(session.started_at)
    end = datetime.fromisoformat(session.ended_at)
    return max(0, int((end - start).total_seconds()))


def lecture_row(db: Session, session: LectureSession) -> dict:
    room = db.get(Classroom, session.classroom_id)
    attended = db.scalar(
        select(func.count(LectureAttendance.id)).where(LectureAttendance.session_id == session.id)
    ) or 0
    return {
        "id": session.id,
        "classroom": room.name if room else "Classroom",
        "subject": room.subject if room else "",
        "code": room.join_code if room else "",
        "language": session.source_language,
        "durationSeconds": _duration(session),
        "students": max(session.student_peak, attended),
        "status": session.status,
        "startedAt": session.started_at,
        "endedAt": session.ended_at,
    }


def _can_read_session(db: Session, user: User, session: LectureSession) -> bool:
    if user.role == "teacher":
        return session.teacher_id == user.id
    return db.scalar(
        select(LectureAttendance.id).where(
            LectureAttendance.session_id == session.id,
            LectureAttendance.student_id == user.id,
        )
    ) is not None or db.scalar(
        select(Membership.id).where(
            Membership.classroom_id == session.classroom_id,
            Membership.student_id == user.id,
            Membership.status == "active",
        )
    ) is not None


@router.get("/api/lectures")
def teacher_lectures(
    user: User = Depends(require_role("teacher")),
    db: Session = Depends(get_db),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict:
    rows = db.scalars(
        select(LectureSession)
        .where(LectureSession.teacher_id == user.id)
        .order_by(LectureSession.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return {"ok": True, "lectures": [lecture_row(db, row) for row in rows]}


@router.get("/api/student/lectures")
def student_lectures(user: User = Depends(require_role("student")), db: Session = Depends(get_db)) -> dict:
    rows = db.execute(
        select(LectureSession)
        .join(LectureAttendance, LectureAttendance.session_id == LectureSession.id)
        .where(LectureAttendance.student_id == user.id)
        .order_by(LectureSession.id.desc())
    ).scalars().all()
    return {"ok": True, "lectures": [lecture_row(db, row) for row in rows]}


@router.get("/api/student/lectures/available")
def available_lectures(user: User = Depends(require_role("student")), db: Session = Depends(get_db)) -> dict:
    memberships = db.scalars(select(Membership).where(Membership.student_id == user.id, Membership.status == "active")).all()
    items = []
    for membership in memberships:
        room = db.get(Classroom, membership.classroom_id)
        if not room or room.status != "active":
            continue
        live = db.scalar(
            select(LectureSession).where(LectureSession.classroom_id == room.id, LectureSession.status == "live")
        )
        items.append({
            "code": room.join_code,
            "name": room.name,
            "subject": room.subject,
            "preferredLanguage": membership.preferred_language,
            "live": bool(live),
            "sessionId": live.id if live else None,
        })
    return {"ok": True, "lectures": items}


@router.get("/api/student/translations")
def student_translations(
    user: User = Depends(require_role("student")),
    db: Session = Depends(get_db),
    limit: int = Query(default=100, ge=1, le=200),
) -> dict:
    rows = db.execute(
        select(Translation, TranscriptSegment, LectureSession, Classroom)
        .join(TranscriptSegment, TranscriptSegment.id == Translation.segment_id)
        .join(LectureSession, LectureSession.id == Translation.session_id)
        .join(Classroom, Classroom.id == LectureSession.classroom_id)
        .join(LectureAttendance, LectureAttendance.session_id == LectureSession.id)
        .where(LectureAttendance.student_id == user.id)
        .order_by(Translation.id.desc())
        .limit(limit)
    ).all()
    return {
        "ok": True,
        "translations": [
            {
                "id": translation.id,
                "sessionId": session.id,
                "session": room.name,
                "original": segment.original_text,
                "translated": translation.translated_text,
                "language": translation.target_language,
                "createdAt": translation.created_at,
            }
            for translation, segment, session, room in rows
        ],
    }


class NoteBody(BaseModel):
    title: str = Field(min_length=2, max_length=100)
    body: str = Field(min_length=4, max_length=5000)
    language: str


@router.get("/api/student/notes")
def list_notes(user: User = Depends(require_role("student")), db: Session = Depends(get_db)) -> dict:
    notes = db.scalars(
        select(Note).where(Note.user_id == user.id, Note.kind == "personal").order_by(Note.id.desc())
    ).all()
    return {"ok": True, "notes": [_note(note) for note in notes]}


@router.post("/api/student/notes")
def save_note(body: NoteBody, user: User = Depends(require_role("student")), db: Session = Depends(get_db)) -> dict:
    from ..config import LANGUAGE_CODES
    if body.language not in LANGUAGE_CODES:
        raise HTTPException(status_code=422, detail="Choose a supported language.")
    note = Note(
        user_id=user.id,
        title=body.title.strip(),
        body=body.body.strip(),
        language=body.language,
        kind="personal",
        created_at=iso(),
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return {"ok": True, "note": _note(note)}


def _note(note: Note) -> dict:
    return {
        "id": note.id,
        "title": note.title,
        "body": note.body,
        "language": note.language,
        "kind": note.kind,
        "sessionId": note.session_id,
        "createdAt": note.created_at,
    }


@router.get("/api/lectures/{lecture_id}/notes")
def lecture_notes(
    lecture_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    lang: str | None = None,
) -> dict:
    session = db.get(LectureSession, lecture_id)
    if not session or not _can_read_session(db, user, session):
        raise HTTPException(status_code=404, detail="Lecture not found.")
    summary = db.scalar(select(Note).where(Note.session_id == session.id, Note.kind == "summary"))
    terms_note = db.scalar(select(Note).where(Note.session_id == session.id, Note.kind == "key_terms"))
    terms = []
    if terms_note:
        try:
            terms = json.loads(terms_note.body)
        except json.JSONDecodeError:
            terms = []
    personal = []
    if user.role == "student":
        personal = [
            _note(note) for note in db.scalars(
                select(Note).where(Note.user_id == user.id, Note.kind == "personal").order_by(Note.id.desc())
            ).all()
        ]
    quiz = db.scalar(select(Quiz).where(Quiz.session_id == session.id))
    quiz_payload = None
    if quiz:
        questions = db.scalars(
            select(QuizQuestion).where(QuizQuestion.quiz_id == quiz.id).order_by(QuizQuestion.position)
        ).all()
        attempt = None
        if user.role == "student":
            attempt = db.scalar(select(QuizAttempt).where(QuizAttempt.quiz_id == quiz.id, QuizAttempt.student_id == user.id))
        quiz_payload = {
            "id": quiz.id,
            "title": quiz.title,
            "submitted": bool(attempt),
            "score": attempt.score if attempt else None,
            "total": attempt.total if attempt else len(questions),
            "questions": [
                {
                    "id": question.id,
                    "prompt": question.prompt,
                    "options": json.loads(question.options_json),
                    **({"correctIndex": question.correct_index} if user.role == "teacher" or attempt else {}),
                }
                for question in questions
            ],
        }
    segments = db.scalars(
        select(TranscriptSegment).where(TranscriptSegment.session_id == session.id).order_by(TranscriptSegment.id)
    ).all()
    translations = db.scalars(select(Translation).where(Translation.session_id == session.id).order_by(Translation.id)).all()
    if lang:
        translations = [item for item in translations if item.target_language == lang]
    return {
        "ok": True,
        "lectureId": session.id,
        "summary": _note(summary) if summary else None,
        "keyTerms": terms,
        "personalNotes": personal,
        "quiz": quiz_payload,
        "transcript": [
            {"id": segment.id, "speaker": segment.speaker_name, "text": segment.original_text, "language": segment.source_language, "createdAt": segment.created_at}
            for segment in segments
        ],
        "translations": [
            {"id": item.id, "segmentId": item.segment_id, "text": item.translated_text, "language": item.target_language}
            for item in translations
        ],
    }


class AttemptBody(BaseModel):
    answers: list[int]


@router.post("/api/quizzes/{quiz_id}/attempts")
def attempt_quiz(
    quiz_id: int,
    body: AttemptBody,
    user: User = Depends(require_role("student")),
    db: Session = Depends(get_db),
) -> dict:
    quiz = db.get(Quiz, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found.")
    session = db.get(LectureSession, quiz.session_id)
    if not session or not _can_read_session(db, user, session):
        raise HTTPException(status_code=403, detail="You cannot attempt this quiz.")
    if db.scalar(select(QuizAttempt.id).where(QuizAttempt.quiz_id == quiz.id, QuizAttempt.student_id == user.id)):
        raise HTTPException(status_code=409, detail="You already submitted this quiz.")
    questions = db.scalars(select(QuizQuestion).where(QuizQuestion.quiz_id == quiz.id).order_by(QuizQuestion.position)).all()
    if len(body.answers) != len(questions):
        raise HTTPException(status_code=422, detail="Answer every question.")
    score = 0
    for question, answer in zip(questions, body.answers):
        options = json.loads(question.options_json)
        if not isinstance(answer, int) or answer < 0 or answer >= len(options):
            raise HTTPException(status_code=422, detail="Choose a valid option.")
        if answer == question.correct_index:
            score += 1
    attempt = QuizAttempt(
        quiz_id=quiz.id,
        student_id=user.id,
        score=score,
        total=len(questions),
        answers_json=json.dumps(body.answers),
        created_at=iso(),
    )
    db.add(attempt)
    db.commit()
    return {"ok": True, "score": score, "total": len(questions)}
