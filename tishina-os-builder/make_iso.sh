#!/usr/bin/env bash
# Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components
set -Eeuo pipefail
umask 022

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly WORKSPACE_DIR="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
readonly APP_DIR="${WORKSPACE_DIR}/project"
readonly OUTPUT_DIR="${TISHINA_ISO_OUTPUT_DIR:-${WORKSPACE_DIR}}"
readonly ISO_NAME="Tishina-OS-amd64.iso"
readonly SEARX_IMAGE="docker.io/searxng/searxng:2025.12.1-ab8224c93@sha256:faa7118f9167c2c1e09a3fbb9bd87eee0905d76456d297e62e815646afc97037"
readonly NGINX_IMAGE="docker.io/library/nginx:1.27-alpine"

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

[[ ${EUID} -eq 0 ]] || die "Run as root in a disposable Debian Bookworm build environment."
[[ -r /etc/os-release ]] || die "Cannot identify the build system."
# shellcheck disable=SC1091
source /etc/os-release
[[ "${ID:-}" == "debian" && "${VERSION_CODENAME:-}" == "bookworm" ]] ||
  die "A Debian Bookworm build environment is required."
[[ "$(dpkg --print-architecture)" == "amd64" ]] || die "The build environment must be amd64."
for command in lb npm node skopeo python3 xorriso mksquashfs; do
  command -v "${command}" >/dev/null || die "Missing required command: ${command}"
done
[[ -d "${OUTPUT_DIR}" ]] || die "Output directory does not exist: ${OUTPUT_DIR}"
for output in "${ISO_NAME}" "${ISO_NAME}.sha3-512" "${ISO_NAME}.sha256"; do
  [[ ! -e "${OUTPUT_DIR}/${output}" ]] || die "Refusing to overwrite ${OUTPUT_DIR}/${output}."
done
grep -Fq "image: ${SEARX_IMAGE}" "${SCRIPT_DIR}/build_tishina_os.sh" ||
  die "The SearXNG image in build_tishina_os.sh changed; update this build script."
grep -Fq "image: nginx:1.27-alpine" "${SCRIPT_DIR}/build_tishina_os.sh" ||
  die "The gateway image in build_tishina_os.sh changed; update this build script."

BUILD_DIR="$(mktemp -d "${TMPDIR:-/tmp}/tishina-iso.XXXXXXXX")"
printf 'Build workspace: %s\n' "${BUILD_DIR}"
trap 'status=$?; if [[ $status -ne 0 ]]; then printf "Build failed; workspace retained at %s\n" "${BUILD_DIR}" >&2; fi' EXIT

install -d "${BUILD_DIR}/web"
cp -a "${APP_DIR}/package.json" "${APP_DIR}/package-lock.json" "${APP_DIR}/index.html" \
  "${APP_DIR}/vite.config.ts" "${APP_DIR}/tsconfig.json" "${APP_DIR}/tsconfig.app.json" \
  "${APP_DIR}/tsconfig.node.json" "${APP_DIR}/postcss.config.js" "${APP_DIR}/tailwind.config.js" \
  "${APP_DIR}/src" "${APP_DIR}/public" "${BUILD_DIR}/web/"
(
  cd "${BUILD_DIR}/web"
  npm ci
  npm run build
)

cd "${BUILD_DIR}"
lb config \
  --mode debian \
  --distribution bookworm \
  --architecture amd64 \
  --binary-image iso-hybrid \
  --bootloaders "syslinux grub-efi" \
  --archive-areas "main contrib non-free non-free-firmware" \
  --debian-installer none \
  --bootappend-live "boot=live components hostname=tishina" \
  --iso-volume "TISHINA_OS" \
  --uefi-secure-boot disable

