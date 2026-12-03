import tempfile
from pathlib import Path

from faster_whisper import WhisperModel

# Loaded once when the server starts (takes a few seconds), then reused for every request
model = WhisperModel("small", device="cpu", compute_type="int8")


def transcribe_audio(audio_bytes: bytes, suffix: str = ".webm") -> str:
    """Raw audio bytes from the browser -> English text."""
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
        f.write(audio_bytes)
        temp_path = Path(f.name)
    try:
        segments, _info = model.transcribe(
            str(temp_path),
            language="en",      # English only, no auto-detect
            vad_filter=True,    # skips silence
        )
        return " ".join(s.text.strip() for s in segments).strip()
    finally:
        temp_path.unlink(missing_ok=True)