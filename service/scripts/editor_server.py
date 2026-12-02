"""Loopback Folio interface for the watermarks-remover service and live text cleanup."""

from __future__ import annotations

import argparse
import json
import os
import re
import unicodedata
from contextlib import suppress
from http.server import ThreadingHTTPServer
from pathlib import Path

import server as upstream
from text_unicode import clean_text

ASSETS = Path(__file__).resolve().parents[1] / "editor"
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/editor.css": ("editor.css", "text/css; charset=utf-8"),
    "/editor.js": ("editor.js", "text/javascript; charset=utf-8"),
    "/tools.js": ("tools.js", "text/javascript; charset=utf-8"),
    "/tools.css": ("tools.css", "text/css; charset=utf-8"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
}
TEXT_BODY_LIMIT = 256 * 1024
MARKER_LIMIT = 1000


class EditorError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def clean_for_editor(data: dict) -> dict:
    if data.keys() != {"text"} or not isinstance(data["text"], str):
        raise EditorError(400, "Send a JSON object with a text field.")
    text = data["text"]
    try:
        text.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise EditorError(400, "Enter valid Unicode text.") from exc

    markers = []
    previous_end = 0
    units = 0

    def mark(index: int, before: str, after: str):
        # The cleaner counts Python Unicode code points; DOM string offsets use UTF-16.
        nonlocal previous_end, units
        if len(markers) >= MARKER_LIMIT:
            return
        start = units + len(text[previous_end:index].encode("utf-16-le")) // 2
        units = start + (2 if ord(before) > 0xFFFF else 1)
        previous_end = index + 1
        markers.append(
            {
                "start": start,
                "end": units,
                "before": before,
                "after": after,
                "action": "replaced" if after else "removed",
                "codepoint": f"U+{ord(before):04X}",
                "label": unicodedata.name(before, "UNNAMED CHARACTER"),
            }
        )

    cleaned, stats = clean_text(text, on_edit=mark)
    changes = stats["removed_count"] + stats["replaced_count"]
    return {
        "text": cleaned,
        "changes": changes,
        "summary": {"removed": stats["removed"], "replaced": stats["replaced"]},
        "markers": markers,
        "markers_truncated": changes > len(markers),
    }


class EditorServer(ThreadingHTTPServer):
    def __init__(self, port: int):
        super().__init__(("127.0.0.1", port), EditorHandler)


