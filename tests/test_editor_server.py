"""Loopback HTTP contract, local Unicode cleanup and mocked DeepL transport."""

from __future__ import annotations

import http.client
import json
import sys
import threading
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import Mock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "service" / "scripts"))
import editor_server


@contextmanager
def editor(key=""):
    with editor_server.EditorServer(0, key) as server:
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        try:
            yield server.server_port
        finally:
            server.shutdown()
            thread.join()


def request(port, method, path, *, data=None, headers=None, raw=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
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


@pytest.fixture
def provider(monkeypatch):
    # Every test which submits to a cloud path uses this mock. No API credentials are loaded.
    client = Mock()
    monkeypatch.setattr(editor_server.http.client, "HTTPSConnection", client)
    return client


@pytest.mark.parametrize(
    ("key", "expected"),
    [
        ("", {"translate": False, "write": False}),
        ("example:fx", {"translate": True, "write": False}),
        ("example-pro", {"translate": True, "write": True}),
    ],
)
def test_config_reports_flags_only_and_never_probes_an_account(key, expected, provider):
    with editor(key) as port:
        status, data, headers = request(port, "GET", "/api/config")
    assert status == 200 and data == expected
    assert headers["Cache-Control"] == "no-store"
    provider.assert_not_called()


def test_clean_is_local_with_occurrence_counts_and_upstream_preservation(provider):
    passage = "👩‍💻 Mar\u200bket\u200bing\u00a0brief\nمی‌روم"
    with editor("configured") as port:
        status, result, _ = request(port, "POST", "/api/clean", data={"text": passage})
        assert status == 200
        assert result["text"] == "👩‍💻 Marketing brief\nمی‌روم"
        assert result["changes"] == 3
        assert list(result["summary"]["removed"].values()) == [2]
        assert list(result["summary"]["replaced"].values()) == [1]
        assert request(port, "POST", "/api/clean", data={"text": result["text"]})[1]["changes"] == 0
    provider.assert_not_called()


@pytest.mark.parametrize(
    ("route", "key", "options", "remote_path", "remote_args", "expected"),
    [
        (
            "translate",
            "example:fx",
            {"source": "auto", "target": "de", "context": " \t\n"},
            "/v2/translate",
            {"target_lang": "DE"},
            {"text": "Result", "detected": "EN"},
        ),
        (
            "translate",
            "example-pro",
            {"target": "DE", "context": "The bank is reviewing the café’s loan application."},
            "/v2/translate",
            {"target_lang": "DE", "context": "The bank is reviewing the café’s loan application."},
            {"text": "Result", "detected": "EN"},
        ),
        (
            "translate",
            "example-pro",
            {"source": "DE", "target": "en-GB"},
            "/v2/translate",
            {"source_lang": "DE", "target_lang": "EN-GB"},
            {"text": "Result", "detected": "EN"},
        ),
        ("write", "example-pro", {}, "/v2/write/correct", {}, {"text": "Result"}),
        (
            "write",
            "example-pro",
            {"style": "correct", "language": "en-US"},
            "/v2/write/correct",
            {"target_lang": "en-US"},
            {"text": "Result"},
        ),
        (
            "write",
            "example-pro",
            {"style": "default", "language": "de"},
            "/v2/write/rephrase",
            {"target_lang": "de"},
            {"text": "Result"},
        ),
        (
            "write",
            "example-pro",
            {"style": "business", "language": "en-GB"},
            "/v2/write/rephrase",
            {"target_lang": "en-GB", "writing_style": "business"},
            {"text": "Result"},
        ),
        (
            "write",
            "example-pro",
            {"style": "simple", "language": "auto"},
            "/v2/write/rephrase",
            {"writing_style": "prefer_simple"},
            {"text": "Result"},
        ),
    ],
)
def test_explicit_provider_submit(
    route, key, options, remote_path, remote_args, expected, provider
):
    reply = provider.return_value.getresponse.return_value
    reply.status = 200
    kind = "translations" if route == "translate" else "improvements"
    reply.read.return_value = json.dumps(
        {kind: [{"text": "Result", "detected_source_language": "EN"}]}
    ).encode()
    with editor(key) as port:
        result = request(
            port, "POST", "/api/" + route, data={"text": "My typed çontent.", **options}
        )
    assert result[:2] == (200, expected)
    host = "api-free.deepl.com" if key.endswith(":fx") else "api.deepl.com"
    provider.assert_called_once_with(host, timeout=25)
    args, kwargs = provider.return_value.request.call_args
    assert args == ("POST", remote_path)
    assert json.loads(kwargs["body"]) == {"text": ["My typed çontent."], **remote_args}
    assert kwargs["headers"]["Authorization"] == f"DeepL-Auth-Key {key}"
    provider.return_value.close.assert_called_once()


@pytest.mark.parametrize(
    ("route", "key", "options", "status"),
    [
        ("write", "", {}, 503),
        ("translate", "", {"target": "DE"}, 503),
        ("write", "example:fx", {}, 403),
        ("write", "configured", {"style": "surprise"}, 400),
        ("translate", "configured", {"source": [], "target": "DE"}, 400),
        ("translate", "configured", {"target": "DE", "context": None}, 400),
        ("translate", "configured", {"target": "DE", "context": ["sentence"]}, 400),
        ("translate", "configured", {"target": "DE", "context": "\ud800"}, 400),
        ("write", "configured", {"context": "not used here"}, 400),
        ("clean", "", {"context": "not used here"}, 400),
        ("translate", "configured", {"target": "xx"}, 400),
        ("write", "configured", {"language": "xx"}, 400),
        ("write", "configured", {"url": "unrecognized"}, 400),
    ],
)
def test_invalid_or_unconfigured_modes_do_not_call_provider(route, key, options, status, provider):
    with editor(key) as port:
        result = request(
            port, "POST", "/api/" + route, data={"text": "My typed content.", **options}
        )
    assert result[0] == status and set(result[1]) == {"error"}
    provider.assert_not_called()


@pytest.mark.parametrize(
    ("status", "local_status", "message"),
    [
        (403, 403, "permissions"),
        (429, 429, "too many requests"),
        (456, 429, "usage limit"),
        (503, 502, "unavailable"),
        (307, 502, "unavailable"),
    ],
)
def test_provider_errors_are_sanitized_and_never_retried(
    status, local_status, message, provider, capsys
):
    reply = provider.return_value.getresponse.return_value
    reply.status = status
    reply.read.return_value = b"example-pro PRIVATE CONTENT"
    with editor("example-pro") as port:
        code, result, _ = request(port, "POST", "/api/write", data={"text": "PRIVATE CONTENT"})
    assert code == local_status and message in result["error"]
    assert "PRIVATE CONTENT" not in result["error"] and "example-pro" not in result["error"]
    assert capsys.readouterr().err == ""
    provider.return_value.request.assert_called_once()
    provider.return_value.close.assert_called_once()


def test_invalid_provider_response_and_timeout(provider):
    reply = provider.return_value.getresponse.return_value
    reply.status = 200
    reply.read.return_value = b'{"improvements": []}'
    with editor("example-pro") as port:
        assert request(port, "POST", "/api/write", data={"text": "Hello"})[0] == 502
        provider.return_value.getresponse.side_effect = TimeoutError
        assert request(port, "POST", "/api/write", data={"text": "Hello"})[0] == 504


def test_headers_content_type_and_bounds_before_provider(provider):
    with editor("example-pro") as port:
        for headers in [
            {"Origin": "https://example.test"},
            {"Origin": "null"},
            {"Host": "example.test"},
            {"Sec-Fetch-Site": "cross-site"},
            {"Origin": f"http://localhost:{port}"},  # same machine, different origin
        ]:
            assert (
                request(port, "POST", "/api/write", data={"text": "Test"}, headers=headers)[0]
                == 403
            )
        assert (
            request(
                port,
                "POST",
                "/api/write",
                data={"text": "Test"},
                headers={"Content-Type": "text/plain"},
            )[0]
            == 415
        )
        assert request(port, "POST", "/api/write", raw=b"not a JSON object")[0] == 400
        assert request(port, "POST", "/api/write", data={"text": "\ud800"})[0] == 400
        assert request(port, "POST", "/api/write", data={"text": "é" * 5200})[0] == 413
        assert (
            request(
                port,
                "POST",
                "/api/translate",
                data={"text": "Bank", "target": "DE", "context": "a" * 131072},
            )[0]
            == 413
        )
        assert (
            request(port, "POST", "/api/translate", data={"text": "a" * 131072, "target": "DE"})[0]
            == 413
        )
        assert (
            request(port, "POST", "/api/clean", headers={"Content-Length": "270000"}, raw=b"")[0]
            == 413
        )
        allowed = {"Origin": f"http://127.0.0.1:{port}", "Sec-Fetch-Site": "same-origin"}
        assert (
            request(port, "POST", "/api/clean", data={"text": "Hello"}, headers=allowed)[0] == 200
        )
    provider.assert_not_called()


def test_only_allowlisted_static_assets_served(monkeypatch, tmp_path, provider):
    monkeypatch.setattr(editor_server, "ASSETS", tmp_path)
    for name in ("index.html", "editor.js", "editor.css", "favicon.svg", "hidden.txt"):
        (tmp_path / name).write_text(name, encoding="utf-8")
    with editor() as port:
        for path, (name, content_type) in editor_server.FILES.items():
            status, body, headers = request(port, "GET", path)
            assert (status, body) == (200, name.encode())
            assert headers["Content-Type"] == content_type
            assert "frame-ancestors 'none'" in headers["Content-Security-Policy"]
        for path in ("/hidden.txt", "/index.html", "/../hidden.txt", "/api/write"):
            assert request(port, "GET", path)[0] == 404
        assert request(port, "GET", "/api/config", headers={"Host": "example.test"})[0] == 403
    provider.assert_not_called()
