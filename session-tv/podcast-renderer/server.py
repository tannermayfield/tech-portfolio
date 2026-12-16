"""Authenticated Podcastfy renderer. Kokoro runs on the host with local weights."""

from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import hmac
import json
import logging
import os
from pathlib import Path
import tempfile
from threading import Lock
from urllib.parse import urlsplit

MAX_BODY = 16000
render_lock = Lock()
logging.disable(logging.CRITICAL)


def transcript(turns):
    if not isinstance(turns, list) or not 2 <= len(turns) <= 20 or len(turns) % 2:
        raise ValueError("Expected pairs of speakers.")
    lines = []
    length = 0
    for index, turn in enumerate(turns):
        speaker = index % 2 + 1
        if not isinstance(turn, dict) or type(turn.get("speaker")) is not int or turn["speaker"] != speaker:
            raise ValueError("Expected alternating voices.")
        text = turn.get("text")
        if not isinstance(text, str) or not text.strip() or len(text) > 1800:
            raise ValueError("Invalid dialogue.")
        length += len(text)
        # Only the renderer can create speaker markup.
        spoken = text.replace("<", " less than ").replace(">", " greater than ").replace("&", " and ")
        lines.append(f"<Person{speaker}>{spoken}</Person{speaker}>")
    if length > 8000:
        raise ValueError("Script too long.")
    return "\n".join(lines)


@lru_cache(maxsize=1)
def get_renderer():
    from kokoro import KPipeline
    import numpy
    from podcastfy.text_to_speech import TextToSpeech
    from podcastfy.tts.base import TTSProvider
    from podcastfy.tts.factory import TTSProviderFactory
    from pydub import AudioSegment

    pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M", device="cpu")

    class KokoroTTS(TTSProvider):
        def __init__(self, model="kokoro"):
            self.model = model

        def generate_audio(self, text, voice, model, voice2=None):
            segments = [result.audio.numpy() for result in pipeline(text, voice=voice) if result.audio is not None]
            if not segments:
                raise ValueError("Voice did not return audio.")
            pcm = (numpy.clip(numpy.concatenate(segments), -1, 1) * 32767).astype("<i2")
            audio = AudioSegment(pcm.tobytes(), frame_rate=24000, sample_width=2, channels=1)
            output = BytesIO()
            audio.export(output, format="mp3")
            return output.getvalue()

    TTSProviderFactory.register_provider("kokoro", KokoroTTS)
    return TextToSpeech(model="kokoro", conversation_config={"text_to_speech": {
        "audio_format": "mp3", "ending_message": "",
        "kokoro": {"model": "kokoro", "default_voices": {"question": "af_heart", "answer": "am_michael"}},
    }})


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def reply(self, status, data=b"", content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if data:
            self.wfile.write(data)

    def authorized(self):
        expected = ("Bearer " + self.server.token).encode()
        received = self.headers.get("Authorization", "").encode()
        if hmac.compare_digest(expected, received):
            return True
        self.reply(401)
        return False

    def do_GET(self):
        if self.authorized():
            self.reply(200 if urlsplit(self.path).path == "/status" else 404)

    def do_POST(self):
        if not self.authorized():
            return
        if urlsplit(self.path).path != "/render":
            self.reply(404)
            return
        if not render_lock.acquire(blocking=False):
            self.reply(429)
            return
        try:
            self.connection.settimeout(15)
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= MAX_BODY:
                self.reply(413)
                return
            body = json.loads(self.rfile.read(size))
            script = transcript(body.get("turns") if isinstance(body, dict) else None)
            with tempfile.TemporaryDirectory() as folder:
                output = Path(folder) / "episode.mp3"
                get_renderer().convert_to_speech(script, str(output))
                audio = output.read_bytes()
            if not audio or len(audio) > 10 * 1024 * 1024:
                self.reply(502)
                return
            self.reply(200, audio, "audio/mpeg")
        except (TypeError, ValueError, TimeoutError):
            self.reply(400)
        except OSError:
            self.reply(502)
        except Exception:
            self.reply(500)
        finally:
            render_lock.release()


if __name__ == "__main__":
    token = os.environ.get("PODCAST_RENDERER_TOKEN", "")
    if len(token) < 32:
        raise SystemExit("Configure a private renderer token with at least 32 characters.")
    if os.environ.get("PODCAST_PRELOAD") == "1":
        get_renderer()
    server = ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), Handler)
    server.token = token
    server.serve_forever()
