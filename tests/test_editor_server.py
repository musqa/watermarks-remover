"""Loopback HTTP contract, inline Unicode markers and upstream file tools."""

from __future__ import annotations

import base64
import http.client
import json
import sys
import threading
from contextlib import contextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "service" / "scripts"))
import editor_server


@contextmanager
def editor():
    with editor_server.EditorServer(0) as server:
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        try:
            yield server.server_port
        finally:
            server.shutdown()
            thread.join()


def request(port, method, path, *, data=None, headers=None, raw=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        body = json.dumps(data).encode() if data is not None else raw
        fields = {"Content-Type": "application/json", **(headers or {})}
        conn.request(method, path, body=body, headers=fields)
        reply = conn.getresponse()
        body = reply.read()
        if body and reply.getheader("Content-Type").startswith("application/json"):
            body = json.loads(body)
        return reply.status, body, dict(reply.getheaders())
    finally:
        conn.close()


def test_markers_are_exact_utf16_source_ranges():
    passage = "👩‍💻 Mar\u200bket\u200bing\u00a0brief\U000e0001\nمی‌روم"
    with editor() as port:
        status, result, _ = request(port, "POST", "/api/clean", data={"text": passage})
        assert status == 200 and result["changes"] == 4 and not result["markers_truncated"]
        assert result["text"] == "👩‍💻 Marketing brief\nمی‌روم"
        assert sorted(result["summary"]["removed"].values()) == [1, 2]
        assert list(result["summary"]["replaced"].values()) == [1]
        assert result["markers"][0] == {
            "start": 9,
            "end": 10,
            "before": "\u200b",
            "after": "",
            "action": "removed",
            "codepoint": "U+200B",
            "label": "ZERO WIDTH SPACE",
        }
        assert result["markers"][2]["action"] == "replaced"
        assert result["markers"][2]["after"] == " "
        assert result["markers"][3]["end"] - result["markers"][3]["start"] == 2
        # Apply the reported edits backwards to the original, exactly as JS slices would.
        encoded = passage.encode("utf-16-le")
        for marker in reversed(result["markers"]):
            start, end = 2 * marker["start"], 2 * marker["end"]
            assert encoded[start:end].decode("utf-16-le") == marker["before"]
            encoded = encoded[:start] + marker["after"].encode("utf-16-le") + encoded[end:]
        assert encoded.decode("utf-16-le") == result["text"]
        for passage in ("", result["text"]):
            clean = request(port, "POST", "/api/clean", data={"text": passage})[1]
            assert clean["markers"] == [] and clean["changes"] == 0


def test_text_cleanup_preserves_quotation_styles():
    passage = 'Sie schrieb „ja“, »vielleicht«, «später» und "morgen".'
    result = editor_server.clean_for_editor({"text": passage})
    assert result["text"] == passage
    assert result["changes"] == 0
    assert result["markers"] == []


def test_marker_limit_preserves_totals_and_final_output():
    count = editor_server.MARKER_LIMIT + 2
    with editor() as port:
        _, result, _ = request(port, "POST", "/api/clean", data={"text": "a\u200b" * count})
    assert result["text"] == "a" * count and result["changes"] == count
    assert len(result["markers"]) == editor_server.MARKER_LIMIT
    assert result["markers_truncated"]


def test_public_file_routes_and_partial_batches(monkeypatch):
    monkeypatch.setattr(editor_server.upstream, "API_KEY", "")
    html = '<html><head><meta name="generator" content="ChatGPT"></head><body>Entwurf</body></html>'
    file = {"file": base64.b64encode(html.encode()).decode(), "name": "entwurf.html"}
    with editor() as port:
        assert request(port, "GET", "/health")[1]["ok"]
        limits = request(port, "GET", "/capabilities")[1]["limits"]
        assert limits == {
            "file_bytes": editor_server.upstream.MAX_INPUT_BYTES,
            "body_bytes": editor_server.upstream.MAX_BODY_BYTES,
            "batch_files": editor_server.upstream.MAX_BATCH_FILES,
        }
        spec = request(port, "GET", "/openapi.json")[1]
        for operation in ("/inspect", "/detect", "/clean"):
            assert operation in spec["paths"] and operation + "/batch" in spec["paths"]
            status, result, _ = request(port, "POST", operation, data=file)
            assert status == 200 and result["ok"] and result["kind"] == "container"
            if operation == "/clean":
                cleaned = base64.b64decode(result["cleaned"])
                assert b"ChatGPT" not in cleaned and b"Entwurf" in cleaned
            if operation == "/inspect":
                assert result["report"]["has_ai_metadata"]
            batch = {"files": [file, {"name": "unvollstaendig.html"}]}
            status, result, _ = request(port, "POST", operation + "/batch", data=batch)
            assert status == 200 and result["ok"]
            assert [item["ok"] for item in result["results"]] == [True, False]
            assert [item["name"] for item in result["results"]] == [
                file["name"],
                "unvollstaendig.html",
            ]
        status, res, _ = request(port, "POST", "/clean", data={**file, "options": {"nfkc": "yes"}})
        assert status == 400 and "boolean" in res["error"]


def test_clean_strategy_requires_real_rewrite_configuration(monkeypatch):
    # This test name opts out of the suite's shared Layer B test double.
    monkeypatch.delenv("WATERMARKS_REWRITE_BACKEND", raising=False)
    monkeypatch.setattr(editor_server.upstream, "API_KEY", "")
    file = {
        "file": base64.b64encode(b"Entwurf").decode(),
        "name": "entwurf.txt",
        "options": {"strategy": "paraphrase@0.8"},
    }
    with editor() as port:
        status, result, _ = request(port, "POST", "/clean", data=file)
        assert status == 400 and "WATERMARKS_REWRITE_BACKEND" in result["error"]
        status, result, _ = request(port, "POST", "/api/clean", data={"text": "Ent\u200bwurf"})
        assert status == 200 and result["text"] == "Entwurf"


def test_watermark_missing_optional_generator_is_reported(monkeypatch):
    monkeypatch.delenv("WATERMARKS_SYNTHID_TEXT_URL", raising=False)
    monkeypatch.delenv("MARKLLM_DIR", raising=False)
    monkeypatch.setattr(editor_server.upstream, "API_KEY", "")
    example = {"text": "Ein kurzer Entwurf.", "options": {"model": "facebook/opt-125m"}}
    with editor() as port:
        spec = request(port, "GET", "/openapi.json")[1]["paths"]
        for path, body in (("/watermark", example), ("/watermark/batch", {"files": [example]})):
            assert path in spec
            status, res, _ = request(port, "POST", path, data=body)
            assert status == 503 and not res["ok"]
            assert "no text watermark generator configured" in res["error"]
        status, res, _ = request(
            port, "POST", "/watermark", data={**example, "options": {"model": "./model"}}
        )
        assert status == 400 and "model ID" in res["error"]


def test_native_authentication(monkeypatch):
    monkeypatch.setattr(editor_server.upstream, "API_KEY", "local-test")
    with editor() as port:
        assert request(port, "GET", "/health")[0] == 401
        assert request(port, "POST", "/inspect", data={})[0] == 401
        headers = {"Authorization": "Bearer local-test"}
        assert request(port, "GET", "/health", headers=headers)[0] == 200


def test_origin_and_submission_validation(monkeypatch):
    monkeypatch.setattr(editor_server.upstream, "API_KEY", "")
    with editor() as port:
        assert request(port, "GET", "/health", headers={"Host": "example.test"})[0] == 403
        for path in ("/api/clean", "/inspect"):
            for headers in ({"Origin": "https://example.test"}, {"Sec-Fetch-Site": "cross-site"}):
                assert request(port, "POST", path, data={}, headers=headers)[0] == 403
            assert request(port, "POST", path, raw=b"not json")[0] == 400
            assert (
                request(port, "POST", path, data=[], headers={"Content-Type": "text/plain"})[0]
                == 415
            )
            assert request(port, "POST", path, data=[])[0] == 400
        for invalid in ({"text": "\ud800"}, {"text": 12}, {"text": "Hi", "other": 1}):
            assert request(port, "POST", "/api/clean", data=invalid)[0] == 400
        headers = {"Origin": f"http://127.0.0.1:{port}", "Sec-Fetch-Site": "same-origin"}
        assert (
            request(port, "POST", "/api/clean", data={"text": "Entwurf"}, headers=headers)[0] == 200
        )
        assert (
            request(port, "POST", "/api/clean", headers={"Content-Length": "270000"}, raw=b"")[0]
            == 413
        )
        monkeypatch.setattr(editor_server.upstream, "MAX_INPUT_BYTES", 5)
        file = {"file": base64.b64encode(b"Entwurf").decode(), "name": "bericht.txt"}
        for path, body in (("/inspect", file), ("/clean/batch", {"files": [file]})):
            assert request(port, "POST", path, data=body)[0] == 413


def test_only_allowlisted_static_assets_served(monkeypatch, tmp_path):
    monkeypatch.setattr(editor_server, "ASSETS", tmp_path)
    monkeypatch.setattr(editor_server.upstream, "API_KEY", "")
    for name in [name for name, _ in editor_server.FILES.values()] + ["hidden.txt"]:
        (tmp_path / name).write_text(name, encoding="utf-8")
    with editor() as port:
        for path, (name, content_type) in editor_server.FILES.items():
            status, body, headers = request(port, "GET", path)
            assert (status, body) == (200, name.encode())
            assert headers["Content-Type"] == content_type
            assert headers["Cache-Control"] == "no-store"
            assert "frame-ancestors 'none'" in headers["Content-Security-Policy"]
            assert request(port, "HEAD", path)[:2] == (200, b"")
        for path in ("/hidden.txt", "/index.html", "/api/config"):
            assert request(port, "GET", path)[0] == 404
        for path in ("/api/write", "/api/translate"):
            assert request(port, "POST", path, data={"text": "Hallo"})[0] == 404
