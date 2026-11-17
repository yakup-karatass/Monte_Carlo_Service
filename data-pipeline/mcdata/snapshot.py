"""Snapshot assembly, serialisation, checksum and manifest handling.

Checksum rule (mirrored by app/src/data/index.ts):
    checksumSha256 = SHA-256 of the snapshot file's exact bytes, with the
    checksum's own 64 hex characters replaced by 64 '0' characters.
The file is pure ASCII (ensure_ascii) so text and bytes hash the same in
the browser.
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import List, Optional

from .transform import round_sig

ZERO = "0" * 64
_CHECKSUM_RE = re.compile(rb'"checksumSha256":"([0-9a-f]{64})"')


def build_snapshot(months: List[str], assets: List[dict], inflation: Optional[dict], created_date: str) -> dict:
    rounded = [dict(a, returns=[round_sig(v) for v in a["returns"]]) for a in assets]
    infl = None if inflation is None else dict(inflation, values=[round_sig(v) for v in inflation["values"]])
    content = {"months": months, "assets": rounded, "inflation": infl}
    digest = hashlib.sha256(json.dumps(content, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    snap = {
        "snapshotId": f"{created_date}-{digest[:6]}",
        "createdAt": f"{created_date}T00:00:00Z",
        "frequency": "monthly",
        "period": {"start": months[0], "end": months[-1]},
        "months": months,
        "assets": rounded,
    }
    if infl is not None:
        snap["inflation"] = infl
    snap["checksumSha256"] = ZERO
    return snap


def _dump(snap: dict) -> bytes:
    return (json.dumps(snap, ensure_ascii=True, separators=(",", ":")) + "\n").encode("ascii")


def serialize(snap: dict) -> tuple[bytes, str]:
    body = _dump(dict(snap, checksumSha256=ZERO))
    checksum = hashlib.sha256(body).hexdigest()
    return body.replace(f'"checksumSha256":"{ZERO}"'.encode(), f'"checksumSha256":"{checksum}"'.encode()), checksum


def verify_checksum(data: bytes) -> bool:
    found = _CHECKSUM_RE.findall(data)
    if len(found) != 1:
        return False
    stated = found[0].decode()
    zeroed = data.replace(f'"checksumSha256":"{stated}"'.encode(), f'"checksumSha256":"{ZERO}"'.encode())
    return hashlib.sha256(zeroed).hexdigest() == stated


def update_manifest(manifest: List[dict], entry: dict, supersede: Optional[set] = None) -> List[dict]:
    """Add `entry` as current. Entries whose id is in `supersede` (default: all others) become
    superseded; the rest keep their status (several lineages can each have a current snapshot)."""
    out = []
    for e in manifest:
        if e["snapshotId"] == entry["snapshotId"]:
            continue
        out.append(dict(e, status="superseded") if supersede is None or e["snapshotId"] in supersede else dict(e))
    out.append(dict(entry, status="current"))
    return out


LEGACY_LINEAGE = "default"


def lineage_of(lineages: dict, snapshot_id: str) -> str:
    """Pipeline-side lineage of a snapshot (data-pipeline/lineage.json); snapshots built before
    lineages existed belong to the default lineage."""
    return lineages.get(snapshot_id, LEGACY_LINEAGE)


def write_immutable(path: Path, data: bytes) -> None:
    """Snapshots are immutable: never overwrite a file with different content."""
    if path.exists():
        if path.read_bytes() != data:
            raise FileExistsError(f"{path.name} exists with different content; snapshots are immutable")
        return
    path.write_bytes(data)
