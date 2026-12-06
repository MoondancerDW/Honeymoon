#!/usr/bin/env python3
import argparse
from bisect import bisect_right
from contextlib import ExitStack
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile
import zipfile


RELEASES = "https://github.com/MoondancerDW/Honeymoon/releases/download"
ALPHA_PARTS = (
    ("Honeymoon-Alpha-Windows-x64.zip.001", 2_000_000_000, "a3c95114570457c86f08f56f153c0321b94021420b79cdf18182de3b3402b8c8"),
    ("Honeymoon-Alpha-Windows-x64.zip.002", 1_436_287_830, "de38ac4f03f939261a37970283a93abf206b4a43f87dc0e47657059683310ba2"),
)
BUILD35 = (
    "Lilium-Moonlight-Build-35-Server-Windows.zip", 124_818_185,
    "9b8ffa241cc55a4ad0c5026b8eac79a5e9df5dfe8c46a5bc4137e9ad7585af3a",
)
LOD_DIGEST = "48e1dd692d049b3ecf7f15b36b35a0d330c8fa55ed2fc5b1cf2045f965abb889"
WORLD_DIGEST = "3d0d23fafcb6883e385e40da5d4c83b877bbda83b89035c1c0c2eebd5d2d1767"
DETAIL_DIGEST = "947402f8dd1af93c21bec4dbc1e0377dbae7a1e38fbd1ec11616e07e2af57708"
WORLD_HASH = "71a25f0e4d4c0fa5153f444599cf44d5abaa4ccb0e4c6fb781bba6f6b50e4a8b"
FAMILIES = {"creative", "full-world", "models", "npcs", "sounds", "textures", "vista", "weather", "world"}
REQUIRED = (
    "creative/catalog.json", "full-world/manifest.json", "lod/manifest.json",
    "npcs/models.json", "npcs/original.json", "sounds/sounds.json",
    "textures/atlas.png", "vista/manifest.json", "weather/biomes.bin",
    "world/snow-cleanup.json", "world/world.json",
)
LOD_FILE = re.compile(r"-?\d+\.-?\d+(?:\.outer)?\.bin(?:\.gz)?")
CHUNK_SIZE = 1024 * 1024


class ReleaseParts(io.RawIOBase):
    """Present the published byte-split ZIP as one seekable stream."""

    def __init__(self, streams):
        self.streams = streams
        self.offsets = [0]
        for stream in streams:
            self.offsets.append(self.offsets[-1] + os.fstat(stream.fileno()).st_size)
        self.position = 0

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=io.SEEK_SET):
        position = offset + {io.SEEK_SET: 0, io.SEEK_CUR: self.position, io.SEEK_END: self.offsets[-1]}[whence]
        if position < 0:
            raise OSError("Negative ZIP offset")
        self.position = position
        return self.position

    def readinto(self, buffer):
        buffer = memoryview(buffer)
        remaining = min(len(buffer), self.offsets[-1] - self.position)
        copied = 0
        while copied < remaining:
            part = bisect_right(self.offsets, self.position) - 1
            stream = self.streams[part]
            stream.seek(self.position - self.offsets[part])
            length = min(remaining - copied, self.offsets[part + 1] - self.position)
            received = stream.readinto(buffer[copied:copied + length])
            if not received:
                raise OSError("A release ZIP part ended unexpectedly")
            copied += received
            self.position += received
        return copied


def digest(stream):
    sha = hashlib.sha256()
    for block in iter(lambda: stream.read(CHUNK_SIZE), b""):
        sha.update(block)
    return sha.hexdigest()


def verify(path, expected):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Expected a regular release file: {path}")
    with path.open("rb") as stream:
        if digest(stream) != expected:
            raise ValueError(f"SHA-256 mismatch: {path}")


def verify_size(path, size, partial=False):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Expected a regular release file: {path}")
    actual = path.stat().st_size
    if actual > size or (actual != size and not partial):
        raise ValueError(f"Unexpected size for {path.name}: {actual}, expected {size} bytes")
    return actual == size


def download(cache, release, asset, offline):
    name, size, expected = asset
    target = cache / name
    if os.path.lexists(target) or offline:
        verify_size(target, size)
        verify(target, expected)
        return target

    partial = target.with_name(name + ".partial")
    if os.path.lexists(partial) and verify_size(partial, size, partial=True):
        verify(partial, expected)
        partial.rename(target)
        return target

    url = f"{RELEASES}/{release}/{name}"
    print(f"Загрузка {name}", flush=True)
    subprocess.run(
        ["curl", "--fail", "--location", "--proto", "=https", "--proto-redir", "=https",
         "--retry", "3", "--connect-timeout", "15", "--continue-at", "-",
         "--output", str(partial), url],
        check=True,
    )
    verify_size(partial, size)
    verify(partial, expected)
    partial.rename(target)
    return target


def require_regular_entry(entry):
    mode = stat.S_IFMT(entry.external_attr >> 16)
    if entry.orig_filename != entry.filename or entry.is_dir() or mode not in (0, stat.S_IFREG):
        raise ValueError(f"Expected a regular ZIP entry: {entry.filename}")


