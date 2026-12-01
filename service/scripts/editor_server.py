"""Loopback web editor for local Unicode cleanup and opt-in DeepL requests."""

from __future__ import annotations

import argparse
import http.client
import json
import os
from contextlib import suppress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from text_unicode import clean_text

ASSETS = Path(__file__).resolve().parents[1] / "editor"
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/editor.css": ("editor.css", "text/css; charset=utf-8"),
    "/editor.js": ("editor.js", "text/javascript; charset=utf-8"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
}
MODES = {
    "/api/clean": {"text"},
    "/api/translate": {"text", "source", "target", "context"},
    "/api/write": {"text", "style", "language"},
}
MAX_BODY = 256 * 1024
MAX_REPLY = 1024 * 1024
WRITE_LANGUAGES = {"auto", "en-gb", "en-us", "de"}
WRITE_STYLES = {"default", "correct", "business", "casual", "simple", "academic"}
SOURCE_LANGUAGES = {"auto", "en", "de", "fr", "es", "it"}
TARGET_LANGUAGES = {"en-gb", "en-us", "de", "fr", "es", "it"}


class EditorError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def capabilities(key: str) -> dict:
    return {"translate": bool(key), "write": bool(key) and not key.endswith(":fx")}


def option(data: dict, field: str, choices: set[str], default: str = "") -> str:
    value = data.get(field, default)
    if not isinstance(value, str) or value.lower() not in choices:
        raise EditorError(400, f"Choose a supported {field}.")
    return value.lower()


def validate_unicode(value: str):
    try:
        value.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise EditorError(400, "Enter valid Unicode text.") from exc


def call_deepl(key: str, endpoint: str, payload: dict) -> dict:
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    is_write = endpoint.startswith("/v2/write/")
    limit = 10 if is_write else 128
    if len(body) > limit * 1024:
        raise EditorError(413, f"DeepL limits this request to {limit} KiB. Try a shorter passage.")

    host = "api-free.deepl.com" if key.endswith(":fx") else "api.deepl.com"
    conn = http.client.HTTPSConnection(host, timeout=25)
    try:
        conn.request(
            "POST",
            endpoint,
            body=body,
            headers={"Authorization": f"DeepL-Auth-Key {key}", "Content-Type": "application/json"},
        )
        response = conn.getresponse()
        messages = {
            400: (400, "DeepL could not process this text and language combination."),
            401: (403, "DeepL rejected the configured key. Check your API account settings."),
            403: (403, "DeepL denied access. Check your API key, its permissions and your plan."),
            413: (413, "DeepL's request size limit was reached. Try a shorter passage."),
            429: (429, "DeepL is receiving too many requests. Try again later."),
            456: (429, "Your DeepL usage limit was reached. Check the quota in your API account."),
            529: (429, "DeepL is busy. Try again later."),
        }
        if response.status != 200:
            status, message = messages.get(
                response.status, (502, "DeepL is unavailable. Try again later.")
            )
            raise EditorError(status, message)
        raw = response.read(MAX_REPLY + 1)
        if len(raw) > MAX_REPLY:
            raise EditorError(502, "DeepL returned an oversized response.")
        data = json.loads(raw.decode("utf-8"))
        results = data["improvements" if is_write else "translations"]
        if not isinstance(results, list) or len(results) != 1 or not isinstance(results[0], dict):
            raise ValueError
        text = results[0]["text"]
        if not isinstance(text, str) or not text:
            raise ValueError
        result = {"text": text}
        detected = results[0].get("detected_source_language")
        if not is_write and isinstance(detected, str):
            result["detected"] = detected
        return result
    except TimeoutError as exc:
        raise EditorError(504, "DeepL took too long to respond. Try again later.") from exc
    except (OSError, http.client.HTTPException) as exc:
        raise EditorError(
            502, "Could not reach DeepL. Check your connection and try again."
        ) from exc
    except (ValueError, KeyError, TypeError, RecursionError) as exc:
        raise EditorError(
            502, "DeepL returned an unreadable response. Check your API configuration."
        ) from exc
    finally:
        conn.close()


