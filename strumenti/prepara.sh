#!/usr/bin/env bash
# Ricrea i file che non stanno nel repository come testo:
#  - firma/baita.keystore  (da firma/baita.keystore.b64)
#  - icone dell'app        (da risorse/icona.png.b64)
#  - www/vendor/supabase.js (libreria Supabase 2.120.0 da npm)
# Lo usa GitHub Actions prima di compilare l'APK e di pubblicare la web app.
set -euo pipefail
cd "$(dirname "$0")/.."

base64 -d firma/baita.keystore.b64 > firma/baita.keystore

mkdir -p assets
base64 -d risorse/icona.png.b64 > assets/icon.png
cp assets/icon.png assets/icon-only.png
python3 -m pip install --quiet --disable-pip-version-check pillow
python3 - <<'PY'
from PIL import Image
im = Image.open("assets/icon.png").convert("RGB")
for n in (192, 512):
    im.resize((n, n), Image.LANCZOS).save(f"www/icon-{n}.png", optimize=True)
PY

tmp="$(mktemp -d)"
( cd "$tmp" && npm pack @supabase/supabase-js@2.120.0 --silent >/dev/null && tar -xzf supabase-supabase-js-2.120.0.tgz package/dist/umd/supabase.js )
mkdir -p www/vendor
cp "$tmp/package/dist/umd/supabase.js" www/vendor/supabase.js
rm -rf "$tmp"
echo "File preparati."
