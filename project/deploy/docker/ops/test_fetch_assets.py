import gzip
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
import zipfile


MODULE_PATH = Path(__file__).with_name("fetch-assets.py")
SPEC = importlib.util.spec_from_file_location("fetch_assets", MODULE_PATH)
fetch = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(fetch)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def make_zip(entries):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, body in entries.items():
            archive.writestr(name, body)
    return data.getvalue()


class PublishedAssetsTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.cache = self.root / "parts"
        self.cache.mkdir()
        self.generated = self.root / "generated"
        self.world = b'{"contentHash":"source"}'
        self.cleanup = b"map cleanup"
        self.detail = b"detail manifest"
        self.lod_hash = sha(b"source\nsnow-cleanup\n" + self.cleanup)
        self.files = {f"generated/{name}": b"asset" for name in fetch.REQUIRED if not name.startswith("lod/")}
        self.files.update({
            "generated/world/world.json": self.world,
            "generated/world/snow-cleanup.json": self.cleanup,
            "generated/full-world/manifest.json": self.detail,
            "generated/lod/manifest.json": b"old LOD",
            "state/private.sqlite": b"excluded",
            "runtime/node.exe": b"excluded",
        })

    def install(self):
        combined = make_zip(self.files)
        split = len(combined) // 2
        parts = (combined[:split], combined[split:])
        alpha = tuple(self.save(f"alpha.{index}", data) for index, data in enumerate(parts))
        lod = make_zip({
            "generated/lod/manifest.json": json.dumps({"contentHash": self.lod_hash, "maxDistance": 32, "regions": [[-1, 0]]}),
            "generated/lod/-1.0.bin.gz": gzip.compress(b"tile"),
            "generated/lod/-1.0.outer.bin.gz": gzip.compress(b"outer"),
        })
        overlay = self.save("build35.zip", make_zip({
            "assets/lod.zip": lod,
            "assets/solo-download.json": b"solo index",
            f"assets/solo-world.{sha(self.world)}.json.gz": gzip.compress(self.world),
        }))
        with patch.multiple(fetch, ALPHA_PARTS=alpha, BUILD35=overlay, LOD_DIGEST=sha(lod),
                            WORLD_DIGEST=sha(self.world), DETAIL_DIGEST=sha(self.detail),
                            WORLD_HASH=self.lod_hash):
            fetch.install(self.generated, self.cache, offline=True)

    def save(self, name, data):
        (self.cache / name).write_bytes(data)
        return name, len(data), sha(data)

    def test_installs_split_files_and_publishes_overlay(self):
        self.install()
        self.assertEqual((self.generated / "world/world.json").read_bytes(), self.world)
        self.assertEqual((self.generated / "lod/-1.0.bin").read_bytes(), b"tile")
        self.assertEqual((self.generated / "lod/-1.0.outer.bin").read_bytes(), b"outer")
        self.assertEqual((self.generated / "solo-download.json").read_bytes(), b"solo index")
        self.assertFalse((self.generated / "state").exists())
        self.assertFalse((self.generated / "runtime").exists())
        with self.assertRaisesRegex(ValueError, "Choose an absent destination"):
            self.install()

    def test_failed_install_keeps_generated_absent(self):
        self.files["generated/world/../../escape"] = b"escape"
        with self.assertRaisesRegex(ValueError, "Unexpected ZIP path"):
            self.install()
        self.assertFalse(self.generated.exists())
        self.assertFalse((self.root / "escape").exists())

    def test_rejects_archive_file_links(self):
        entry = zipfile.ZipInfo("generated/world/link")
        entry.create_system = 3
        entry.external_attr = (stat.S_IFLNK | 0o777) << 16
        self.files[entry] = b"../../private"
        with self.assertRaisesRegex(ValueError, "regular ZIP entry"):
            self.install()
        self.assertFalse(self.generated.exists())

    def test_rejects_unverified_release_input(self):
        (self.cache / "asset.zip").write_bytes(b"evil")
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            fetch.download(self.cache, "release", ("asset.zip", 4, sha(b"good")), offline=True)


if __name__ == "__main__":
    unittest.main()
