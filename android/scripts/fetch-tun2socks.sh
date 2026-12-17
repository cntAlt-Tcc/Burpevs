#!/usr/bin/env bash
# Fetch the prebuilt hev-socks5-tunnel JNI library used by the VPN service.
# The binaries come from the MIT-licensed sockstun release APK.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${SOCKSTUN_VERSION:-9.0}"
APK="hev.sockstun-${VERSION}-release.apk"
URL="https://github.com/heiher/sockstun/releases/download/${VERSION}/${APK}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Downloading ${URL}"
curl -fL --retry 3 -o "${TMP}/${APK}" "${URL}"

python3 - "${TMP}/${APK}" "${ROOT}/app/src/main/jniLibs" <<'PY'
import os
import shutil
import sys
import zipfile

apk, out_base = sys.argv[1], sys.argv[2]
abis = ["arm64-v8a", "armeabi-v7a", "x86", "x86_64"]
with zipfile.ZipFile(apk) as z:
    names = set(z.namelist())
    for abi in abis:
        entry = f"lib/{abi}/libhev-socks5-tunnel.so"
        if entry not in names:
            raise SystemExit(f"missing {entry}")
        target = os.path.join(out_base, abi, "libhev-socks5-tunnel.so")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with z.open(entry) as src, open(target, "wb") as dst:
            shutil.copyfileobj(src, dst)
        print(f"{target} ({os.path.getsize(target)} bytes)")
PY
