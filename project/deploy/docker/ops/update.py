#!/usr/bin/env python3
"""Install a signed Honeymoon runtime patch on the Docker host."""

import argparse
from contextlib import contextmanager
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import stat
import subprocess
import tempfile
import time
from uuid import uuid4
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile
from zlib import error as InvalidDeflate


MAX_ARCHIVE = 512 * 1024**2
MAX_EXPANDED = 1024**3
MAX_MANIFEST = 2 * 1024**2
MAX_FILE = 256 * 1024**2
MAX_ENTRIES = 8000
SERVICES = ("client", "server", "world")
ROOT_FILES = ("package.json", "package-lock.json")
DEPLOY_FILES = ("deploy/docker/run.mjs", "deploy/docker/admin.mjs")
REQUIRED = {"client/index.html", "server/index.mjs", *ROOT_FILES, *DEPLOY_FILES}
VERSION_PATH = r"versions/build([1-9][0-9]{0,5})"
PENDING = ".update-pending.json"
PROBE_SCRIPT = """
const expected = Number(process.argv[1]);
fetch('http://127.0.0.1:4173/api/build', {signal: AbortSignal.timeout(2000)})
  .then(async response => process.exitCode = Number(!response.ok ||
    (await response.json()).build !== expected))
  .catch(() => process.exitCode = 1);
"""


class RejectedPatch(ValueError):
    pass


class InstallError(RuntimeError):
    pass


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise RejectedPatch("Duplicate manifest key")
        result[key] = value
    return result


def allowed_path(name):
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9._/-]{1,240}", name):
        return False
    parts = name.split("/")
    if any(not part or part.startswith(".") for part in parts):
        return False
    return name in ROOT_FILES or name in DEPLOY_FILES or len(parts) > 1 and parts[0] in SERVICES


