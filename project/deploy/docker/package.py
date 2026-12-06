#!/usr/bin/env python3
"""Build the Docker starter bundle or a signed program-only update."""

import argparse
import hashlib
import json
import re
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path


DEPLOY = Path(__file__).resolve().parent
PROJECT = DEPLOY.parents[1]
RUNTIME_EXTENSIONS = {'.mjs', '.html', '.css', '.json', '.webmanifest', '.png', '.svg', '.webp'}
PACKAGE_FILES = ('package.json', 'package-lock.json')
CONTAINER_MODULES = ('deploy/docker/run.mjs', 'deploy/docker/admin.mjs')


def build_number():
    html = (PROJECT / 'client/index.html').read_text(encoding='utf-8')
    marker = re.search(r'<meta name="honeymoon-build" content="([1-9][0-9]*)">', html)
    if marker is None:
        raise ValueError('Missing build marker in client/index.html')
    return int(marker[1])


def runtime_files():
    names = [*PACKAGE_FILES, *CONTAINER_MODULES]
    for folder in ('client', 'server', 'world'):
        names.extend(path.relative_to(PROJECT).as_posix() for path in (PROJECT / folder).rglob('*')
                     if path.suffix in RUNTIME_EXTENSIONS and not path.name.endswith('.test.mjs') and path.is_file())
    return sorted(names)


def archive_file(archive, name, source, executable=False):
    if not source.is_file() or source.is_symlink():
        raise ValueError(f'Expected a regular release file: {source}')
    entry = tarfile.TarInfo(name)
    entry.size = source.stat().st_size
    entry.mode = 0o755 if executable else 0o644
    with source.open('rb') as stream:
        archive.addfile(entry, stream)


def bundle(output):
    top = 'honeymoon-docker'
    version = f'versions/build{build_number()}'
    with output.open('xb') as stream, tarfile.open(fileobj=stream, mode='w:gz', compresslevel=6) as archive:
        for name in ('compose.yaml', 'Dockerfile', '.env.example', 'README.md'):
            archive_file(archive, f'{top}/{name}', DEPLOY / name)
        for name in ('Caddyfile.example', '.dockerignore'):
            if (DEPLOY / name).is_file():
                archive_file(archive, f'{top}/{name}', DEPLOY / name)
        for source in sorted((DEPLOY / 'ops').rglob('*')):
            if source.is_file() and '__pycache__' not in source.parts and not source.name.startswith('test_'):
                name = source.relative_to(DEPLOY).as_posix()
                archive_file(archive, f'{top}/{name}', source, source.suffix in {'.py', '.sh'})
        for name in PACKAGE_FILES:
            archive_file(archive, f'{top}/{name}', PROJECT / name)
        for name in runtime_files():
            archive_file(archive, f'{top}/{version}/{name}', PROJECT / name)
        for name in ('data', 'private-media', 'updates'):
            entry = tarfile.TarInfo(f'{top}/{name}')
            entry.type = tarfile.DIRTYPE
            entry.mode = 0o700 if name == 'data' else 0o755
            archive.addfile(entry)
        link = tarfile.TarInfo(f'{top}/current')
        link.type = tarfile.SYMTYPE
        link.mode = 0o777
        link.linkname = version
        archive.addfile(link)


def patch(output, signing_key):
    files = {name: (PROJECT / name).read_bytes() for name in runtime_files()}
    manifest = json.dumps({'format': 1, 'build': build_number(),
                           'files': {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}},
                          ensure_ascii=True, separators=(',', ':'), sort_keys=True).encode('utf-8')
    # OpenSSL requires a file (not a pipe) for Ed25519 one-shot input size detection.
    with tempfile.NamedTemporaryFile() as document:
        document.write(manifest)
        document.flush()
        signature = subprocess.run(['openssl', 'pkeyutl', '-sign', '-rawin', '-inkey', str(signing_key),
                                    '-in', document.name], check=True, stdout=subprocess.PIPE).stdout
    if len(signature) != 64:
        raise ValueError('The signing key must be an Ed25519 private key')
    public_key = DEPLOY / 'ops/update-public.pem'
    with tempfile.NamedTemporaryFile() as signed, tempfile.NamedTemporaryFile() as sig:
        signed.write(manifest)
        sig.write(signature)
        signed.flush()
        sig.flush()
        subprocess.run(['openssl', 'pkeyutl', '-verify', '-pubin', '-rawin', '-inkey', str(public_key),
                        '-in', signed.name, '-sigfile', sig.name], check=True, stdout=subprocess.DEVNULL)
    with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        archive.writestr('manifest.json', manifest)
        archive.writestr('manifest.sig', signature)
        for name, data in files.items():
            archive.writestr(f'runtime/{name}', data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('bundle').add_argument('output', type=Path)
    update = commands.add_parser('patch')
    update.add_argument('output', type=Path)
    update.add_argument('--signing-key', type=Path, required=True)
    args = parser.parse_args()
    if args.command == 'patch':
        patch(args.output, args.signing_key)
    else:
        bundle(args.output)
    with args.output.open('rb') as stream:
        print(f'{args.output} SHA256={hashlib.file_digest(stream, "sha256").hexdigest()}')


if __name__ == '__main__':
    main()