def process(path: str, data: dict, key: str) -> dict:
    if data.keys() - MODES[path]:
        raise EditorError(400, "Unexpected input for this editor action.")
    text = data.get("text")
    if not isinstance(text, str) or not text:
        raise EditorError(400, "Enter some text first.")
    validate_unicode(text)
    if path == "/api/clean":
        cleaned, stats = clean_text(text)
        return {
            "text": cleaned,
            "changes": stats["removed_count"] + stats["replaced_count"],
            "summary": {"removed": stats["removed"], "replaced": stats["replaced"]},
        }

    if not key:
        raise EditorError(503, "Configure DEEPL_AUTH_KEY on the local server and restart it.")
    if not text.strip():
        raise EditorError(400, "Enter a passage to send to DeepL.")
    payload = {"text": [text]}
    if path == "/api/translate":
        source = option(data, "source", SOURCE_LANGUAGES, "auto")
        target = option(data, "target", TARGET_LANGUAGES)
        payload["target_lang"] = target.upper()
        context = data.get("context", "")
        if not isinstance(context, str):
            raise EditorError(400, "Enter the translation context as plain text.")
        if context.strip():
            validate_unicode(context)
            payload["context"] = context
        if source != "auto":
            payload["source_lang"] = source.upper()
        return call_deepl(key, "/v2/translate", payload)

    if not capabilities(key)["write"]:
        raise EditorError(
            403, "DeepL Write requires an API plan with Write access. This key is for API Free."
        )
    language = option(data, "language", WRITE_LANGUAGES, "auto")
    style = option(data, "style", WRITE_STYLES, "correct")
    if language != "auto":
        payload["target_lang"] = {"en-gb": "en-GB", "en-us": "en-US", "de": "de"}[language]
    if style == "correct":
        return call_deepl(key, "/v2/write/correct", payload)
    if style != "default":
        payload["writing_style"] = f"prefer_{style}" if language == "auto" else style
    return call_deepl(key, "/v2/write/rephrase", payload)


class EditorServer(ThreadingHTTPServer):
    def __init__(self, port: int, key: str = ""):
        self.key = key.strip()
        super().__init__(("127.0.0.1", port), EditorHandler)


class EditorHandler(BaseHTTPRequestHandler):
    server: EditorServer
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

    def json_reply(self, status: int, data: dict):
        self.reply(status, "application/json; charset=utf-8", json.dumps(data).encode("utf-8"))

    def send_error(self, code, message=None, explain=None):
        self.json_reply(code, {"error": "Unsupported request."})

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
            if path == "/api/config":
                self.json_reply(200, capabilities(self.server.key))
                return
            if path not in FILES:
                raise EditorError(404, "Page not found.")
            name, content_type = FILES[path]
            try:
                content = (ASSETS / name).read_bytes()
            except OSError as exc:
                raise EditorError(404, "Editor asset unavailable.") from exc
            self.reply(200, content_type, content)
        except EditorError as exc:
            self.json_reply(exc.status, {"error": str(exc)})

    def do_HEAD(self):
        self.do_GET()

    def read_data(self) -> dict:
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
        if len(lengths[0]) > 7 or int(lengths[0]) > MAX_BODY:
            raise EditorError(
                413, "Editor submissions are limited to 256 KiB. Try a shorter passage."
            )
        length = int(lengths[0])
        body = self.rfile.read(length)
        if len(body) != length:
            raise EditorError(400, "Incomplete request body.")
        try:
            data = json.loads(body.decode("utf-8"))
        except (ValueError, RecursionError) as exc:
            raise EditorError(400, "Send a valid UTF-8 JSON object.") from exc
        if not isinstance(data, dict):
            raise EditorError(400, "Send a JSON object with a text field.")
        return data

    def do_POST(self):
        try:
            self.check_origin(post=True)
            if self.path not in MODES:
                raise EditorError(404, "Action not found.")
            result = process(self.path, self.read_data(), self.server.key)
            self.json_reply(200, result)
        except EditorError as exc:
            self.json_reply(exc.status, {"error": str(exc)})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8876, help="Local port (default: 8876).")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("port must be between 0 and 65535")
    with EditorServer(args.port, os.environ.get("DEEPL_AUTH_KEY", "")) as server:
        print(f"Editor ready at http://127.0.0.1:{server.server_port}/", flush=True)
        with suppress(KeyboardInterrupt):
            server.serve_forever()


if __name__ == "__main__":
    main()
