import asyncio
import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from ..config import COOKIE_NAME, LANGUAGE_CODES
from ..db import SessionLocal
from ..models import Classroom, Membership, User
from ..security import decode_jwt, iso
from ..services.hub import StudentLink, hub
from ..services.pipeline import replay_recent, sarvam_receiver
from ..services.sarvam import open_sarvam_stream, send_audio
from ..websocket_protocol import validate_message

router = APIRouter()


def _user_from_socket(socket: WebSocket) -> User | None:
    payload = decode_jwt(socket.cookies.get(COOKIE_NAME, ""))
    if not payload:
        return None
    db = SessionLocal()
    try:
        user = db.get(User, int(payload["sub"]))
        if not user or user.status != "active":
            return None
        db.expunge(user)
        return user
    finally:
        db.close()


def _classroom(code: str) -> Classroom | None:
    db = SessionLocal()
    try:
        room = db.scalar(select(Classroom).where(Classroom.join_code == code, Classroom.status == "active"))
        if room:
            db.expunge(room)
        return room
    finally:
        db.close()


def _teacher(teacher_id: int) -> User | None:
    db = SessionLocal()
    try:
        user = db.get(User, teacher_id)
        if user:
            db.expunge(user)
        return user
    finally:
        db.close()


def _ensure_membership(classroom_id: int, user: User, name: str, language: str) -> None:
    db = SessionLocal()
    try:
        row = db.scalar(select(Membership).where(Membership.classroom_id == classroom_id, Membership.student_id == user.id))
        if row:
            row.display_name = name
            row.preferred_language = language
            row.status = "active"
        else:
            db.add(Membership(
                classroom_id=classroom_id,
                student_id=user.id,
                display_name=name,
                preferred_language=language,
                status="active",
                joined_at=iso(),
            ))
        db.commit()
    finally:
        db.close()


@router.websocket("/ws/student")
async def student_socket(socket: WebSocket) -> None:
    await socket.accept()
    user = _user_from_socket(socket)
    if not user or user.role != "student":
        await socket.send_json({"type": "error", "message": "Student sign-in is required."})
        await socket.close(code=1008)
        return
    room = None
    link = None
    sarvam = None
    receiver = None
    try:
        first = validate_message(await socket.receive_json())
        code = str(first.get("code", "")).strip().upper()
        language = str(first.get("language", user.preferred_language or "te")).split("-")[0]
        name = str(first.get("name") or user.full_name).strip()[:60] or user.full_name
        if first.get("type") != "join" or language not in LANGUAGE_CODES or language == "en":
            await socket.send_json({"type": "error", "message": "Choose Hindi, Telugu, or another supported student language."})
            await socket.close(code=1008)
            return
        classroom = _classroom(code)
        if not classroom:
            await socket.send_json({"type": "error", "message": "That class is not active. Check the class code and try again."})
            await socket.close(code=1008)
            return
        teacher = _teacher(classroom.teacher_id)
        if not teacher:
            await socket.close(code=1008)
            return
        _ensure_membership(classroom.id, user, name, language)
        room = await hub.ensure_room(classroom, teacher)
        link = StudentLink(socket=socket, user_id=user.id, name=name, language=language)
        await hub.add_student(room, link)
        await socket.send_json({
            "type": "ready",
            "userId": user.id,
            "sessionId": room.session_id,
            "speech": room.sarvam is not None,
            "message": room.provider_error,
        })
        await hub.send_teacher(room, {"type": "students", "count": len(room.students), "students": room.roster()})
        await hub.send_teacher(room, {"type": "student_ready", "userId": user.id, "name": name, "language": language})
        await replay_recent(room, user.id)
        while True:
            message = validate_message(await socket.receive_json())
            kind = message.get("type")
            if kind == "set_language":
                new_language = str(message.get("language", "")).split("-")[0]
                if new_language in LANGUAGE_CODES and new_language != "en":
                    link.language = new_language
                    _ensure_membership(classroom.id, user, link.name, new_language)
                    await hub.send_teacher(room, {"type": "students", "count": len(room.students), "students": room.roster()})
            elif kind == "signal":
                signal = dict(message.get("signal") or {})
                signal["studentId"] = user.id
                await hub.send_teacher(room, {"type": "signal", "signal": signal})
            elif kind == "speak_request":
                if not room.allow_speak:
                    await socket.send_json({"type": "error", "message": "The teacher is not accepting speaking requests."})
                    continue
                await hub.send_teacher(room, {"type": "speak_request", "name": link.name, "userId": user.id, "language": link.language})
            elif kind == "student_audio":
                if not link.speaking:
                    continue
                if sarvam is None:
                    try:
                        sarvam = await open_sarvam_stream(link.language)
                        receiver = asyncio.create_task(sarvam_receiver(room, sarvam, link.name, user.id, "student"))
                    except RuntimeError as error:
                        await socket.send_json({"type": "error", "message": str(error)})
                        continue
                await send_audio(sarvam, message.get("audio", ""))
    except WebSocketDisconnect:
        pass
    except (ValueError, json.JSONDecodeError) as error:
        try:
            await socket.send_json({"type": "error", "message": str(error)})
            await socket.close(code=1009)
        except Exception:
            pass
    finally:
        await hub.remove_socket(socket)
        if room:
            await hub.send_teacher(room, {"type": "students", "count": len(room.students), "students": room.roster()})
        if receiver:
            receiver.cancel()
        if sarvam:
            await sarvam.close()