def copy_entry(archive, entry, folder, relative):
    require_regular_entry(entry)
    parts = relative.split("/")
    if any(part in ("", ".", "..") or re.search(r'[\\:\x00-\x1f]', part) for part in parts):
        raise ValueError(f"Unexpected ZIP path: {relative}")
    target = folder.joinpath(*parts)
    target.parent.mkdir(parents=True, exist_ok=True)
    with archive.open(entry) as source, target.open("xb") as output:
        shutil.copyfileobj(source, output, CHUNK_SIZE)


def extract_base(paths, target):
    with ExitStack() as stack:
        streams = [stack.enter_context(path.open("rb")) for path in paths]
        joined = stack.enter_context(io.BufferedReader(ReleaseParts(streams), CHUNK_SIZE))
        archive = stack.enter_context(zipfile.ZipFile(joined))
        for entry in archive.infolist():
            parts = entry.filename.split("/", 2)
            if len(parts) == 3 and parts[0] == "generated" and parts[1] in FAMILIES and not entry.is_dir():
                copy_entry(archive, entry, target, "/".join(parts[1:]))


def extract_lod(archive, target):
    entry = archive.getinfo("assets/lod.zip")
    require_regular_entry(entry)
    with tempfile.TemporaryFile(dir=target) as nested:
        with archive.open(entry) as source:
            shutil.copyfileobj(source, nested, CHUNK_SIZE)
        nested.seek(0)
        if digest(nested) != LOD_DIGEST:
            raise ValueError("SHA-256 mismatch: assets/lod.zip")
        with zipfile.ZipFile(nested) as lod:
            for entry in lod.infolist():
                if entry.filename in ("generated/", "generated/lod/"):
                    continue
                relative = entry.filename.removeprefix("generated/lod/")
                if relative == entry.filename or (relative != "manifest.json" and not LOD_FILE.fullmatch(relative)):
                    raise ValueError(f"Unexpected LOD ZIP entry: {entry.filename}")
                copy_entry(lod, entry, target, f"lod/{relative}")

    for compressed in (target / "lod").glob("*.bin.gz"):
        raw = compressed.with_suffix("")
        if not raw.exists():
            with gzip.open(compressed, "rb") as source, raw.open("xb") as output:
                shutil.copyfileobj(source, output, CHUNK_SIZE)


def extract_overlay(path, target):
    with zipfile.ZipFile(path) as archive:
        extract_lod(archive, target)
        for asset in ("solo-download.json", f"solo-world.{WORLD_DIGEST}.json.gz"):
            copy_entry(archive, archive.getinfo(f"assets/{asset}"), target, asset)


def validate_install(target):
    for relative in REQUIRED:
        if not (target / relative).is_file():
            raise ValueError(f"Missing generated file: {relative}")
    verify(target / "world/world.json", WORLD_DIGEST)
    verify(target / "full-world/manifest.json", DETAIL_DIGEST)
    world = json.loads((target / "world/world.json").read_text(encoding="utf-8"))
    cleanup = (target / "world/snow-cleanup.json").read_bytes()
    world_hash = hashlib.sha256(f"{world['contentHash']}\nsnow-cleanup\n".encode() + cleanup).hexdigest()
    lod = json.loads((target / "lod/manifest.json").read_text(encoding="utf-8"))
    if world_hash != WORLD_HASH or lod["contentHash"] != world_hash:
        raise ValueError("The LOD and state baseline do not match the installed world")
    suffixes = (".bin", ".bin.gz", ".outer.bin", ".outer.bin.gz") if lod["maxDistance"] >= 32 else (".bin", ".bin.gz")
    for x, z in lod["regions"]:
        for suffix in suffixes:
            if not (target / "lod" / f"{x}.{z}{suffix}").is_file():
                raise ValueError(f"Missing LOD tile: {x}.{z}{suffix}")


def install(destination, cache, offline):
    if os.path.lexists(destination):
        raise ValueError(f"Choose an absent destination: {destination}")
    if destination.resolve() in (cache.resolve(), *cache.resolve().parents):
        raise ValueError("The download cache must be outside the generated destination")
    cache.mkdir(parents=True, exist_ok=True)
    parts = [download(cache, "alpha-2026-11-16", asset, offline) for asset in ALPHA_PARTS]
    overlay = download(cache, "build-35", BUILD35, offline)
    # The world material is public and the container user also needs read access.
    previous_umask = os.umask(0o022)
    try:
        with tempfile.TemporaryDirectory(dir=destination.parent, prefix=".honeymoon-assets-") as work:
            stage = Path(work) / "generated"
            print("Распаковка карты и ресурсов", flush=True)
            extract_base(parts, stage)
            extract_overlay(overlay, stage)
            validate_install(stage)
            if os.path.lexists(destination):
                raise ValueError(f"Destination was created during extraction: {destination}")
            stage.rename(destination)
    finally:
        os.umask(previous_umask)


def main():
    parser = argparse.ArgumentParser(description="Install the published Honeymoon game assets.")
    parser.add_argument("--destination", type=Path, default=Path("generated"))
    parser.add_argument("--cache", type=Path, default=Path(".asset-downloads"))
    parser.add_argument("--offline", action="store_true", help="use only the three local release files in --cache")
    arguments = parser.parse_args()
    try:
        install(arguments.destination.absolute(), arguments.cache.absolute(), arguments.offline)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Ресурсы не установлены. {error}\n")
    print(f"Ресурсы готовы в {arguments.destination}")


if __name__ == "__main__":
    main()
