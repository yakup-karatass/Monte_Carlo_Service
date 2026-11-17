import io
import zipfile

import pytest

from mcdata import fetch


def _zip(members):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in members.items():
            z.writestr(name, data)
    return buf.getvalue()


def test_read_single_csv_from_zip():
    assert fetch.read_zip_csv(_zip({"F.csv": b"a,b\n"}), "F.csv") == "a,b\n"


def test_zip_with_unexpected_members_is_rejected():
    with pytest.raises(ValueError, match="members"):
        fetch.read_zip_csv(_zip({"F.csv": b"a", "../evil.csv": b"b"}), "F.csv")


def test_zip_bomb_is_rejected():
    with pytest.raises(ValueError, match="too large"):
        fetch.read_zip_csv(_zip({"F.csv": b"0" * 2_000_000}), "F.csv", max_bytes=1_000_000)


def test_new_fetch_never_overwrites_an_existing_raw_directory(tmp_path):
    (tmp_path / "2026-11-17").mkdir()
    assert fetch.raw_dir_for(tmp_path, "2026-11-17").name == "2026-11-17-2"
    (tmp_path / "2026-11-17-2").mkdir()
    assert fetch.raw_dir_for(tmp_path, "2026-11-17").name == "2026-11-17-3"
    assert fetch.raw_dir_for(tmp_path, "2026-11-18").name == "2026-11-18"
