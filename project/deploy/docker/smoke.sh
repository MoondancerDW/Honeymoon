#!/usr/bin/env bash
set -euo pipefail

work=$(realpath -m "$1")
mkdir -- "$work"
cp -a project "$work/source"
source_dir="$work/source"
deployment="$source_dir/deploy/docker"
openssl genpkey -algorithm ED25519 -out "$work/test.key"
openssl pkey -in "$work/test.key" -pubout -out "$deployment/ops/update-public.pem"
python3 "$deployment/package.py" bundle "$work/install.tar.gz"
tar -xzf "$work/install.tar.gz" -C "$work"
cd "$work/honeymoon-docker"

origin=http://127.0.0.1:44173
cat >.env <<EOF
HONEYMOON_PUBLIC_URL=$origin
HONEYMOON_BIND_ADDRESS=127.0.0.1
HONEYMOON_HOST_PORT=44173
HONEYMOON_UID=$(id -u)
HONEYMOON_GID=$(id -g)
EOF
python3 - <<'PY'
import base64
import json
from pathlib import Path
world = Path('generated/world')
(world / 'chunks').mkdir(parents=True)
(world / 'world.json').write_text(json.dumps({
    'schemaVersion': 1, 'bounds': dict(minX=0, minY=0, minZ=0, maxX=15, maxY=15, maxZ=15),
    'spawn': [8.5, 1, 8.5], 'palette': ['air', 'legacy:1:0'], 'chunks': [[0, 0]],
}))
indices = base64.b64encode(b'\x01\x00' * 256 + b'\x00' * (8192 - 512)).decode()
(world / 'chunks/0.0.json').write_text(json.dumps({
    'x': 0, 'z': 0, 'sections': [{'y': 0, 'indices': indices}], 'objects': [], 'entities': [],
}))
PY

docker compose config -q
docker compose up -d --build --wait --wait-timeout 120
curl -fsS "$origin/vendor/three/three.module.js" -o /dev/null
invite=$(docker compose exec -T game node /app/deploy/docker/admin.mjs 'Smoke owner')
python3 - "$origin" "$invite" <<'PY'
import json
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen
origin, invite = sys.argv[1:]
target = urlsplit(invite)
parameters = parse_qs(target.query) or parse_qs(target.fragment)
code = parameters.get('invite', [None])[0]
assert code and f'{target.scheme}://{target.netloc}' == origin
with urlopen(Request(origin + '/api/session', json.dumps({'invite': code}).encode(),
                     {'Origin': origin, 'Content-Type': 'application/json'})) as response:
    assert json.load(response)['access']['owner'] is True
    Path('smoke-cookie').write_text(response.getheader('Set-Cookie').split(';')[0])
PY
first=$(curl -fsS "$origin/api/build" | python3 -c 'import json,sys; print(json.load(sys.stdin)["build"])')
python3 - "$source_dir/client/index.html" "$first" <<'PY'
import sys
from pathlib import Path
html, first = Path(sys.argv[1]), int(sys.argv[2])
source = html.read_text()
marker = f'<meta name="honeymoon-build" content="{first}">'
assert source.count(marker) == 1
html.write_text(source.replace(marker, f'<meta name="honeymoon-build" content="{first+1}">'))
PY
python3 "$deployment/package.py" patch "$work/next.hmp" --signing-key "$work/test.key"
python3 ops/update.py apply "$work/next.hmp"
test "$(readlink current)" = "versions/build$((first+1))"
curl -fsS "$origin/api/access" -H "Cookie: $(cat smoke-cookie)" |
  python3 -c 'import json,sys; assert json.load(sys.stdin)["owner"] is True'
curl -fsS "$origin/api/build" |
  python3 -c 'import json,sys; assert json.load(sys.stdin)["build"] == int(sys.argv[1])' "$((first+1))"