def verify_signature(key, manifest, signature):
    with tempfile.TemporaryDirectory(prefix="honeymoon-signature-") as temporary:
        manifest_path = Path(temporary) / "manifest.json"
        signature_path = Path(temporary) / "manifest.sig"
        manifest_path.write_bytes(manifest)
        signature_path.write_bytes(signature)
        verification = subprocess.run(
            ["openssl", "pkeyutl", "-verify", "-pubin", "-inkey", str(key), "-rawin",
             "-in", str(manifest_path), "-sigfile", str(signature_path)],
            timeout=15, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        if verification.returncode != 0:
            raise RejectedPatch("Patch signature does not match the installed release key")


def read_manifest(archive, infos, key):
    manifest_info = infos.get("manifest.json")
    signature_info = infos.get("manifest.sig")
    if not manifest_info or not signature_info or manifest_info.file_size > MAX_MANIFEST or signature_info.file_size != 64:
        raise RejectedPatch("Invalid signature or manifest entry")
    manifest_bytes = archive.read(manifest_info)
    verify_signature(key, manifest_bytes, archive.read(signature_info))
    manifest = json.loads(manifest_bytes.decode("utf-8"), object_pairs_hook=unique_fields)
    if (not isinstance(manifest, dict) or set(manifest) != {"format", "build", "files"}
            or type(manifest["format"]) is not int or manifest["format"] != 1
            or type(manifest["build"]) is not int or not 1 <= manifest["build"] <= 999999):
        raise RejectedPatch("Unsupported patch manifest")
    files = manifest["files"]
    if not isinstance(files, dict) or not REQUIRED <= set(files):
        raise RejectedPatch("Patch lacks required runtime files")
    if any(not allowed_path(name) or not isinstance(digest, str)
           or not re.fullmatch(r"[0-9a-f]{64}", digest) for name, digest in files.items()):
        raise RejectedPatch("Invalid runtime path or SHA-256")
    if set(infos) != {"manifest.json", "manifest.sig", *("runtime/" + name for name in files)}:
        raise RejectedPatch("ZIP content does not match its signed manifest")
    return manifest


def extract_patch(path, key, destination, installed_build):
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        handle = os.fdopen(descriptor, "rb")
    except BaseException:
        os.close(descriptor)
        raise
    with handle:
        attributes = os.fstat(handle.fileno())
        if not stat.S_ISREG(attributes.st_mode) or attributes.st_size > MAX_ARCHIVE:
            raise RejectedPatch("Patch must be a regular ZIP file within the size limit")
        with ZipFile(handle) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_ENTRIES or sum(entry.file_size for entry in entries) > MAX_EXPANDED:
                raise RejectedPatch("Patch exceeds unpacked size or file-count limits")
            infos = {}
            for entry in entries:
                kind = stat.S_IFMT(entry.external_attr >> 16)
                if (entry.filename != entry.orig_filename or entry.is_dir() or kind not in (0, stat.S_IFREG)
                        or entry.flag_bits & 1 or entry.file_size > MAX_FILE
                        or entry.compress_type not in (ZIP_STORED, ZIP_DEFLATED) or entry.filename in infos):
                    raise RejectedPatch("ZIP contains a link, duplicate, or unsupported entry")
                infos[entry.filename] = entry
            manifest = read_manifest(archive, infos, key)
            if manifest["build"] <= installed_build:
                raise RejectedPatch(f"Build {manifest['build']} is not newer than {installed_build}")
            for name, expected in manifest["files"].items():
                output = destination / name
                output.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
                digest = hashlib.sha256()
                with archive.open(infos["runtime/" + name]) as source, output.open("xb") as target:
                    for chunk in iter(lambda: source.read(1024 * 1024), b""):
                        digest.update(chunk)
                        target.write(chunk)
                if digest.hexdigest() != expected:
                    raise RejectedPatch(f"Invalid SHA-256 for {name}")
                output.chmod(0o644)
            return manifest["build"]


def plain_directory(path, mode=0o700):
    path.mkdir(mode=mode, exist_ok=True)
    if path.is_symlink() or not path.is_dir():
        raise InstallError(f"Expected a regular directory: {path.name}")
    return path


def current_version(root):
    target = os.readlink(root / "current")
    found = re.fullmatch(VERSION_PATH, target)
    if not found or (root / target).is_symlink() or not (root / target).is_dir():
        raise InstallError("current must point to a local versions/buildN directory")
    return target, int(found.group(1))


def set_current(root, target):
    temporary = root / (".next-version-" + uuid4().hex)
    temporary.symlink_to(target, target_is_directory=True)
    try:
        os.replace(temporary, root / "current")
    finally:
        temporary.unlink(missing_ok=True)


class Docker:
    def __init__(self, root):
        self.root = root

    def run(self, args, *, app=None, data=None, check=True, timeout=120, quiet=False):
        env = dict(os.environ, HNM_APP_DIR=str(app or self.root / "current"),
                   HNM_DATA_DIR=str(data or self.root / "data"))
        output = subprocess.DEVNULL if quiet else None
        return subprocess.run(args, cwd=self.root, env=env, check=check, timeout=timeout,
                              stdout=output, stderr=output)

    def compose(self, *args, **kwargs):
        return self.run(["docker", "compose", *args], **kwargs)

    def wait(self, build, probe=None):
        prefix = ["docker", "exec", probe] if probe else ["docker", "compose", "exec", "-T", "game"]
        deadline = time.monotonic() + 75
        while time.monotonic() < deadline:
            try:
                result = self.run([*prefix, "node", "-e", PROBE_SCRIPT, str(build)],
                                  check=False, timeout=10, quiet=True)
                if result.returncode == 0:
                    return
            except subprocess.TimeoutExpired:
                pass
            time.sleep(2)
        raise InstallError(f"Build {build} did not become ready")

    def stop(self):
        self.compose("stop", "game")

    def start(self):
        self.compose("up", "-d", "--force-recreate", "--no-deps", "--no-build", "game")

    def remove_probe(self, name):
        self.run(["docker", "rm", "-f", name], check=False, timeout=30, quiet=True)

    def probe(self, app, data, build, name):
        try:
            self.compose("run", "--no-deps", "--detach", "--name", name, "game", app=app, data=data)
            self.wait(build, probe=name)
        finally:
            self.remove_probe(name)


def copy_data(source, destination):
    subprocess.run(["cp", "-a", "--reflink=auto", "--", str(source), str(destination)], check=True)


def restore_data(data, backup):
    replacement = backup / "restored-data"
    failed_data = backup / "failed-data"
    if failed_data.exists():
        if not data.exists():
            replacement.rename(data)
        return
    if not replacement.exists():
        with tempfile.TemporaryDirectory(prefix=".restore-", dir=backup) as temporary:
            source = Path(temporary) / "data"
            copy_data(backup / "data", source)
            source.rename(replacement)
    data.rename(failed_data)
    try:
        replacement.rename(data)
    except BaseException:
        failed_data.rename(data)
        raise


def record_pending(root, job):
    with tempfile.NamedTemporaryFile("w", prefix=".pending-", dir=root, delete=False) as handle:
        pending = Path(handle.name)
        json.dump(job, handle)
        handle.flush()
        os.fsync(handle.fileno())
    try:
        pending.replace(root / PENDING)
    finally:
        pending.unlink(missing_ok=True)


def recover(root, docker, force_rollback=False):
    pending = root / PENDING
    if not pending.exists():
        return
    job = json.loads(pending.read_text(encoding="utf-8"))
    if not isinstance(job, dict) or not all(isinstance(job.get(key), str) for key in ("old", "next", "probe", "backup")):
        raise InstallError("Unhandled update journal; inspect .update-pending.json")
    old = re.fullmatch(VERSION_PATH, job["old"])
    new = re.fullmatch(VERSION_PATH, job["next"])
    if (not old or not new or not re.fullmatch(r"build[1-9][0-9]*-to-[1-9][0-9]*-[a-zA-Z0-9_-]+", job["backup"])
            or not re.fullmatch(r"honeymoon-probe-[0-9a-f]{12}", job["probe"])):
        raise InstallError("Unhandled update journal; inspect .update-pending.json")
    target, _ = current_version(root)
    if target not in (job["old"], job["next"]):
        raise InstallError("Installed version does not match pending update")
    backup = root / "update-backups" / job["backup"]
    if backup.is_symlink() or not backup.is_dir():
        raise InstallError("Pending update backup directory is missing")
    docker.remove_probe(job["probe"])
    if target == job["next"]:
        if not (force_rollback or job.get("rollback")):
            try:
                docker.wait(int(new.group(1)))
            except InstallError:
                pass
            else:
                pending.unlink()
                return
        record_pending(root, {**job, "rollback": True})
        docker.stop()
        restore_data(root / "data", backup)
        set_current(root, job["old"])
    next_runtime = root / job["next"]
    if next_runtime.exists():
        next_runtime.rename(backup / "failed-runtime")
    docker.start()
    docker.wait(int(old.group(1)))
    pending.unlink()


def install(root, patch, docker):
    versions = plain_directory(root / "versions", 0o755)
    data = root / "data"
    if data.is_symlink() or not data.is_dir():
        raise InstallError("Expected an existing ./data directory")
    old_target, old_build = current_version(root)
    key = root / "ops" / "update-public.pem"
    with tempfile.TemporaryDirectory(prefix=".patch-", dir=versions) as temporary:
        stage = Path(temporary)
        runtime = stage / "runtime"
        runtime.mkdir()
        build = extract_patch(patch, key, runtime, old_build)
        for package in ROOT_FILES:
            if (runtime / package).read_bytes() != (root / old_target / package).read_bytes():
                raise RejectedPatch("Docker dependency files changed; install the new base package first")
        next_target = f"versions/build{build}"
        next_runtime = root / next_target
        if next_runtime.exists() or next_runtime.is_symlink():
            raise InstallError(f"Runtime directory already exists: {next_target}")
        stage.chmod(0o755)
        for directory in [runtime, *(item for item in runtime.rglob("*") if item.is_dir())]:
            directory.chmod(0o755)
        backups = plain_directory(root / "update-backups")
        if len({path.stat().st_dev for path in (data, versions, backups)}) != 1:
            raise InstallError("./data, ./versions and ./update-backups must share a filesystem for atomic rollback")
        backup = Path(tempfile.mkdtemp(prefix=f"build{old_build}-to-{build}-", dir=backups))
        print(f"Installing Build {build}; backup {backup.relative_to(root)}", flush=True)
        job = {"old": old_target, "next": next_target, "backup": backup.name,
               "probe": "honeymoon-probe-" + uuid4().hex[:12]}
        record_pending(root, job)
        try:
            docker.stop()
            copy_data(data, backup / "data")
            probe_data = backup / "probe-data"
            copy_data(backup / "data", probe_data)
            try:
                docker.probe(runtime, probe_data, build, job["probe"])
            finally:
                shutil.rmtree(probe_data)
            runtime.rename(next_runtime)
            set_current(root, next_target)
            docker.start()
            docker.wait(build)
        except BaseException as failure:
            try:
                recover(root, docker, force_rollback=True)
            except Exception as rollback:
                raise InstallError(f"Patch failed and automatic recovery failed; inspect {backup}") from rollback
            raise InstallError(f"Patch failed; Build {old_build} recovered: {failure}") from failure
        (root / PENDING).unlink()
    print(f"Build {build} ready", flush=True)


@contextmanager
def update_lock(root):
    descriptor = os.open(root / ".update.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, "wb") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def scan(root):
    inbox = plain_directory(root / "updates", 0o755)
    results = plain_directory(root / "update-results")
    processing = plain_directory(results / "processing")
    applied = plain_directory(results / "applied")
    rejected = plain_directory(results / "rejected")
    for patch in sorted(inbox.glob("*.hmp")):
        if (not patch.is_file() or patch.is_symlink()
                or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.hmp", patch.name)):
            continue
        try:
            patch.rename(processing / (uuid4().hex[:12] + "-" + patch.name))
        except FileNotFoundError:
            continue  # Uploader moved it out of the inbox before it was claimed.
    failures = 0
    for patch in sorted(processing.glob("*.hmp")):
        try:
            install(root, patch, Docker(root))
        except (InstallError, OSError, ValueError, BadZipFile, InvalidDeflate, subprocess.SubprocessError) as error:
            print(f"{patch.name}: {error}", flush=True)
            patch.rename(rejected / patch.name)
            failures += 1
            if (root / PENDING).exists():
                break
        else:
            patch.rename(applied / patch.name)
    return int(bool(failures))


def interrupted(signum, _frame):
    raise InstallError(f"Installer interrupted by signal {signum}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    apply = commands.add_parser("apply", help="install one patch")
    apply.add_argument("patch", type=Path)
    commands.add_parser("scan", help="install complete .hmp files in updates/")
    arguments = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    os.umask(0o077)
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    try:
        with update_lock(root):
            recover(root, Docker(root))
            if arguments.command == "scan":
                return scan(root)
            install(root, arguments.patch.absolute(), Docker(root))
    except BlockingIOError:
        print("An update is already running", flush=True)
        return int(arguments.command != "scan")
    except (InstallError, OSError, ValueError, BadZipFile, InvalidDeflate, subprocess.SubprocessError) as error:
        parser.exit(1, f"{error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
