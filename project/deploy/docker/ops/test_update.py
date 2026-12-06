import hashlib
import json
from pathlib import Path
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile, ZipInfo

import update


class ComposeFixture:
    def __init__(self, root, fail_probe=False, fail_live=False):
        self.root = root
        self.fail_probe = fail_probe
        self.fail_live = fail_live
        self.events = []

    def stop(self):
        self.events.append("stop")

    def remove_probe(self, name):
        assert name.startswith("honeymoon-probe-")

    def probe(self, app, data, build, name):
        assert (app / "client/index.html").read_bytes() == b"new application"
        self.events.append(("probe", build))
        (data / "position").write_text("probe only")
        if self.fail_probe:
            raise update.InstallError("candidate crashed")

    def start(self):
        build = update.current_version(self.root)[1]
        self.events.append(("start", build))
        if build == 44 and self.fail_live:
            (self.root / "data/position").write_text("failed candidate position")

    def wait(self, build):
        self.events.append(("wait", build))
        if build == 44 and self.fail_live:
            raise update.InstallError("production failed to start")


class PatchTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.files = {name: b"content of " + name.encode("ascii") for name in update.REQUIRED}
        self.files["client/index.html"] = b"new application"
        self.files["world/geometry.mjs"] = b"export {}"
        old = self.root / "versions/build43"
        old.mkdir(parents=True)
        for name in update.ROOT_FILES:
            (old / name).write_bytes(self.files[name])
        (self.root / "current").symlink_to("versions/build43")
        (self.root / "data").mkdir()
        (self.root / "data/position").write_text("original position")
        (self.root / "ops").mkdir()
        self.private_key = self.root / "signing.pem"
        self.openssl("genpkey", "-algorithm", "ED25519", "-out", str(self.private_key))
        self.openssl("pkey", "-in", str(self.private_key), "-pubout", "-out",
                     str(self.root / "ops/update-public.pem"))

    def openssl(self, *args):
        return subprocess.run(["openssl", *args], cwd=self.root, check=True, capture_output=True)

    def make_patch(self, build=44, *, filename="test.hmp", tamper=None, extra=None, bad_signature=False):
        manifest = self.root / "manifest.json"
        signature = self.root / "manifest.sig"
        manifest.write_text(json.dumps({
            "format": 1,
            "build": build,
            "files": {name: hashlib.sha256(data).hexdigest() for name, data in self.files.items()},
        }), encoding="utf-8")
        self.openssl("pkeyutl", "-sign", "-inkey", str(self.private_key), "-rawin", "-in",
                     str(manifest), "-out", str(signature))
        package = self.root / filename
        with ZipFile(package, "w") as archive:
            archive.write(manifest, "manifest.json")
            archive.writestr("manifest.sig", b"x" * 64 if bad_signature else signature.read_bytes())
            for name, data in self.files.items():
                archive.writestr("runtime/" + name, b"tampered" if name == tamper else data)
            if extra:
                archive.writestr(extra, "")
        return package

    def installed(self, build):
        self.assertEqual(update.current_version(self.root)[1], build)
        self.assertEqual((self.root / "data/position").read_text(), "original position")

    def test_signed_patch_backs_up_data_and_recreates(self):
        docker = ComposeFixture(self.root)
        update.install(self.root, self.make_patch(), docker)
        self.installed(44)
        self.assertEqual(docker.events, ["stop", ("probe", 44), ("start", 44), ("wait", 44)])
        [backup] = (self.root / "update-backups").iterdir()
        self.assertTrue((backup / "data/position").is_file())
        self.assertFalse((backup / "probe-data").exists())

    def test_failed_probe_recovers_original_without_touching_live_data(self):
        docker = ComposeFixture(self.root, fail_probe=True)
        with self.assertRaisesRegex(update.InstallError, "Build 43 recovered"):
            update.install(self.root, self.make_patch(), docker)
        self.installed(43)
        self.assertEqual(docker.events, ["stop", ("probe", 44), ("start", 43), ("wait", 43)])

    def test_failed_live_start_restores_original_and_preserves_failed_data(self):
        docker = ComposeFixture(self.root, fail_live=True)
        with self.assertRaisesRegex(update.InstallError, "Build 43 recovered"):
            update.install(self.root, self.make_patch(), docker)
        self.installed(43)
        [backup] = (self.root / "update-backups").iterdir()
        self.assertEqual((backup / "failed-data/position").read_text(), "failed candidate position")
        self.assertTrue((backup / "failed-runtime/client/index.html").is_file())

    def test_unsigned_tampered_stale_link_and_traversal_do_not_stop_service(self):
        symlink = ZipInfo("runtime/client/link")
        symlink.create_system = 3
        symlink.external_attr = (stat.S_IFLNK | 0o777) << 16
        cases = [
            ({"bad_signature": True}, "signature"),
            ({"tamper": "client/index.html"}, "SHA-256"),
            ({"build": 43}, "not newer"),
            ({"extra": "runtime/../../escaped"}, "signed manifest"),
            ({"extra": symlink}, "link"),
        ]
        for arguments, reason in cases:
            with self.subTest(reason=reason):
                docker = ComposeFixture(self.root)
                with self.assertRaisesRegex(update.RejectedPatch, reason):
                    update.install(self.root, self.make_patch(**arguments), docker)
                self.assertEqual(docker.events, [])
                self.installed(43)

    def test_signed_dependency_change_is_rejected_before_shutdown(self):
        docker = ComposeFixture(self.root)
        self.files["package-lock.json"] = b"new dependency build"
        with self.assertRaisesRegex(update.RejectedPatch, "dependency files changed"):
            update.install(self.root, self.make_patch(), docker)
        self.assertEqual(docker.events, [])

    def test_scan_leaves_partial_upload_and_files_successful_result(self):
        (self.root / "updates").mkdir()
        (self.root / "updates/upload.hmp.part").write_bytes(b"not complete")
        self.make_patch(filename="updates/upload.hmp")
        docker = ComposeFixture(self.root)
        with patch.object(update, "Docker", return_value=docker):
            self.assertEqual(update.scan(self.root), 0)
        self.assertTrue((self.root / "updates/upload.hmp.part").is_file())
        [applied] = (self.root / "update-results/applied").iterdir()
        self.assertTrue(applied.name.endswith("-upload.hmp"))
        self.installed(44)

    def test_parallel_update_cannot_lock(self):
        with update.update_lock(self.root):
            with self.assertRaises(BlockingIOError), update.update_lock(self.root):
                self.fail("second updater obtained the lock")

    def queued_interruption(self):
        backup = self.root / "update-backups/build43-to-44-interrupted"
        backup.mkdir(parents=True)
        update.record_pending(self.root, {"old": "versions/build43", "next": "versions/build44",
                                          "backup": backup.name, "probe": "honeymoon-probe-aabbccddeeff"})
        return backup

    def test_interruption_after_stop_resumes_old_runtime(self):
        self.queued_interruption()
        docker = ComposeFixture(self.root)
        update.recover(self.root, docker)
        self.installed(43)
        self.assertEqual(docker.events, [("start", 43), ("wait", 43)])
        self.assertFalse((self.root / update.PENDING).exists())

    def test_interruption_after_live_release_keeps_healthy_version(self):
        self.queued_interruption()
        (self.root / "versions/build44").mkdir()
        update.set_current(self.root, "versions/build44")
        (self.root / "data/position").write_text("new position")
        docker = ComposeFixture(self.root)
        update.recover(self.root, docker)
        self.assertEqual(update.current_version(self.root)[1], 44)
        self.assertEqual((self.root / "data/position").read_text(), "new position")
        self.assertEqual(docker.events, [("wait", 44)])
        self.assertFalse((self.root / update.PENDING).exists())


if __name__ == "__main__":
    unittest.main()
