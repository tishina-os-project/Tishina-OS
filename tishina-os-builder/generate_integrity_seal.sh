#!/usr/bin/env bash
# Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components
set -Eeuo pipefail
umask 077

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ISO_PATH="${1:-${SCRIPT_DIR}/Tishina-OS-v1.0.iso}"

[[ $# -le 1 ]] || {
  printf 'Usage: %s [path/to/Tishina-OS-v1.0.iso]\n' "$0" >&2
  exit 2
}
[[ -f "${ISO_PATH}" ]] || {
  printf 'ISO image not found: %s\n' "${ISO_PATH}" >&2
  exit 1
}
command -v python3 >/dev/null || {
  printf 'python3 is required to calculate SHA3-512.\n' >&2
  exit 1
}

ISO_PATH="$(realpath -- "${ISO_PATH}")"
OUTPUT_PATH="${ISO_PATH}.sha3"
TEMP_PATH="$(mktemp "${OUTPUT_PATH}.tmp.XXXXXX")"
trap 'rm -f -- "${TEMP_PATH}"' EXIT

python3 - "${ISO_PATH}" "${TEMP_PATH}" <<'PY'
import hashlib
import os
import sys

iso_path, output_path = sys.argv[1:]
digest = hashlib.sha3_512()
with open(iso_path, "rb") as image:
    while True:
        chunk = image.read(8 * 1024 * 1024)
        if not chunk:
            break
        digest.update(chunk)

with open(output_path, "w", encoding="ascii", newline="\n") as seal:
    seal.write(f"{digest.hexdigest()}  {os.path.basename(iso_path)}\n")
PY

mv -f -- "${TEMP_PATH}" "${OUTPUT_PATH}"
trap - EXIT
printf 'SHA3-512 integrity seal written to: %s\n' "${OUTPUT_PATH}"
