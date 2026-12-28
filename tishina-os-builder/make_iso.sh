#!/usr/bin/env bash
# Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components
set -Eeuo pipefail
umask 022

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly WORKSPACE_DIR="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
readonly APP_DIR="${WORKSPACE_DIR}/project"
readonly OUTPUT_DIR="${TISHINA_ISO_OUTPUT_DIR:-${WORKSPACE_DIR}}"
readonly ISO_NAME="Tishina-OS-amd64.iso"
readonly SEARX_IMAGE="docker.io/searxng/searxng@sha256:faa7118f9167c2c1e09a3fbb9bd87eee0905d76456d297e62e815646afc97037"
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
for command in lb npm node skopeo python3 tar xorriso mksquashfs apt-cacher-ng setpriv; do
  command -v "${command}" >/dev/null || die "Missing required command: ${command}"
done
python3 -c 'import os, socket, sys, time' ||
  die "Python 3 standard library modules required by the APT proxy check are unavailable."
getent passwd apt-cacher-ng >/dev/null || die "The apt-cacher-ng system user is missing."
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
PROXY_DIR=""
PROXY_PID=""
cleanup() {
  local status=$?
  if [[ -n "${PROXY_PID}" ]]; then
    kill "${PROXY_PID}" 2>/dev/null || true
    wait "${PROXY_PID}" 2>/dev/null || true
  fi
  if [[ -n "${PROXY_DIR}" ]]; then
    rm -rf -- "${PROXY_DIR}"
  fi
  if [[ ${status} -ne 0 ]]; then
    printf 'Build failed; workspace retained at %s\n' "${BUILD_DIR}" >&2
  fi
}
trap cleanup EXIT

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
PROXY_PORT="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
readonly APT_PROXY="http://127.0.0.1:${PROXY_PORT}"
lb config \
  --mode debian \
  --distribution bookworm \
  --architecture amd64 \
  --apt-http-proxy "${APT_PROXY}" \
  --mirror-bootstrap "http://deb.debian.org/debian/" \
  --mirror-chroot "http://deb.debian.org/debian/" \
  --mirror-chroot-security "http://security.debian.org/debian-security/" \
  --mirror-binary "http://deb.debian.org/debian/" \
  --mirror-binary-security "http://security.debian.org/debian-security/" \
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
ca-certificates
curl
gnupg
jq
openssl
python3
xz-utils
extrepo
ufw
nftables
systemd-resolved
tor
torsocks
nginx
docker.io
docker-compose
firefox-esr
plymouth
plymouth-themes
dconf-cli
gnome-themes-extra
adwaita-icon-theme
vlc
audacious
ristretto
viewnior
libreoffice-writer
libreoffice-calc
libreoffice-impress
xfce4-terminal
geany
git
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
readonly INPUT="${INCLUDE}/tmp/tishina-input"
install -d "${INPUT}/project/nginx" \
  "${INPUT}/project/searxng" \
  "${INPUT}/tishina-os-builder" \
  "${INPUT}/search-images" \
  "${INCLUDE}/usr/local/share" \
  "${INCLUDE}/usr/share/applications" \
  "${INCLUDE}/usr/local/sbin" \
  "${INCLUDE}/etc/systemd/system/tishina-search.service.d"
cp -a "${BUILD_DIR}/web/dist" "${INPUT}/project/"
install -m 0644 "${APP_DIR}/docker-compose.yml" "${INPUT}/project/docker-compose.yml"
install -m 0644 "${APP_DIR}/nginx/searxng.conf" "${INPUT}/project/nginx/searxng.conf"
install -m 0644 "${APP_DIR}/searxng/settings.yml" "${INPUT}/project/searxng/settings.yml"
install -m 0755 "${SCRIPT_DIR}/build_tishina_os.sh" "${SCRIPT_DIR}/prepare_search_key.sh" \
  "${INPUT}/tishina-os-builder/"
rm -rf -- "${BUILD_DIR}/web"

skopeo --override-os linux --override-arch amd64 copy --retry-times 5 \
  "docker://${SEARX_IMAGE}" \
  "docker-archive:${INPUT}/search-images/searxng.tar:docker.io/tishina/searxng:bundled"
skopeo --override-os linux --override-arch amd64 copy --retry-times 5 \
  "docker://${NGINX_IMAGE}" \
  "docker-archive:${INPUT}/search-images/gateway.tar:docker.io/tishina/search-gateway:bundled"
python3 - "${INPUT}/search-images" <<'IMAGE_IDS'
import hashlib
import json
from pathlib import Path
import sys
import tarfile

directory = Path(sys.argv[1])
for name, tag in (("searxng", "docker.io/tishina/searxng:bundled"), ("gateway", "docker.io/tishina/search-gateway:bundled")):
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