install -d config/package-lists config/hooks/live
cat > config/package-lists/tishina.list.chroot <<'PACKAGES'
live-boot
live-config
live-config-systemd
systemd-sysv
linux-image-amd64
xfce4
lightdm
network-manager
network-manager-gnome
sudo
calamares
calamares-settings-debian
grub-pc
grub-efi-amd64-bin
efibootmgr
dosfstools
firmware-linux
firmware-iwlwifi
PACKAGES
cat > config/package-lists/installer-bios.list.binary <<'INSTALLER_BIOS'
grub-pc
INSTALLER_BIOS
cat > config/package-lists/installer-efi.list.binary <<'INSTALLER_EFI'
grub-efi-amd64
efibootmgr
INSTALLER_EFI
cat > config/package-lists/installer-crypto.list.binary <<'INSTALLER_CRYPTO'
cryptsetup
cryptsetup-initramfs
keyutils
INSTALLER_CRYPTO

readonly INCLUDE="${BUILD_DIR}/config/includes.chroot"
install -d "${INCLUDE}/tmp/tishina-input/project/nginx" \
  "${INCLUDE}/tmp/tishina-input/project/searxng" \
  "${INCLUDE}/tmp/tishina-input/tishina-os-builder" \
  "${INCLUDE}/usr/share/tishina/search-images" \
  "${INCLUDE}/usr/share/applications" \
  "${INCLUDE}/usr/local/sbin" \
  "${INCLUDE}/etc/systemd/system/tishina-search.service.d"
cp -a "${BUILD_DIR}/web/dist" "${INCLUDE}/tmp/tishina-input/project/"
install -m 0644 "${APP_DIR}/docker-compose.yml" "${INCLUDE}/tmp/tishina-input/project/docker-compose.yml"
install -m 0644 "${APP_DIR}/nginx/searxng.conf" "${INCLUDE}/tmp/tishina-input/project/nginx/searxng.conf"
install -m 0644 "${APP_DIR}/searxng/settings.yml" "${INCLUDE}/tmp/tishina-input/project/searxng/settings.yml"
install -m 0755 "${SCRIPT_DIR}/build_tishina_os.sh" "${SCRIPT_DIR}/prepare_search_key.sh" \
  "${INCLUDE}/tmp/tishina-input/tishina-os-builder/"
rm -rf -- "${BUILD_DIR}/web"

skopeo --override-os linux --override-arch amd64 copy \
  "docker://${SEARX_IMAGE}" \
  "docker-archive:${INCLUDE}/usr/share/tishina/search-images/searxng.tar:tishina/searxng:bundled"
skopeo --override-os linux --override-arch amd64 copy \
  "docker://${NGINX_IMAGE}" \
  "docker-archive:${INCLUDE}/usr/share/tishina/search-images/gateway.tar:tishina/search-gateway:bundled"
python3 - "${INCLUDE}/usr/share/tishina/search-images" <<'IMAGE_IDS'
import hashlib
import json
from pathlib import Path
import sys
import tarfile

directory = Path(sys.argv[1])
for name, tag in (("searxng", "tishina/searxng:bundled"), ("gateway", "tishina/search-gateway:bundled")):
    with tarfile.open(directory / f"{name}.tar", "r:") as archive:
        manifest = json.load(archive.extractfile("manifest.json"))
        if len(manifest) != 1 or tag not in (manifest[0].get("RepoTags") or []):
            raise SystemExit(f"Unexpected image archive: {name}")
        config = archive.extractfile(manifest[0]["Config"])
        if config is None:
            raise SystemExit(f"Missing image configuration: {name}")
        digest = hashlib.sha256(config.read()).hexdigest()
    (directory / f"{name}.id").write_text(f"sha256:{digest}\n", encoding="ascii")
IMAGE_IDS

cat > "${INCLUDE}/usr/local/sbin/tishina-load-search-images" <<'IMAGE_LOADER'
#!/usr/bin/env bash
# Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components
set -Eeuo pipefail
readonly images="/usr/share/tishina/search-images"
for item in searxng gateway; do
  if [[ "${item}" == "searxng" ]]; then
    tag="tishina/searxng:bundled"
  else
    tag="tishina/search-gateway:bundled"
  fi
  expected="$(<"${images}/${item}.id")"
  if ! actual="$(docker image inspect --format '{{.Id}}' "${tag}" 2>/dev/null)" ||
    [[ "${actual}" != "${expected}" ]]; then
    docker load --input "${images}/${item}.tar"
    actual="$(docker image inspect --format '{{.Id}}' "${tag}")"
  fi
  [[ "${actual}" == "${expected}" ]] || {
    printf 'Bundled search image failed verification: %s\n' "${item}" >&2
    exit 1
  }
