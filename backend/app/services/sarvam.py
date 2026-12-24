import json
import logging
from typing import Any

import httpx
import websockets
from websockets.exceptions import WebSocketException

from ..config import SARVAM_API_KEY, SARVAM_API_URL, SARVAM_TTS_SPEAKER, SARVAM_WS_URL, bcp47

log = logging.getLogger("bhashasetu.sarvam")


def require_api_key() -> None:
    if not SARVAM_API_KEY:
        raise RuntimeError("SARVAM_API_KEY is not configured. Speech translation is unavailable.")


async def translate(text: str, source: str, target: str) -> str:
    if source == target:
        return text
    require_api_key()
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(
                f"{SARVAM_API_URL}/translate",
                headers={"api-subscription-key": SARVAM_API_KEY},
                json={
                    "input": text,
                    "source_language_code": source,
                    "target_language_code": target,
                    "model": "mayura:v1",
                    "mode": "modern-colloquial",
                    "speaker_gender": "Male",
                },
            )
    except httpx.HTTPError as error:
        log.warning("Sarvam translation request failed: %s", error)
        raise RuntimeError("Sarvam translation is unavailable.") from error
    if response.is_error:
        log.warning("Sarvam translation failed with status %s", response.status_code)
        raise RuntimeError("Sarvam translation failed.")
    translated = response.json().get("translated_text")
    if not translated:
        raise RuntimeError("Sarvam returned no translated text.")
    return translated


async def text_to_speech(text: str, language: str) -> str:
    require_api_key()
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                f"{SARVAM_API_URL}/text-to-speech",
                headers={"api-subscription-key": SARVAM_API_KEY},
                json={
                    "text": text,
                    "language_code": language,
                    "model": "bulbul:v3",
                    "speaker": SARVAM_TTS_SPEAKER,
                    "pace": 1.0,
                    "temperature": 0.6,
                    "speech_sample_rate": 24000,
                    "output_audio_codec": "wav",
                },
            )
    except httpx.HTTPError as error:
        log.warning("Sarvam speech synthesis request failed: %s", error)
        raise RuntimeError("Sarvam speech synthesis is unavailable.") from error
    if response.is_error:
        log.warning("Sarvam speech synthesis failed with status %s", response.status_code)
        raise RuntimeError("Sarvam speech synthesis failed.")
    audios = response.json().get("audios")
    if not audios:
        raise RuntimeError("Sarvam returned no audio.")
    return "".join(audios)


def _stream_url(language: str) -> str:
    code = "auto" if language in {"", "auto"} else bcp47(language)
    return (
        f"{SARVAM_WS_URL}?language_code={code}&model=saaras:v3-realtime"
        "&stream_type=fast&endpointing=vad&encoding=linear16&sample_rate=16000"
        "&silence_duration_ms=500&min_speech_duration_ms=250"
    )


async def open_sarvam_stream(language: str = "auto") -> Any:
    require_api_key()
    try:
        return await websockets.connect(
            _stream_url(language),
            extra_headers={"api-subscription-key": SARVAM_API_KEY},
            open_timeout=20,
            ping_interval=20,
        )
    except (WebSocketException, OSError, TimeoutError) as error:
        raise RuntimeError("Sarvam live speech recognition is unavailable.") from error


async def send_audio(socket: Any, audio_b64: str) -> None:
    await socket.send(json.dumps({"event": "audio_input", "audio": audio_b64}))
