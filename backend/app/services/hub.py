import asyncio
import logging
import secrets
from dataclasses import dataclass, field

from fastapi import WebSocket
from sqlalchemy import func, select

from ..db import SessionLocal
from ..models import Classroom, LectureAttendance, LectureSession, Membership, TranscriptSegment, User
from ..security import iso
from .learning import build_learning_materials
from ..cache import redis_store

log = logging.getLogger("bhashasetu.hub")
PUBSUB_CHANNEL = "bhashasetu:classroom-events"


@dataclass
class StudentLink:
    socket: WebSocket
    user_id: int
    name: str
    language: str
    speaking: bool = False


@dataclass
class LiveRoom:
    code: str
    classroom_id: int
    teacher_user_id: int
    source_language: str
    allow_speak: bool = True
    session_id: int | None = None
    teacher: WebSocket | None = None
    students: dict[int, StudentLink] = field(default_factory=dict)
    sarvam: object | None = None
    receiver: asyncio.Task | None = None
    provider_error: str | None = None

    def roster(self) -> list[dict]:
        return [
            {"userId": link.user_id, "name": link.name, "language": link.language, "speaking": link.speaking}
            for link in self.students.values()
        ]


class ClassroomHub:
    def __init__(self) -> None:
        self.rooms: dict[str, LiveRoom] = {}
        self.lock = asyncio.Lock()
        self.instance_id = secrets.token_hex(8)
        self.pubsub_task: asyncio.Task | None = None

    async def start(self) -> None:
        if redis_store.client is not None:
            self.pubsub_task = asyncio.create_task(self._consume_remote_events())

    async def stop(self) -> None:
        if self.pubsub_task:
            self.pubsub_task.cancel()
            await asyncio.gather(self.pubsub_task, return_exceptions=True)
            self.pubsub_task = None

    async def _publish(self, room: LiveRoom, destination: str, message: dict, **target: object) -> None:
        await redis_store.publish_json(PUBSUB_CHANNEL, {
            "origin": self.instance_id,
            "code": room.code,
            "destination": destination,
            "message": message,
            **target,
        })

    async def _consume_remote_events(self) -> None:
        async for event in redis_store.messages(PUBSUB_CHANNEL):
            if event.get("origin") == self.instance_id:
                continue
            room = self.room_for_code(str(event.get("code", "")))
            if not room:
                continue
            message = event.get("message")
            if not isinstance(message, dict):
                continue
            destination = event.get("destination")
            if destination == "teacher" and room.teacher:
                try:
                    await room.teacher.send_json(message)
                except Exception:
                    room.teacher = None
            elif destination == "student":
                user_id = event.get("user_id")
                link = room.students.get(int(user_id)) if user_id is not None else None
                if link:
                    await self.send_student(link, message, publish=False)
            elif destination == "students":
                language = event.get("language")
                for link in list(room.students.values()):
                    if language is None or link.language == language:
                        await self.send_student(link, message, publish=False)

    def room_for_code(self, code: str) -> LiveRoom | None:
        return self.rooms.get(code.upper())

    async def _cache_room(self, room: LiveRoom) -> None:
        await redis_store.set_json(
            f"bhashasetu:live-room:{room.code}",
            {
                "code": room.code,
                "classroomId": room.classroom_id,
                "teacherUserId": room.teacher_user_id,
                "sessionId": room.session_id,
                "studentCount": len(room.students),
            },
            ttl_seconds=86400,
        )

    async def ensure_room(self, classroom: Classroom, teacher: User) -> LiveRoom:
        async with self.lock:
            room = self.rooms.get(classroom.join_code)
            if room is None:
                room = LiveRoom(
                    code=classroom.join_code,
                    classroom_id=classroom.id,
                    teacher_user_id=teacher.id,
                    source_language=classroom.source_language,
                    allow_speak=bool(teacher.allow_speak_requests),
                )
                self.rooms[classroom.join_code] = room
        await self._cache_room(room)
        return room

    async def attach_teacher(self, room: LiveRoom, socket: WebSocket, user: User) -> None:
        async with self.lock:
            room.teacher = socket
            room.teacher_user_id = user.id
            room.allow_speak = bool(user.allow_speak_requests)
            room.source_language = room.source_language or user.preferred_language
            if room.session_id is None:
                room.session_id = await asyncio.to_thread(self._open_session, room, user.id)
        await self._cache_room(room)

    def _open_session(self, room: LiveRoom, teacher_id: int) -> int:
        db = SessionLocal()
        try:
            existing = db.scalar(
                select(LectureSession).where(
                    LectureSession.classroom_id == room.classroom_id,
                    LectureSession.status == "live",
                )
            )
            if existing:
                return existing.id
            session = LectureSession(
                classroom_id=room.classroom_id,
                teacher_id=teacher_id,
                source_language=room.source_language if room.source_language != "auto" else "en",
                status="live",
                started_at=iso(),
                student_peak=len(room.students),
            )
            db.add(session)
            db.commit()
            db.refresh(session)
            return session.id
        finally:
            db.close()

    async def add_student(self, room: LiveRoom, link: StudentLink) -> None:
        async with self.lock:
            previous = room.students.get(link.user_id)
            room.students[link.user_id] = link
            if room.session_id:
                await asyncio.to_thread(self._mark_attendance, room.session_id, link.user_id, len(room.students))
        if previous and previous.socket is not link.socket:
            try:
                await previous.socket.close(code=4000)
            except Exception:
                pass
        await self._cache_room(room)

    def _mark_attendance(self, session_id: int, student_id: int, connected: int) -> None:
        db = SessionLocal()
        try:
            row = db.scalar(
                select(LectureAttendance).where(
                    LectureAttendance.session_id == session_id,
                    LectureAttendance.student_id == student_id,
                )
            )
            if row is None:
                db.add(LectureAttendance(session_id=session_id, student_id=student_id, joined_at=iso()))
            elif row.left_at:
                row.left_at = None
            session = db.get(LectureSession, session_id)
            if session and connected > session.student_peak:
                session.student_peak = connected
            db.commit()
        finally:
            db.close()

    async def remove_socket(self, socket: WebSocket) -> None:
        async with self.lock:
            for code, room in list(self.rooms.items()):
                if room.teacher is socket:
                    room.teacher = None
                for user_id, link in list(room.students.items()):
                    if link.socket is socket:
                        room.students.pop(user_id, None)
                        if room.session_id:
                            await asyncio.to_thread(self._leave, room.session_id, user_id)
                if room.teacher is None and not room.students and room.session_id is None:
                    self.rooms.pop(code, None)

    def _leave(self, session_id: int, student_id: int) -> None:
        db = SessionLocal()
        try:
            row = db.scalar(
                select(LectureAttendance).where(
                    LectureAttendance.session_id == session_id,
                    LectureAttendance.student_id == student_id,
                )
            )
            if row and not row.left_at:
                row.left_at = iso()
                db.commit()
        finally:
            db.close()

    async def set_speaking(self, room: LiveRoom, user_id: int | None, name: str, allowed: bool) -> StudentLink | None:
        async with self.lock:
            link = room.students.get(user_id) if user_id else None
            if link is None:
                for candidate in room.students.values():
                    if candidate.name == name:
                        link = candidate
                        break
            if link:
                link.speaking = allowed
            return link

    async def send_teacher(self, room: LiveRoom, message: dict, publish: bool = True) -> None:
        socket = room.teacher
        if socket:
            try:
                await socket.send_json(message)
            except Exception:
                room.teacher = None
        if publish:
            await self._publish(room, "teacher", message)

    async def send_student(self, link: StudentLink, message: dict, publish: bool = True) -> None:
        try:
            await link.socket.send_json(message)
        except Exception:
            await self.remove_socket(link.socket)
        if publish:
            room = next((item for item in self.rooms.values() if item.students.get(link.user_id) is link), None)
            if room:
                await self._publish(room, "student", message, user_id=link.user_id)

    async def broadcast_students(self, room: LiveRoom, message: dict, language: str | None = None) -> None:
        links = [
            link for link in list(room.students.values())
            if language is None or link.language == language
        ]
        for link in links:
            await self.send_student(link, message)

    async def end_room(self, code: str, teacher_id: int) -> bool:
        async with self.lock:
            room = self.rooms.get(code.upper())
            if not room or room.teacher_user_id != teacher_id:
                return False
            self.rooms.pop(code.upper(), None)
            await redis_store.delete(f"bhashasetu:live-room:{room.code}")
        students = list(room.students.values())
        await self.broadcast_students(room, {"type": "class_ended", "message": "The teacher ended this class."})
        for link in students:
            try:
                await link.socket.close(code=1000)
            except Exception:
                pass
        if room.receiver:
            room.receiver.cancel()
        if room.sarvam:
            await room.sarvam.close()
        if room.session_id:
            await asyncio.to_thread(self._finish_session, room)
        return True

    def _finish_session(self, room: LiveRoom) -> None:
        db = SessionLocal()
        try:
            session = db.get(LectureSession, room.session_id)
            teacher = db.get(User, room.teacher_user_id)
            if session and session.status == "live":
                session.status = "ended"
                session.ended_at = iso()
                average = db.scalar(
                    select(func.avg(TranscriptSegment.latency_ms)).where(
                        TranscriptSegment.session_id == session.id,
                        TranscriptSegment.latency_ms.is_not(None),
                    )
                )
                if average is not None:
                    session.avg_latency_ms = int(average)
                db.commit()
                if teacher:
                    build_learning_materials(db, session.id, session.source_language, bool(teacher.ai_summary_enabled))
        finally:
            db.close()

    def membership(self, classroom_id: int, user_id: int) -> dict | None:
        db = SessionLocal()
        try:
            row = db.scalar(
                select(Membership).where(Membership.classroom_id == classroom_id, Membership.student_id == user_id)
            )
            if not row:
                return None
            return {"display_name": row.display_name, "preferred_language": row.preferred_language, "status": row.status}
        finally:
            db.close()


hub = ClassroomHub()