done
IMAGE_LOADER
chmod 0755 "${INCLUDE}/usr/local/sbin/tishina-load-search-images"

cat > "${INCLUDE}/etc/systemd/system/tishina-search-images.service" <<'IMAGE_UNIT'
[Unit]
Description=Load the bundled Tishina search images
Requires=docker.service
After=docker.service
Before=tishina-search.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/tishina-load-search-images
IMAGE_UNIT
cat > "${INCLUDE}/etc/systemd/system/tishina-search.service.d/10-bundled-images.conf" <<'IMAGE_DEPENDENCY'
[Unit]
Requires=tishina-search-images.service
After=tishina-search-images.service
IMAGE_DEPENDENCY

cat > "${INCLUDE}/usr/share/applications/tishina-install.desktop" <<'INSTALLER_DESKTOP'
[Desktop Entry]
Type=Application
Name=Install Tishina OS
Exec=install-debian
TryExec=install-debian
Icon=system-software-install
Terminal=false
Categories=System;
INSTALLER_DESKTOP

cat > config/hooks/live/090-tishina.hook.chroot <<'CHROOT_HOOK'
#!/usr/bin/env bash
set -Eeuo pipefail
TISHINA_UNSIGNED_IMAGE=1 bash /tmp/tishina-input/tishina-os-builder/build_tishina_os.sh
python3 - /opt/tishina/search/docker-compose.yml <<'COMPOSE_IMAGES'
from pathlib import Path
import sys

path = Path(sys.argv[1])
text = path.read_text(encoding="utf-8")
for old, new in {
    "docker.io/searxng/searxng:2025.12.1-ab8224c93@sha256:faa7118f9167c2c1e09a3fbb9bd87eee0905d76456d297e62e815646afc97037": "tishina/searxng:bundled",
    "nginx:1.27-alpine": "tishina/search-gateway:bundled",
}.items():
    if text.count(old) != 1:
        raise SystemExit(f"Unexpected image reference in search configuration: {old}")
    text = text.replace(old, new, 1)
path.write_text(text, encoding="utf-8")
COMPOSE_IMAGES
rm -rf -- /tmp/tishina-input
truncate -s 0 /etc/machine-id
rm -f -- /var/lib/dbus/machine-id
CHROOT_HOOK
chmod 0755 config/hooks/live/090-tishina.hook.chroot

lb build
[[ -s live-image-amd64.hybrid.iso ]] || die "live-build did not produce the expected hybrid ISO."
python3 - live-image-amd64.hybrid.iso "${OUTPUT_DIR}/${ISO_NAME}" <<'CHECKSUMS'
import hashlib
import os
from pathlib import Path
import sys

source_path, image = map(Path, sys.argv[1:])
digests = {"sha3-512": hashlib.sha3_512(), "sha256": hashlib.sha256()}
fd = os.open(image, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
with source_path.open("rb") as source, os.fdopen(fd, "wb") as target:
    for block in iter(lambda: source.read(8 * 1024 * 1024), b""):
        target.write(block)
        for digest in digests.values():
            digest.update(block)
for suffix, digest in digests.items():
    with image.with_name(f"{image.name}.{suffix}").open("x", encoding="ascii", newline="\n") as output:
        output.write(f"{digest.hexdigest()}  {image.name}\n")
CHECKSUMS

printf 'Created %s and SHA3-512/SHA256 checksums.\n' "${OUTPUT_DIR}/${ISO_NAME}"
printf 'Build workspace retained at %s; clean it with live-build before removing it.\n' "${BUILD_DIR}"
printf 'The image is unsigned and must be boot, installation and privacy tested before use.\n'