tar -C "${INCLUDE}/tmp" -cf "${INCLUDE}/usr/local/share/tishina-build-input.tar" tishina-input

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
input=/tmp/tishina-input
backup=/usr/local/share/tishina-build-input.tar
files=(
  tishina-os-builder/build_tishina_os.sh
  tishina-os-builder/prepare_search_key.sh
  project/dist/index.html
  project/docker-compose.yml
  project/nginx/searxng.conf
  project/searxng/settings.yml
  search-images/searxng.tar
  search-images/searxng.id
  search-images/gateway.tar
  search-images/gateway.id
)
for file in "${files[@]}"; do
  if [[ ! -s "${input}/${file}" ]]; then
    printf 'Restoring missing chroot build inputs from %s\n' "${backup}" >&2
    [[ -s "${backup}" ]] || { printf 'Missing chroot input archive: %s\n' "${backup}" >&2; exit 1; }
    tar -xf "${backup}" -C /tmp
    break
  fi
done
for file in "${files[@]}"; do
  [[ -s "${input}/${file}" ]] || { printf 'Missing chroot input: %s\n' "${file}" >&2; exit 1; }
done
install -d /usr/share/tishina
mv -- "${input}/search-images" /usr/share/tishina/search-images
TISHINA_UNSIGNED_IMAGE=1 TISHINA_OFFLINE_CHROOT=1 TISHINA_APP_DIR="${input}/project" \
  bash "${input}/tishina-os-builder/build_tishina_os.sh"
python3 - /opt/tishina/search/docker-compose.yml <<'COMPOSE_IMAGES'
from pathlib import Path
import sys

path = Path(sys.argv[1])
text = path.read_text(encoding="utf-8")
for old, new in {
    "docker.io/searxng/searxng@sha256:faa7118f9167c2c1e09a3fbb9bd87eee0905d76456d297e62e815646afc97037": "tishina/searxng:bundled",
    "nginx:1.27-alpine": "tishina/search-gateway:bundled",
}.items():
    if text.count(old) != 1:
        raise SystemExit(f"Unexpected image reference in search configuration: {old}")
    text = text.replace(old, new, 1)
path.write_text(text, encoding="utf-8")
COMPOSE_IMAGES
rm -rf -- "${input}"
rm -f -- "${backup}"
truncate -s 0 /etc/machine-id
rm -f -- /var/lib/dbus/machine-id
CHROOT_HOOK
chmod 0755 config/hooks/live/090-tishina.hook.chroot

PROXY_DIR="$(mktemp -d /tmp/tishina-apt-proxy.XXXXXXXX)"
install -d "${PROXY_DIR}/cache" "${PROXY_DIR}/log"
cat > "${PROXY_DIR}/acng.conf" <<APT_PROXY_CONFIG
CacheDir: ${PROXY_DIR}/cache
LogDir: ${PROXY_DIR}/log
BindAddress: 127.0.0.1
Port: ${PROXY_PORT}
ForeGround: 1
ForceManaged: 1
RedirMax: 5
Remap-debian: http://deb.debian.org/debian ; http://deb.debian.org/debian
Remap-security: http://security.debian.org/debian-security ; http://security.debian.org/debian-security
APT_PROXY_CONFIG
chown -R apt-cacher-ng:apt-cacher-ng "${PROXY_DIR}"
setpriv --reuid=apt-cacher-ng --regid=apt-cacher-ng --init-groups \
  apt-cacher-ng -c "${PROXY_DIR}" >"${BUILD_DIR}/apt-proxy.log" 2>&1 &
PROXY_PID=$!
if ! python3 - "${PROXY_PORT}" "${PROXY_PID}" <<'PY'
import os
import socket
import sys
import time

port, pid = map(int, sys.argv[1:])
last_error = "the proxy did not return an HTTP response"
for _ in range(100):
    try:
        os.kill(pid, 0)
        with socket.create_connection(("127.0.0.1", port), timeout=1) as connection:
            connection.sendall(b"GET / HTTP/1.0\r\nHost: localhost\r\n\r\n")
            response = connection.recv(16)
            if response.startswith(b"HTTP/"):
                break
            last_error = f"unexpected HTTP response: {response!r}"
    except OSError as error:
        last_error = str(error)
    time.sleep(0.1)
else:
    print(f"APT proxy readiness check failed: {last_error}", file=sys.stderr)
    raise SystemExit(1)
PY
then
  cat "${BUILD_DIR}/apt-proxy.log" >&2 ||
    printf 'WARNING: Could not read the APT proxy log.\n' >&2
  die "The local APT proxy failed to start; see ${BUILD_DIR}/apt-proxy.log."
fi
kill -0 "${PROXY_PID}" 2>/dev/null || die "The local APT proxy stopped unexpectedly."
(
  export http_proxy="${APT_PROXY}" HTTP_PROXY="${APT_PROXY}"
  export https_proxy="${APT_PROXY}" HTTPS_PROXY="${APT_PROXY}"
  export no_proxy="" NO_PROXY=""
  lb build
)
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
