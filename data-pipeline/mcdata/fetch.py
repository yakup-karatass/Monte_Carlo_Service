"""Step 1: download raw files and license pages, recording retrieval date and SHA-256."""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import time
import urllib.request
import zipfile
import io
from pathlib import Path
from urllib.parse import urlparse

from .sources import (
    LICENSE_PAGES,
    PINNED_LICENSE_SHA256,
    PINNED_SHA256,
    PLAIN_HTTP_LICENSE_PAGES,
    PLAIN_HTTP_SOURCES,
    SOURCES,
)


class DowngradeError(RuntimeError):
    """An HTTPS request was redirected to a non-HTTPS URL (SEC-04)."""


class IntegrityError(RuntimeError):
    """A download does not match its pinned SHA-256 (SEC-04)."""


class _NoDowngradeRedirect(urllib.request.HTTPRedirectHandler):
    """Follows redirects, except from https:// to anything that is not https://."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urlparse(req.full_url).scheme == "https" and urlparse(newurl).scheme != "https":
            raise DowngradeError(f"refusing redirect from {req.full_url} to non-HTTPS {newurl}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPENER = urllib.request.build_opener(_NoDowngradeRedirect())


def _get(url: str, attempts: int = 3) -> bytes:
    last: Exception | None = None
    for i in range(attempts):
        try:
            # Default urllib User-Agent on purpose: FRED drops connections from some custom agents.
            with _OPENER.open(url, timeout=60) as resp:
                if urlparse(url).scheme == "https" and urlparse(resp.geturl()).scheme != "https":
                    raise DowngradeError(f"{url} ended at non-HTTPS {resp.geturl()}")
                return resp.read()
        except DowngradeError:
            raise  # never retried, never fallen back from
        except Exception as e:  # network errors are retried, then re-raised
            last = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"download failed: {url}: {last}")


def https_first(url: str) -> list[str]:
    """For a plain-HTTP URL, try the HTTPS form first."""
    if urlparse(url).scheme == "http":
        return ["https://" + url[len("http://"):], url]
    return [url]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def download_pinned(key: str, url: str, pin: str | None, plain_http_allowed: bool,
                    accept_changed: bool = False, get=_get) -> bytes:
    """Downloads `url` and checks it against its pinned SHA-256 (SEC-04).

    - HTTPS is tried first for an http:// URL. Plain HTTP is used only for sources listed as having no
      working HTTPS URL, and only when a pin exists; its bytes must match the pin (no override).
    - An HTTPS download that differs from its pin raises IntegrityError unless `accept_changed`
      (the maintainer has reviewed the new file and will update the pin).
    """
    errors = []
    for candidate in https_first(url):
        scheme = urlparse(candidate).scheme
        if scheme != "https":
            if not plain_http_allowed:
                raise IntegrityError(f"{key}: no HTTPS download and plain HTTP is not allowed ({errors})")
            if pin is None:
                raise IntegrityError(f"{key}: plain-HTTP download needs a pinned SHA-256")
        try:
            data = get(candidate)
        except DowngradeError:
            raise
        except RuntimeError as e:
            errors.append(str(e))
            continue
        digest = sha256(data)
        if pin is not None and digest != pin:
            if scheme == "https" and accept_changed:
                print(f"CHANGED {key}: sha256 {digest} (pin was {pin}); review it, then update PINNED_SHA256")
                return data
            raise IntegrityError(
                f"{key}: sha256 {digest} does not match the pin {pin} ({candidate})"
                + ("" if scheme == "https" else "; plain-HTTP files are never accepted unpinned")
            )
        return data
    raise RuntimeError(f"download failed: {key}: {errors}")


def raw_dir_for(raw_root: Path, today: str) -> Path:
    """raw/<date>/, or raw/<date>-2/, -3/... if that date was fetched before (raw files are kept
    so that older snapshots can be rebuilt byte for byte)."""
    out = raw_root / today
    n = 2
    while out.exists():
        out = raw_root / f"{today}-{n}"
        n += 1
    return out


def read_zip_csv(data: bytes, member: str, max_bytes: int = 20_000_000) -> str:
    """The one expected CSV inside a downloaded zip. Rejects extra members (path tricks) and
    members that inflate beyond `max_bytes` (zip bombs)."""
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = z.namelist()
        if names != [member]:
            raise ValueError(f"unexpected zip members {names!r}; expected [{member!r}]")
        info = z.getinfo(member)
        if info.file_size > max_bytes:
            raise ValueError(f"{member} is too large ({info.file_size} bytes)")
        with z.open(member) as f:
            body = f.read(max_bytes + 1)
        if len(body) > max_bytes:
            raise ValueError(f"{member} is too large")
    return body.decode("latin-1")


def fetch_all(raw_root: Path, licenses_dir: Path, today: str | None = None, accept_changed: bool = False) -> Path:
    today = today or dt.date.today().isoformat()
    # Download everything before creating the raw directory, so a failed integrity check leaves nothing.
    downloads = {
        key: download_pinned(key, src["url"], PINNED_SHA256.get(key), key in PLAIN_HTTP_SOURCES, accept_changed)
        for key, src in SOURCES.items()
    }
    out = raw_dir_for(raw_root, today)
    out.mkdir(parents=True)
    log = {"retrieved": today, "files": {}}
    for key, src in SOURCES.items():
        data = downloads[key]
        (out / src["file"]).write_bytes(data)
        log["files"][key] = {"url": src["url"], "file": src["file"], "sha256": sha256(data)}
        print(f"fetched {key}: {len(data)} bytes")
    licenses_dir.mkdir(parents=True, exist_ok=True)
    for name, url in LICENSE_PAGES.items():
        try:
            data = download_pinned(name, url, PINNED_LICENSE_SHA256.get(name), name in PLAIN_HTTP_LICENSE_PAGES,
                                   accept_changed=True)
        except IntegrityError as e:
            print(f"warning: license page {name} not updated: {e}")
            continue
        except RuntimeError as e:
            print(f"warning: could not save license page {name}: {e}")
            continue
        (licenses_dir / name).write_bytes(data)
        log.setdefault("licenses", {})[name] = {"url": url, "retrieved": today}
    (out / "fetch_log.json").write_text(json.dumps(log, indent=2))
    return out
