"""Run a disposable desktop Firefox profile against local media fixtures."""
import contextlib
import http.server
import io
import json
import pathlib
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import urllib.request
import wave
import zipfile

EXTENSION = pathlib.Path("patches/fenix-overlay/app/src/main/assets/extensions/blackrock")
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000b49444154789c636000020000050001a5f645400000000049454e44ae426082"
)
SVG = b'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'
PAGE = b"""<!DOCTYPE html>
<title>Blackrock local test</title>
<style>body { background-image: url(/background.png); }</style>
<img id="raster" src="/image.png" alt="Alternative text">
<img id="extensionless" src="/picture" alt="Extensionless image">
<img id="icon" src="/icon" alt="Control icon">
<img id="inline" src="data:image/png;base64,iVBORw0KGgo=">
<video id="video" src="/movie.mp4" autoplay muted></video>
<audio id="audio" src="/audio" preload="auto"></audio>
<form action="/form"><input name="text" value="works"></form>
<script>
const dynamic = new Image();
dynamic.id = "dynamic";
dynamic.src = "/dynamic.webp";
document.body.append(dynamic);
fetch("/video-segment").then(() => document.body.dataset.segment = "allowed")
  .catch(() => document.body.dataset.segment = "blocked");
</script>"""
with io.BytesIO() as out:
    with wave.open(out, "wb") as audio:
        audio.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
        audio.writeframes(b"\0\0" * 800)
    WAV = out.getvalue()


class Fixture(http.server.BaseHTTPRequestHandler):
    requests = set()

    def do_GET(self):
        self.requests.add(self.path)
        mime, body = {
            "/": ("text/html", PAGE),
            "/picture": ("image/png", PNG),
            "/icon": ("image/svg+xml", SVG),
            "/movie.mp4": ("video/mp4", b""),
            "/video-segment": ("video/mp4", b"fixture"),
            "/audio": ("audio/wav", WAV),
            "/form?text=works": ("text/plain", b"form works"),
        }.get(self.path, ("image/png", PNG))
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        with contextlib.suppress(BrokenPipeError, ConnectionResetError):
            self.wfile.write(body)

    def log_message(self, *_):
        pass


def main():
    driver = shutil.which("geckodriver")
    if not driver:
        raise SystemExit("Install geckodriver on PATH.")
    with tempfile.TemporaryDirectory() as temp, http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), Fixture
    ) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        xpi = pathlib.Path(temp) / "blackrock.xpi"
        with zipfile.ZipFile(xpi, "w") as archive:
            for file in EXTENSION.iterdir():
                archive.write(file, file.name)
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]

        def send(path, body=None, method="POST"):
            request = urllib.request.Request(
                f"http://127.0.0.1:{port}{path}",
                data=json.dumps(body).encode() if body is not None else None,
                headers={"Content-Type": "application/json"},
                method=method,
            )
            with urllib.request.urlopen(request, timeout=45) as response:
                return json.load(response)["value"]

        with subprocess.Popen([driver, "--port", str(port)], stdout=subprocess.DEVNULL) as process:
            try:
                for _ in range(40):
                    try:
                        send("/status", method="GET")
                        break
                    except urllib.error.URLError:
                        time.sleep(0.1)
                session = send("/session", {"capabilities": {"alwaysMatch": {
                    "browserName": "firefox",
                    "moz:firefoxOptions": {
                        "args": ["-headless"],
                        "prefs": {"media.autoplay.default": 0},
                    },
                }}})["sessionId"]
                base = f"/session/{session}"
                send(base + "/moz/addon/install", {"path": str(xpi), "temporary": True})
                send(base + "/url", {"url": f"http://127.0.0.1:{server.server_port}/"})
                def execute(script):
                    return send(base + "/execute/sync", {"script": script, "args": []})

                for _ in range(40):
                    if execute("return document.querySelector('audio').readyState >= 2 && "
                               "document.body.dataset.segment === 'blocked'"):
                        break
                    time.sleep(0.1)
                assert execute("return document.querySelector('audio').readyState >= 2")
                audio_played = send(base + "/execute/async", {
                    "script": """
                        const done = arguments[0];
                        const audio = document.querySelector('audio');
                        audio.addEventListener('ended', () => done(audio.currentTime > 0), { once: true });
                        audio.play().catch(() => done(false));
                    """,
                    "args": [],
                })
                assert audio_played, "audio sample did not play to completion"
                assert execute("return document.body.dataset.segment") == "blocked"
                assert execute("return document.querySelector('#icon').naturalWidth") == 20
                assert execute("return ['raster','dynamic','extensionless'].every("
                               "id => document.getElementById(id).naturalWidth === 0)")
                assert execute("return ['inline','video'].every(id => "
                               "getComputedStyle(document.getElementById(id)).display === 'none')")
                assert Fixture.requests.isdisjoint({"/image.png", "/background.png", "/dynamic.webp"})
                assert {"/picture", "/icon", "/audio", "/video-segment"} <= Fixture.requests
                execute("document.querySelector('form').submit()")
                for _ in range(40):
                    if execute("return document.body.textContent.includes('form works')"):
                        break
                    time.sleep(0.1)
                else:
                    raise AssertionError("form navigation did not complete")
                send(base, method="DELETE")
                print("Firefox fixture passed: network filtering, SVG, audio, inline image, video, form.")
            finally:
                process.terminate()
                server.shutdown()


if __name__ == "__main__":
    main()
