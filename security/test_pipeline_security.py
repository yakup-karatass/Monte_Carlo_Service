"""Security review (docs/SECURITY_REVIEW.md): the offline data pipeline's download and zip handling.

Run from the repo root:  python -m pytest security/test_pipeline_security.py -q
No network access: every test works on in-memory bytes or on the static source table.
"""

from __future__ import annotations

import hashlib
import io
import json
import re
import sys
import zipfile
from pathlib import Path
from urllib.parse import urlparse

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "data-pipeline"))

from mcdata import fetch  # noqa: E402
from mcdata.fetch import read_zip_csv  # noqa: E402
from mcdata.sources import (  # noqa: E402
    LICENSE_PAGES,
    PINNED_LICENSE_SHA256,
    PINNED_SHA256,
    PLAIN_HTTP_LICENSE_PAGES,
    PLAIN_HTTP_SOURCES,
    SOURCES,
)

# SEC-04 (fixed): sources with no working HTTPS URL are allowed over plain HTTP only with a pinned SHA-256.


def _zip(members: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in members.items():
            z.writestr(name, data)
    return buf.getvalue()


@pytest.mark.parametrize("key", sorted(SOURCES))
def test_sources_are_https_or_pinned_plain_http(key: str) -> None:
    scheme = urlparse(SOURCES[key]["url"]).scheme
    if key in PLAIN_HTTP_SOURCES:
        assert scheme == "http" and re.fullmatch(r"[0-9a-f]{64}", PINNED_SHA256[key])
    else:
        assert scheme == "https"


@pytest.mark.parametrize("key", sorted(SOURCES))
def test_every_raw_source_has_a_pinned_sha256(key: str) -> None:
    assert re.fullmatch(r"[0-9a-f]{64}", PINNED_SHA256.get(key, ""))


@pytest.mark.parametrize("name", sorted(LICENSE_PAGES))
def test_license_pages_are_https_or_pinned_plain_http(name: str) -> None:
    scheme = urlparse(LICENSE_PAGES[name]).scheme
    if name in PLAIN_HTTP_LICENSE_PAGES:
        assert scheme == "http" and re.fullmatch(r"[0-9a-f]{64}", PINNED_LICENSE_SHA256[name])
    else:
        assert scheme == "https"


def test_github_raw_urls_are_pinned_to_a_commit() -> None:
    urls = [s["url"] for s in SOURCES.values()] + list(LICENSE_PAGES.values())
    raw = [u for u in urls if urlparse(u).hostname == "raw.githubusercontent.com"]
    assert raw
    for u in raw:
        ref = urlparse(u).path.split("/")[3]
        assert re.fullmatch(r"[0-9a-f]{40}", ref), u


def test_https_to_http_redirect_is_refused() -> None:
    import urllib.request

    req = urllib.request.Request("https://example.org/a.csv")
    with pytest.raises(fetch.DowngradeError):
        fetch._NoDowngradeRedirect().redirect_request(req, None, 302, "Found", {}, "http://example.org/a.csv")
    ok = fetch._NoDowngradeRedirect().redirect_request(req, None, 302, "Found", {}, "https://example.org/b.csv")
    assert ok.full_url == "https://example.org/b.csv"


GOOD = b"good bytes"
PIN = hashlib.sha256(GOOD).hexdigest()


def _fake_get(responses: dict[str, bytes | Exception], calls: list[str]):
    def get(url: str) -> bytes:
        calls.append(url)
        r = responses[url]
        if isinstance(r, Exception):
            raise r
        return r
    return get


def test_plain_http_source_tries_https_first_then_accepts_pinned_bytes() -> None:
    calls: list[str] = []
    get = _fake_get({"https://h/x.zip": RuntimeError("404"), "http://h/x.zip": GOOD}, calls)
    assert fetch.download_pinned("k", "http://h/x.zip", PIN, True, get=get) == GOOD
    assert calls == ["https://h/x.zip", "http://h/x.zip"]


@pytest.mark.parametrize("accept_changed", [False, True])
def test_tampered_plain_http_bytes_are_rejected_even_with_accept_changed(accept_changed: bool) -> None:
    get = _fake_get({"https://h/x.zip": RuntimeError("404"), "http://h/x.zip": b"tampered"}, [])
    with pytest.raises(fetch.IntegrityError):
        fetch.download_pinned("k", "http://h/x.zip", PIN, True, accept_changed, get=get)


def test_plain_http_without_pin_or_permission_is_refused() -> None:
    get = _fake_get({"https://h/x.zip": RuntimeError("404"), "http://h/x.zip": GOOD}, [])
    with pytest.raises(fetch.IntegrityError):
        fetch.download_pinned("k", "http://h/x.zip", None, True, get=get)
    with pytest.raises(fetch.IntegrityError):
        fetch.download_pinned("k", "http://h/x.zip", PIN, False, get=get)


def test_changed_https_file_needs_explicit_acceptance() -> None:
    get = _fake_get({"https://h/x.csv": b"new month"}, [])
    with pytest.raises(fetch.IntegrityError):
        fetch.download_pinned("k", "https://h/x.csv", PIN, False, get=get)
    assert fetch.download_pinned("k", "https://h/x.csv", PIN, False, True, get=get) == b"new month"


def test_pins_match_the_raw_files_of_the_current_snapshots() -> None:
    log_file = Path(__file__).resolve().parents[1] / "data-pipeline" / "raw" / "2026-11-17-2" / "fetch_log.json"
    if not log_file.exists():
        pytest.skip("raw/2026-11-17-2 not present (raw files are not committed)")
    log = json.loads(log_file.read_text())
    assert {k: v["sha256"] for k, v in log["files"].items()} == PINNED_SHA256


@pytest.mark.parametrize(
    "member",
    ["../evil.csv", "/abs/evil.csv", "..\\evil.csv", "C:/evil.csv", "dir/../../evil.csv"],
)
def test_zip_slip_member_names_are_rejected(member: str) -> None:
    with pytest.raises(ValueError):
        read_zip_csv(_zip({member: b"x"}), "data.csv")


def test_extra_member_next_to_expected_one_is_rejected() -> None:
    with pytest.raises(ValueError):
        read_zip_csv(_zip({"data.csv": b"a", "../evil.csv": b"b"}), "data.csv")


def test_zip_bomb_is_rejected_without_inflating_it_fully() -> None:
    bomb = _zip({"data.csv": b"0" * 30_000_000})
    assert len(bomb) < 100_000
    with pytest.raises(ValueError):
        read_zip_csv(bomb, "data.csv", max_bytes=1_000_000)


def test_lying_size_header_is_still_capped() -> None:
    """A member whose central-directory size understates the real size is cut at max_bytes."""
    data = bytearray(_zip({"data.csv": b"1" * 2_000_000}))
    # Patch the uncompressed size in the central directory and the local header to 10 bytes.
    cd = data.rfind(b"PK\x01\x02")
    data[cd + 24 : cd + 28] = (10).to_bytes(4, "little")
    data[26 - 4 : 26] = (10).to_bytes(4, "little")
    with pytest.raises((ValueError, zipfile.BadZipFile)):
        read_zip_csv(bytes(data), "data.csv", max_bytes=1_000)


def test_not_a_zip_is_rejected() -> None:
    with pytest.raises(zipfile.BadZipFile):
        read_zip_csv(b"<html>captive portal</html>", "data.csv")