class EditorHandler(upstream.Handler):
    timeout = 15

    def log_message(self, format, *args):
        # Paths, error messages and submitted text stay out of request logs.
        pass

    def reply(self, status: int, content_type: str, body: bytes):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        )
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _respond(self, status: int, payload: dict):
        if self.path.partition("?")[0] == "/capabilities" and status == 200:
            payload = {
                **payload,
                "limits": {
                    "file_bytes": upstream.MAX_INPUT_BYTES,
                    "body_bytes": upstream.MAX_BODY_BYTES,
                    "batch_files": upstream.MAX_BATCH_FILES,
                },
            }
        self.reply(status, "application/json; charset=utf-8", json.dumps(payload).encode("utf-8"))

    def send_error(self, code, message=None, explain=None):
        self._respond(code, {"ok": False, "error": "Unsupported request."})

    def check_origin(self, post: bool = False):
        port = self.server.server_port
        allowed = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if port == 80:
            allowed.update({"127.0.0.1", "localhost"})
        hosts = self.headers.get_all("Host", [])
        if len(hosts) != 1 or hosts[0].lower() not in allowed:
            raise EditorError(403, "Open the editor using its local address.")
        if post:
            origins = self.headers.get_all("Origin", [])
            site = self.headers.get("Sec-Fetch-Site")
            if (origins and origins != [f"http://{hosts[0].lower()}"]) or site not in (
                None,
                "same-origin",
                "none",
            ):
                raise EditorError(403, "Open the editor directly to submit text.")

    def do_GET(self):
        try:
            self.check_origin()
            path = self.path.partition("?")[0]
            if path not in FILES:
                super().do_GET()
                return
            name, content_type = FILES[path]
            try:
                content = (ASSETS / name).read_bytes()
            except OSError as exc:
                raise EditorError(404, "Editor asset unavailable.") from exc
            self.reply(200, content_type, content)
        except EditorError as exc:
            self._respond(exc.status, {"ok": False, "error": str(exc)})

    def do_HEAD(self):
        self.do_GET()

    def _read_json(self) -> dict:
        if self.headers.get_content_type() != "application/json":
            raise EditorError(415, "Send UTF-8 JSON with Content-Type application/json.")
        lengths = self.headers.get_all("Content-Length", [])
        if (
            self.headers.get("Transfer-Encoding")
            or len(lengths) != 1
            or not lengths[0].isascii()
            or not lengths[0].isdigit()
        ):
            raise EditorError(400, "A single content length is required.")
        path = self.path.partition("?")[0]
        limit = TEXT_BODY_LIMIT if path == "/api/clean" else upstream.MAX_BODY_BYTES
        if len(lengths[0]) > len(str(limit)) or int(lengths[0]) > limit:
            raise EditorError(413, f"Request exceeds the {limit:,}-byte limit.")
        length = int(lengths[0])
        body = self.rfile.read(length)
        if len(body) != length:
            raise EditorError(400, "Incomplete request body.")
        try:
            data = json.loads(body.decode("utf-8"))
        except (ValueError, RecursionError) as exc:
            raise EditorError(400, "Send a valid UTF-8 JSON object.") from exc
        if not isinstance(data, dict):
            raise EditorError(400, "Send a JSON object.")
        # The HTTP envelope also contains filenames and options. Enforce the
        # advertised per-file limit before decoding or running an external tool.
        files = data.get("files") if path.endswith("/batch") else [data]
        if isinstance(files, list):
            for item in files:
                encoded = item.get("file") if isinstance(item, dict) else None
                if isinstance(encoded, str):
                    padding = int(encoded.endswith("=")) + int(encoded.endswith("=="))
                    if len(encoded) // 4 * 3 - padding > upstream.MAX_INPUT_BYTES:
                        raise EditorError(413, "A file exceeds the configured size limit.")
        return data

    def _extract_text_input(self, body):
        # Transformers accepts filesystem paths as well as model IDs. The browser
        # selects Hub IDs. Model directories and URLs belong in server configuration.
        options = body.get("options")
        if isinstance(options, dict) and "model" in options:
            model = options["model"]
            part = r"[\w-]+(?:\.[\w-]+)*"
            if (
                not isinstance(model, str)
                or len(model) > 193
                or not re.fullmatch(rf"{part}(?:/{part})?", model, re.ASCII)
                or Path(model).exists()
            ):
                raise ValueError("Use a Hugging Face model ID in the watermark options.")
        return super()._extract_text_input(body)

    def do_POST(self):
        try:
            self.check_origin(post=True)
            if self.path.partition("?")[0] == "/api/clean":
                self._respond(200, clean_for_editor(self._read_json()))
                return
            super().do_POST()
        except EditorError as exc:
            self._respond(exc.status, {"ok": False, "error": str(exc)})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8876, help="Local port (default: 8876).")
    parser.add_argument(
        "--strategy-config",
        type=Path,
        default=os.getenv("WATERMARKS_CLEAN_STRATEGY_FILE")
        or Path(__file__).resolve().parents[2] / "config" / "clean_strategy.json",
        help="Layer B strategy configuration used by the upstream service.",
    )
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("port must be between 0 and 65535")
    upstream._DEFAULT_STRATEGY = upstream._load_default_strategy(args.strategy_config)
    with EditorServer(args.port) as httpd:
        print(f"Editor ready at http://127.0.0.1:{httpd.server_port}/", flush=True)
        with suppress(KeyboardInterrupt):
            httpd.serve_forever()


if __name__ == "__main__":
    main()
