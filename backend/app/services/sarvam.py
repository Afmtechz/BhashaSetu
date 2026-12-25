import asyncio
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


async def _post_with_retry(path: str, payload: dict, timeout: int) -> httpx.Response:
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.post(
                    f"{SARVAM_API_URL}{path}",
                    headers={"api-subscription-key": SARVAM_API_KEY},
                    json=payload,
                )
            if response.status_code not in {408, 429} and response.status_code < 500:
                return response
            last_error = RuntimeError(f"Sarvam provider returned HTTP {response.status_code}.")
        except httpx.HTTPError as error:
            last_error = error
        if attempt < 2:
            await asyncio.sleep(0.25 * (2 ** attempt))
    log.warning("Sarvam request failed after retries: %s", last_error)
    raise RuntimeError("Sarvam provider is temporarily unavailable.") from last_error


async def translate(text: str, source: str, target: str) -> str:
    if source == target:
        return text
    require_api_key()
    response = await _post_with_retry(
        "/translate",
        {"input": text[:8000], "source_language_code": source, "target_language_code": target,
         "model": "mayura:v1", "mode": "modern-colloquial", "speaker_gender": "Male"},
        timeout=20,
    )
    if response.is_error:
        log.warning("Sarvam translation failed with status %s", response.status_code)
        raise RuntimeError("Sarvam translation failed.")
    try:
        translated = response.json().get("translated_text")
    except ValueError as error:
        raise RuntimeError("Sarvam returned invalid translation data.") from error
    if not isinstance(translated, str) or not translated:
        raise RuntimeError("Sarvam returned no translated text.")
    return translated[:8000]


async def text_to_speech(text: str, language: str) -> str:
    require_api_key()
    response = await _post_with_retry(
        "/text-to-speech",
        {"text": text[:8000], "language_code": language, "model": "bulbul:v3",
         "speaker": SARVAM_TTS_SPEAKER, "pace": 1.0, "temperature": 0.6,
         "speech_sample_rate": 24000, "output_audio_codec": "wav"},
        timeout=30,
    )
    if response.is_error:
        log.warning("Sarvam speech synthesis failed with status %s", response.status_code)
        raise RuntimeError("Sarvam speech synthesis failed.")
    try:
        audios = response.json().get("audios")
    except ValueError as error:
        raise RuntimeError("Sarvam returned invalid audio data.") from error
    if not isinstance(audios, list) or not audios:
        raise RuntimeError("Sarvam returned no audio.")
    audio = "".join(str(item) for item in audios)
    if len(audio) > 8 * 1024 * 1024:
        raise RuntimeError("Sarvam returned audio that is too large.")
    return audio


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
            max_size=768 * 1024,
        )
    except (WebSocketException, OSError, TimeoutError) as error:
        raise RuntimeError("Sarvam live speech recognition is unavailable.") from error


async def send_audio(socket: Any, audio_b64: str) -> None:
    if not isinstance(audio_b64, str) or not audio_b64 or len(audio_b64) > 512 * 1024:
        raise RuntimeError("Audio payload is invalid or too large.")
    await socket.send(json.dumps({"event": "audio_input", "audio": audio_b64}))
