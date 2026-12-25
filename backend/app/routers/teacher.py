import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from ..config import COOKIE_NAME
from ..db import SessionLocal
from ..models import Classroom, User
from ..security import decode_jwt
from ..services.hub import hub
from ..services.pipeline import sarvam_receiver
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


@router.websocket("/ws/teacher")
async def teacher_socket(socket: WebSocket) -> None:
    await socket.accept()
    user = _user_from_socket(socket)
    if not user or user.role != "teacher":
        await socket.send_json({"type": "error", "message": "Teacher sign-in is required."})
        await socket.close(code=1008)
        return
    room = None
    try:
        first = validate_message(await socket.receive_json())
        if first.get("type") != "teacher_join":
            await socket.close(code=1008)
            return
        code = str(first.get("code", "")).strip().upper()
        db = SessionLocal()
        try:
            classroom = db.scalar(select(Classroom).where(Classroom.join_code == code, Classroom.status == "active"))
            if classroom:
                db.expunge(classroom)
        finally:
            db.close()
        if not classroom or classroom.teacher_id != user.id:
            await socket.send_json({"type": "error", "message": "Create a classroom before starting the lecture."})
            await socket.close(code=1008)
            return
        room = await hub.ensure_room(classroom, user)
        await hub.attach_teacher(room, socket, user)
        await socket.send_json({
            "type": "class",
            "code": classroom.join_code,
            "name": classroom.name,
            "sessionId": room.session_id,
        })
        await socket.send_json({"type": "students", "count": len(room.students), "students": room.roster()})
        try:
            room.sarvam = await open_sarvam_stream("auto")
            room.provider_error = None
            room.receiver = __import__("asyncio").create_task(
                sarvam_receiver(room, room.sarvam, user.full_name, user.id, "teacher")
            )
            await socket.send_json({"type": "ready", "speech": True, "sessionId": room.session_id})
        except RuntimeError as error:
            room.provider_error = str(error)
            await socket.send_json({"type": "ready", "speech": False, "message": str(error), "sessionId": room.session_id})
        while True:
            message = validate_message(await socket.receive_json())
            kind = message.get("type")
            if kind == "audio":
                if room.sarvam is None:
                    await socket.send_json({"type": "error", "message": room.provider_error or "Speech recognition is unavailable."})
                    continue
                await send_audio(room.sarvam, message.get("audio", ""))
            elif kind == "caption":
                await hub.broadcast_students(room, {
                    "type": "caption",
                    "original": str(message.get("original", "")).strip(),
                    "source_language": str(message.get("source_language", "en-IN")),
                    "speaker": user.full_name,
                })
            elif kind == "stop":
                await hub.end_room(room.code, user.id)
                room = None
                break
            elif kind == "signal":
                signal = message.get("signal") or {}
                student_id = signal.get("studentId")
                payload = {"type": "signal", "signal": signal}
                if student_id and int(student_id) in room.students:
                    await hub.send_student(room.students[int(student_id)], payload)
                else:
                    await hub.broadcast_students(room, payload)
            elif kind in {"accept_speak", "mute_student"}:
                if not room.allow_speak and kind == "accept_speak":
                    await socket.send_json({"type": "error", "message": "Speaking requests are turned off for this account."})
                    continue
                link = await hub.set_speaking(
                    room,
                    int(message["userId"]) if message.get("userId") else None,
                    str(message.get("name", "")),
                    kind == "accept_speak",
                )
                if link:
                    await hub.send_student(link, {"type": "speak_accepted" if kind == "accept_speak" else "speak_revoked"})
                await socket.send_json({"type": "students", "count": len(room.students), "students": room.roster()})
    except WebSocketDisconnect:
        pass
    except (RuntimeError, KeyError, json.JSONDecodeError, ValueError):
        try:
            await socket.send_json({"type": "error", "message": "The classroom connection could not process that message."})
        except Exception:
            pass
    finally:
        await hub.remove_socket(socket)
        if room and room.teacher is None and room.receiver:
            room.receiver.cancel()
            if room.sarvam:
                await room.sarvam.close()
                room.sarvam = None
                room.receiver = None
