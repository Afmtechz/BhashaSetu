import json
from typing import Any

MAX_MESSAGE_BYTES = 768 * 1024
MAX_TEXT_LENGTH = 8_000
MAX_AUDIO_LENGTH = 512 * 1024


def validate_message(message: Any) -> dict[str, Any]:
    if not isinstance(message, dict):
        raise ValueError("WebSocket messages must be JSON objects.")
    if len(json.dumps(message, ensure_ascii=False)) > MAX_MESSAGE_BYTES:
        raise ValueError("WebSocket message is too large.")
    kind = message.get("type")
    if not isinstance(kind, str) or len(kind) > 64:
        raise ValueError("WebSocket message type is invalid.")
    for field in ("code", "language", "name", "original", "source_language"):
        value = message.get(field)
        if value is not None and (not isinstance(value, str) or len(value) > MAX_TEXT_LENGTH):
            raise ValueError(f"WebSocket field '{field}' is invalid.")
    if kind in {"audio", "student_audio"}:
        audio = message.get("audio")
        if not isinstance(audio, str) or not audio or len(audio) > MAX_AUDIO_LENGTH:
            raise ValueError("Audio payload is invalid or too large.")
    if "signal" in message and message["signal"] is not None and not isinstance(message["signal"], dict):
        raise ValueError("Signal payload must be an object.")
    return message
