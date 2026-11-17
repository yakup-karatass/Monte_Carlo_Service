import hashlib
import json

import pytest

from mcdata import snapshot as sn


def _parts():
    months = ["2000-01", "2000-02"]
    assets = [
        {
            "id": "a",
            "label": "Asset A",
            "source": {"name": "S", "url": "u", "retrieved": "2026-11-17", "license": "L"},
            "transform": "t",
            "returns": [0.0123456789, -0.0001],
        }
    ]
    inflation = {"source": {"name": "C", "url": "u", "retrieved": "2026-11-17", "license": "L"}, "values": [0.001, 0.002]}
    return months, assets, inflation


def test_build_snapshot_rounds_and_names_by_content():
    months, assets, inflation = _parts()
    s = sn.build_snapshot(months, assets, inflation, "2026-11-17")
    assert s["assets"][0]["returns"][0] == 0.0123457
    assert s["period"] == {"start": "2000-01", "end": "2000-02"}
    assert s["snapshotId"].startswith("2026-11-17-") and len(s["snapshotId"]) == len("2026-11-17-") + 6
    assert s["createdAt"] == "2026-11-17T00:00:00Z"
    assert s["frequency"] == "monthly"


def test_snapshot_id_changes_with_data():
    months, assets, inflation = _parts()
    a = sn.build_snapshot(months, assets, inflation, "2026-11-17")
    assets[0]["returns"] = [0.02, 0.0]
    b = sn.build_snapshot(months, assets, inflation, "2026-11-17")
    assert a["snapshotId"] != b["snapshotId"]


def test_serialized_checksum_is_sha256_of_bytes_with_zeroed_checksum():
    months, assets, inflation = _parts()
    data, checksum = sn.serialize(sn.build_snapshot(months, assets, inflation, "2026-11-17"))
    text = data.decode("ascii")
    assert json.loads(text)["checksumSha256"] == checksum
    zeroed = text.replace(checksum, "0" * 64)
    assert hashlib.sha256(zeroed.encode("ascii")).hexdigest() == checksum
    assert sn.verify_checksum(data)


def test_verify_checksum_detects_tampering():
    months, assets, inflation = _parts()
    data, _ = sn.serialize(sn.build_snapshot(months, assets, inflation, "2026-11-17"))
    tampered = data.replace(b"0.0123457", b"0.0123458")
    assert not sn.verify_checksum(tampered)


def test_manifest_marks_new_entry_current_and_others_superseded():
    old = [{"snapshotId": "old", "file": "snapshot-old.json", "status": "current"}]
    new = {"snapshotId": "new", "file": "snapshot-new.json", "status": "current"}
    out = sn.update_manifest(old, new)
    assert [(e["snapshotId"], e["status"]) for e in out] == [("old", "superseded"), ("new", "current")]


def test_manifest_rebuild_of_same_snapshot_does_not_duplicate():
    entry = {"snapshotId": "same", "file": "snapshot-same.json", "status": "current"}
    out = sn.update_manifest([dict(entry)], dict(entry))
    assert len(out) == 1 and out[0]["status"] == "current"


def test_write_refuses_to_change_an_existing_snapshot(tmp_path):
    (tmp_path / "snapshot-x.json").write_bytes(b"original")
    with pytest.raises(FileExistsError):
        sn.write_immutable(tmp_path / "snapshot-x.json", b"different")
    sn.write_immutable(tmp_path / "snapshot-x.json", b"original")  # identical: no-op


def test_manifest_supersedes_only_the_same_lineage():
    old = [
        {"snapshotId": "a1", "file": "snapshot-a1.json", "status": "current"},
        {"snapshotId": "b1", "file": "snapshot-b1.json", "status": "current"},
    ]
    new = {"snapshotId": "a2", "file": "snapshot-a2.json", "status": "current"}
    out = sn.update_manifest(old, new, supersede={"a1"})
    assert [(e["snapshotId"], e["status"]) for e in out] == [("a1", "superseded"), ("b1", "current"), ("a2", "current")]


def test_lineage_of_unknown_snapshot_defaults_to_legacy():
    assert sn.lineage_of({"x": "long-history"}, "x") == "long-history"
    assert sn.lineage_of({}, "2026-11-17-1fbb07") == "default"
