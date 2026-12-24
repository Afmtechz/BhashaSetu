import asyncio
import json
import logging
import time
from typing import Any

from sqlalchemy import select

from ..config import LANGUAGE_CODES, bcp47, short_code
from ..db import SessionLocal
from ..models import Classroom, TranscriptSegment, Translation
from ..security import iso
from .hub import LiveRoom, hub
from .sarvam import text_to_speech, translate

log = logging.getLogger("bhashasetu.pipeline")


def _save_segment(session_id: int, text: str, language: str, speaker_name: str, speaker_role: str, speaker_id: int | None) -> int:
    db = SessionLocal()
    try:
        segment = TranscriptSegment(
            session_id=session_id,
            speaker_user_id=speaker_id,
            speaker_name=speaker_name,
            speaker_role=speaker_role,
            original_text=text,
            source_language=language,
            created_at=iso(),
        )
        db.add(segment)
        db.commit()
        db.refresh(segment)
        return segment.id
    finally:
        db.close()


def _save_translation(session_id: int, segment_id: int, language: str, text: str, has_audio: bool, latency_ms: int) -> None:
    db = SessionLocal()
    try:
        db.add(Translation(
            segment_id=segment_id,
            session_id=session_id,
            target_language=language,
            translated_text=text,
            has_audio=int(has_audio),
            created_at=iso(),
        ))
        segment = db.get(TranscriptSegment, segment_id)
        if segment is not None:
            segment.latency_ms = latency_ms
        db.commit()
    finally:
        db.close()


def _recent(session_id: int, language: str) -> list[dict]:
    db = SessionLocal()
    try:
        segments = db.scalars(
            select(TranscriptSegment)
            .where(TranscriptSegment.session_id == session_id)
            .order_by(TranscriptSegment.id.desc())
            .limit(20)
        ).all()
        payload = []
        for segment in reversed(segments):
            translated = db.scalar(
                select(Translation).where(
                    Translation.segment_id == segment.id,
                    Translation.target_language == language,
                )
            )
            payload.append({
                "type": "subtitle",
                "segment_id": segment.id,
                "original": segment.original_text,
                "translated": translated.translated_text if translated else "",
                "source_language": segment.source_language,
                "target_language": bcp47(language),
                "speaker": segment.speaker_name,
                "replay": True,
            })
        return payload
    finally:
        db.close()


async def replay_recent(room: LiveRoom, user_id: int) -> None:
    if not room.session_id:
        return
    link = room.students.get(user_id)
    if not link:
        return
    for message in await asyncio.to_thread(_recent, room.session_id, link.language):
        await hub.send_student(link, message)


def _targets(room: LiveRoom) -> dict[str, list]:
    grouped: dict[str, list] = {}
    for link in room.students.values():
        grouped.setdefault(link.language, []).append(link)
    return grouped


async def process_final_transcript(room: LiveRoom, text: str, detected_language: str, speaker_name: str, speaker_role: str, speaker_id: int | None) -> None:
    if not room.session_id:
        return
    started = time.perf_counter()
    source = detected_language if detected_language in LANGUAGE_CODES.values() else bcp47(room.source_language if room.source_language != "auto" else "en")
    segment_id = await asyncio.to_thread(_save_segment, room.session_id, text, source, speaker_name, speaker_role, speaker_id)

    async def deliver(language: str, links: list) -> None:
        target = bcp47(language)
        try:
            translated = text if source == target else await translate(text, source, target)
            audio = None
            try:
                audio = await text_to_speech(translated, target)
            except RuntimeError as error:
                log.info("TTS skipped for %s: %s", language, error)
            latency = int((time.perf_counter() - started) * 1000)
            await asyncio.to_thread(_save_translation, room.session_id, segment_id, language, translated, bool(audio), latency)
            message = {
                "type": "subtitle",
                "segment_id": segment_id,
                "original": text,
                "translated": translated,
                "source_language": source,
                "target_language": target,
                "speaker": speaker_name,
                "audio_base64": audio,
                "spoken_at_ms": latency,
            }
            for link in links:
                await hub.send_student(link, message)
        except RuntimeError as error:
            for link in links:
                await hub.send_student(link, {"type": "error", "message": str(error)})

    groups = _targets(room)
    if groups:
        await asyncio.gather(*(deliver(language, links) for language, links in groups.items()))
    else:
        db = SessionLocal()
        try:
            classroom = db.get(Classroom, room.classroom_id)
        finally:
            db.close()
        languages = []
        if classroom:
            try:
                languages = json.loads(classroom.target_languages or "[]")
            except json.JSONDecodeError:
                languages = []
        if languages:
            await asyncio.gather(*(deliver(language, []) for language in languages))


async def sarvam_receiver(room: LiveRoom, sarvam_socket: Any, speaker_name: str, speaker_id: int | None, speaker_role: str) -> None:
    async for raw_message in sarvam_socket:
        message = json.loads(raw_message)
        event = message.get("event") or message.get("type")
        text = str(message.get("text") or message.get("transcript") or "").strip()
        language = message.get("language") or message.get("language_code") or ""
        if event in {"transcript.partial", "partial"} and text and speaker_role == "teacher":
            await hub.send_teacher(room, {"type": "transcript_partial", "text": text})
        elif event in {"transcript.final", "final"} and text:
            if speaker_role == "teacher":
                await hub.send_teacher(room, {"type": "transcript_final", "text": text, "language": language or bcp47(room.source_language)})
                await process_final_transcript(room, text, language or bcp47(room.source_language), speaker_name, speaker_role, speaker_id)
            else:
                link = next((item for item in room.students.values() if item.user_id == speaker_id), None)
                if not link or not link.speaking:
                    continue
                source = language or bcp47(link.language)
                try:
                    english = await translate(text, source, "en-IN")
                except RuntimeError as error:
                    await hub.send_student(link, {"type": "error", "message": str(error)})
                    continue
                await asyncio.to_thread(_save_segment, room.session_id, text, source, link.name, "student", speaker_id)
                await hub.send_teacher(room, {
                    "type": "student_speech",
                    "name": link.name,
                    "userId": link.user_id,
                    "original": text,
                    "translated": english,
                })
        elif event == "error":
            detail = message.get("message") or "Sarvam speech recognition failed."
            target = hub.send_teacher(room, {"type": "error", "message": detail}) if speaker_role == "teacher" else None
            if target:
                await target


def normalize_language(value: str) -> str:
    return short_code(value)
