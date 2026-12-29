#!/usr/bin/env bash
# Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components
set -Eeuo pipefail
umask 022

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly WORKSPACE_DIR="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
readonly APP_DIR="${TISHINA_APP_DIR:-${WORKSPACE_DIR}/project}"
readonly TOR_SIGNING_FINGERPRINT="EF6E286DDA85EA2A4BA7DE684E2C6E8793298290"
readonly TOR_DISTRIBUTION="https://dist.torproject.org/torbrowser"
readonly PORTMASTER_DISTRIBUTION="https://updates.safing.io/latest"
readonly RELEASE_PUBLIC_KEY="${TISHINA_RELEASE_PUBLIC_KEY:-${SCRIPT_DIR}/release-public-key.asc}"
readonly WEB_ROOT="/opt/tishina/web"
readonly SEARCH_ROOT="/opt/tishina/search"
readonly OFFLINE_CHROOT="${TISHINA_OFFLINE_CHROOT:-1}"

TEMP_DIR="$(mktemp -d)"
HAD_POLICY_RC=0
CREATED_POLICY_RC=0
cleanup() {
  if [[ "${HAD_POLICY_RC}" -eq 1 ]]; then
    rm -f -- /usr/sbin/policy-rc.d
    mv -- "${TEMP_DIR}/policy-rc.d.backup" /usr/sbin/policy-rc.d
  elif [[ "${CREATED_POLICY_RC}" -eq 1 ]]; then
    rm -f -- /usr/sbin/policy-rc.d
  fi
  rm -rf -- "${TEMP_DIR}"
}
trap cleanup EXIT

on_error() {
  local status=$?
  printf 'ERROR: build_tishina_os.sh failed at line %s (exit %s).\n' "$1" "$status" >&2
  exit "$status"
}
trap 'on_error "$LINENO"' ERR

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

log() {
  printf '\n==> %s\n' "$*"
}

[[ ${EUID} -eq 0 ]] || die "Run this script as root inside the Cubic chroot."
command -v apt-get >/dev/null || die "This script requires an apt-based Linux system."
command -v systemctl >/dev/null || die "systemd is required."
command -v systemd-detect-virt >/dev/null || die "systemd-detect-virt is required for the chroot safety check."
[[ "${OFFLINE_CHROOT}" == "0" || "${OFFLINE_CHROOT}" == "1" ]] ||
  die "TISHINA_OFFLINE_CHROOT must be 0 or 1."

if [[ "${TISHINA_ALLOW_HOST_INSTALL:-0}" != "1" ]] &&
  ! systemd-detect-virt --quiet --chroot; then
  die "Run inside Cubic's chroot. TISHINA_ALLOW_HOST_INSTALL=1 bypasses this safety check and is not recommended."
fi

if [[ -e /usr/sbin/policy-rc.d || -L /usr/sbin/policy-rc.d ]]; then
  cp -a -- /usr/sbin/policy-rc.d "${TEMP_DIR}/policy-rc.d.backup"
  HAD_POLICY_RC=1
  rm -f -- /usr/sbin/policy-rc.d
fi
CREATED_POLICY_RC=1
printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d
chmod 0755 /usr/sbin/policy-rc.d

[[ -r /etc/os-release ]] || die "/etc/os-release is missing."
# shellcheck disable=SC1091
source /etc/os-release
case "${ID:-} ${ID_LIKE:-}" in
  *debian*|*ubuntu*|*linuxmint*) ;;
  *) die "Unsupported base system. Use Linux Mint or Debian (or a Debian derivative)." ;;
esac

[[ -s "${APP_DIR}/dist/index.html" ]] ||
  die "Built web app not found at ${APP_DIR}/dist. Run npm ci && npm run build in the project folder first."
[[ -f "${APP_DIR}/docker-compose.yml" ]] || die "Missing ${APP_DIR}/docker-compose.yml."
[[ -f "${APP_DIR}/searxng/settings.yml" ]] || die "Missing ${APP_DIR}/searxng/settings.yml."
[[ -f "${APP_DIR}/nginx/searxng.conf" ]] || die "Missing ${APP_DIR}/nginx/searxng.conf."
if [[ "${TISHINA_UNSIGNED_IMAGE:-0}" != "1" ]]; then
  [[ -s "${RELEASE_PUBLIC_KEY}" ]] ||
    die "Release public key not found at ${RELEASE_PUBLIC_KEY}. Generate it offline and set TISHINA_RELEASE_PUBLIC_KEY or stage release-public-key.asc beside this script."
  grep -Fq -- "-----BEGIN PGP PUBLIC KEY BLOCK-----" "${RELEASE_PUBLIC_KEY}" ||
    die "The release key must be an armored public key export."
  if grep -Fq -- "-----BEGIN PGP PRIVATE KEY BLOCK-----" "${RELEASE_PUBLIC_KEY}"; then
    die "Never stage the release private key in the build workspace."
  fi
fi

export DEBIAN_FRONTEND=noninteractive

base_packages=(
  ca-certificates curl gnupg jq openssl python3 tzdata xz-utils
  extrepo ufw iptables nftables systemd-resolved
  tor torsocks
  nginx docker.io
  plymouth plymouth-themes
  dconf-cli gnome-themes-extra adwaita-icon-theme
  vlc audacious ristretto viewnior
  libreoffice-writer libreoffice-calc libreoffice-impress
  xfce4-terminal geany git
)
log "Installing base tools and desktop components"
if [[ "${OFFLINE_CHROOT}" == "1" ]]; then
  missing_packages=()
  for package in "${base_packages[@]}" firefox-esr docker-compose; do
    if [[ "$(dpkg-query -W -f='${Status}' "${package}" 2>/dev/null)" != "install ok installed" ]]; then
      missing_packages+=("${package}")
    fi
  done
  if (( ${#missing_packages[@]} )); then
    apt-get install -y --no-download --no-install-recommends "${missing_packages[@]}" ||
      die "Required packages are not installed or available in the local APT cache."
  fi
else
  apt-get update
  apt-get install -y --no-install-recommends "${base_packages[@]}"
fi

install -d -m 0755 /usr/share/applications
cat > /usr/share/applications/tishina-photos.desktop <<'PHOTOS_DESKTOP'
[Desktop Entry]
Type=Application
Name=Photos
Name[bg]=Фото
Exec=ristretto %F
TryExec=ristretto
Icon=org.xfce.ristretto
Terminal=false
Categories=Graphics;Viewer;
PHOTOS_DESKTOP

cat > /usr/share/applications/tishina-python3.desktop <<'PYTHON_DESKTOP'
[Desktop Entry]
Type=Application
Name=Python 3
Comment=Open the Python interpreter
Exec=xfce4-terminal --title=Python3 --command=python3
TryExec=python3
Icon=utilities-terminal
Terminal=false
Categories=Development;
PYTHON_DESKTOP

cat > /usr/share/applications/tishina-git-terminal.desktop <<'GIT_DESKTOP'
[Desktop Entry]
Type=Application
Name=Git Terminal
Comment=Open a terminal for Git
Exec=xfce4-terminal --title=Git
TryExec=git
Icon=utilities-terminal
Terminal=false
Categories=Development;
GIT_DESKTOP

if [[ "${TISHINA_UNSIGNED_IMAGE:-0}" == "1" ]]; then
  log "Building without a release verification key; the image will not authenticate releases"
else
  log "Validating the Tishina release verification key"
  gpg --batch --import-options show-only --dry-run --import "${RELEASE_PUBLIC_KEY}" >/dev/null 2>&1 ||
    die "The release public key is not a valid OpenPGP key."
  RELEASE_KEY_COUNT="$(gpg --batch --with-colons --show-keys "${RELEASE_PUBLIC_KEY}" |
    awk -F: '$1 == "pub" { count++ } END { print count+0 }')"
  [[ "${RELEASE_KEY_COUNT}" -eq 1 ]] ||
    die "The release public key file must contain exactly one public key."
  RELEASE_KEY_ED25519_COUNT="$(gpg --batch --with-colons --show-keys "${RELEASE_PUBLIC_KEY}" |
    awk -F: '$1 == "pub" && $4 == "22" { count++ } END { print count+0 }')"
  [[ "${RELEASE_KEY_ED25519_COUNT}" -eq 1 ]] ||
    die "The release verification key must be Ed25519."
fi

log "Downloading and installing Safing Portmaster"
case "$(dpkg --print-architecture)" in
  amd64|arm64) ;;
  *) die "Portmaster installer is not configured for architecture $(dpkg --print-architecture)." ;;
esac
PORTMASTER_INSTALLER="${TEMP_DIR}/portmaster-installer.deb"
PORTMASTER_INSTALLED=0
if [[ "${OFFLINE_CHROOT}" == "1" ]]; then
  printf 'WARNING: Portmaster download skipped in offline chroot mode.\n' >&2
elif curl --fail --silent --show-error --location --retry 3 \
  "${PORTMASTER_DISTRIBUTION}/linux_amd64/packages/portmaster-installer.deb" \
  --output "${PORTMASTER_INSTALLER}"; then
  apt-get install -y --no-install-recommends "${PORTMASTER_INSTALLER}"
  [[ -x /opt/safing/portmaster/portmaster-start ]] ||
    die "Portmaster installer did not provide /opt/safing/portmaster/portmaster-start."
  PORTMASTER_INSTALLED=1
else
  printf 'WARNING: Portmaster download failed; continuing without installing Portmaster.\n' >&2
fi

if [[ "${PORTMASTER_INSTALLED}" -eq 1 ]]; then
  log "Enabling Portmaster tracker filters and preserving UFW inbound policy"
  install -d -m 0755 /opt/safing/portmaster
  PORTMASTER_CONFIG="/opt/safing/portmaster/config.json"
  if [[ -f "${PORTMASTER_CONFIG}" ]]; then
    jq -e '
    if (.filter == null or (.filter | type == "object")) then
      .filter = ((.filter // {}) + {
        "blockInbound": false,
        "lists": ["TRAC", "MAL", "BAD", "UNBREAK"],
        "disableAutoPermit": true
      })
    else
      error("filter configuration must be a JSON object")
    end
    ' "${PORTMASTER_CONFIG}" > "${TEMP_DIR}/portmaster-config.json" ||
      die "Could not safely update the existing Portmaster configuration."
  else
    cat > "${TEMP_DIR}/portmaster-config.json" <<'PORTMASTER_CONFIG_JSON'
{
  "filter": {
    "blockInbound": false,
    "lists": ["TRAC", "MAL", "BAD", "UNBREAK"],
    "disableAutoPermit": true
  }
}
PORTMASTER_CONFIG_JSON
  fi
  install -m 0600 "${TEMP_DIR}/portmaster-config.json" "${PORTMASTER_CONFIG}"
fi

if [[ "${OFFLINE_CHROOT}" == "1" ]]; then
  printf 'WARNING: LibreWolf repository skipped in offline chroot mode; using Firefox ESR.\n' >&2
else
  log "Installing LibreWolf"
  if extrepo enable librewolf && extrepo update librewolf && apt-get update &&
    apt-get install -y --no-install-recommends librewolf; then
    log "LibreWolf installed"
  else
    printf 'WARNING: LibreWolf installation failed; using Firefox ESR.\n' >&2
    apt-get install -y --no-install-recommends firefox-esr
  fi

  if apt-cache show docker-compose-v2 2>/dev/null | grep '^Package: docker-compose-v2$' >/dev/null; then
    COMPOSE_PACKAGE="docker-compose-v2"
  elif apt-cache show docker-compose-plugin 2>/dev/null | grep '^Package: docker-compose-plugin$' >/dev/null; then
    COMPOSE_PACKAGE="docker-compose-plugin"
  elif apt-cache show docker-compose 2>/dev/null | grep '^Package: docker-compose$' >/dev/null; then
    COMPOSE_PACKAGE="docker-compose"
  else
    die "No Docker Compose package is available from the configured apt repositories."
  fi
  apt-get install -y --no-install-recommends "${COMPOSE_PACKAGE}"
fi

log "Attempting to install Yggdrasil from configured repositories"
YGGDRASIL_SUPPORTED=0
if { [[ "${OFFLINE_CHROOT}" == "1" ]] && apt-get install -y --no-download --no-install-recommends yggdrasil; } ||
  { [[ "${OFFLINE_CHROOT}" == "0" ]] && apt-get install -y --no-install-recommends yggdrasil; }; then
  if YGGDRASIL_VERSION="$(yggdrasil -version 2>&1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)" &&
    [[ -n "${YGGDRASIL_VERSION}" ]] &&
    dpkg --compare-versions "${YGGDRASIL_VERSION}" ge 0.5.14; then
    YGGDRASIL_SUPPORTED=1
  else
    printf 'WARNING: Yggdrasil 0.5.14 or newer is required for mesh setup; skipping it.\n' >&2
  fi
else
  printf 'WARNING: Yggdrasil installation failed; skipping it.\n' >&2
fi

log "Installing and verifying the current Tor Browser bundle"
case "$(dpkg --print-architecture)" in
  amd64) TOR_ARCH="x86_64" ;;
  arm64) TOR_ARCH="aarch64" ;;
  *) die "Tor Browser bundles are not configured for architecture $(dpkg --print-architecture)." ;;
esac

TOR_BROWSER_DOWNLOADED=0
if [[ "${OFFLINE_CHROOT}" == "1" ]]; then
  printf 'WARNING: Tor Browser download skipped in offline chroot mode.\n' >&2
elif TOR_VERSION="$(
  curl --fail --silent --show-error --location "${TOR_DISTRIBUTION}/" |
    grep -oE 'href="[0-9]+\.[0-9]+(\.[0-9]+)?/' |
    cut -d '"' -f 2 |
    tr -d '/' |
    sort -Vu |
    tail -n 1
)" && [[ -n "${TOR_VERSION}" ]]; then
  TOR_ARCHIVE="tor-browser-linux-${TOR_ARCH}-${TOR_VERSION}.tar.xz"
  TOR_URL="${TOR_DISTRIBUTION}/${TOR_VERSION}/${TOR_ARCHIVE}"
  if curl --fail --silent --show-error --location --retry 3 \
    "${TOR_URL}" --output "${TEMP_DIR}/${TOR_ARCHIVE}" &&
    curl --fail --silent --show-error --location --retry 3 \
      "${TOR_URL}.asc" --output "${TEMP_DIR}/${TOR_ARCHIVE}.asc" &&
    curl --fail --silent --show-error --location --retry 3 \
      "https://keys.openpgp.org/vks/v1/by-fingerprint/${TOR_SIGNING_FINGERPRINT}" \
      --output "${TEMP_DIR}/tor-browser-signing-key.asc"; then
    TOR_BROWSER_DOWNLOADED=1
  else
    printf 'WARNING: Tor Browser download failed; continuing without its bundle.\n' >&2
  fi
else
  printf 'WARNING: Could not determine the Tor Browser version; continuing without its bundle.\n' >&2
fi

if [[ "${TOR_BROWSER_DOWNLOADED}" -eq 1 ]]; then
  TOR_ACTUAL_FINGERPRINT="$(
    gpg --show-keys --with-colons "${TEMP_DIR}/tor-browser-signing-key.asc" |
      awk -F: '$1 == "fpr" { print $10; exit }'
  )"
  [[ "${TOR_ACTUAL_FINGERPRINT}" == "${TOR_SIGNING_FINGERPRINT}" ]] ||
    die "Tor Browser signing-key fingerprint did not match the pinned value."

  install -d -m 0700 "${TEMP_DIR}/gnupg"
  gpg --batch --homedir "${TEMP_DIR}/gnupg" --import "${TEMP_DIR}/tor-browser-signing-key.asc" >/dev/null
  TOR_VERIFY_STATUS="$(
    gpg --batch --homedir "${TEMP_DIR}/gnupg" --status-fd=1 \
      --verify "${TEMP_DIR}/${TOR_ARCHIVE}.asc" "${TEMP_DIR}/${TOR_ARCHIVE}" 2>&1
  )"
  printf '%s\n' "${TOR_VERIFY_STATUS}" |
    awk -v expected="${TOR_SIGNING_FINGERPRINT}" \
      '$1 == "[GNUPG:]" && $2 == "VALIDSIG" && ($3 == expected || $NF == expected) { valid = 1 }
       END { exit !valid }' ||
    die "Tor Browser signature verification failed."

  tar -xJf "${TEMP_DIR}/${TOR_ARCHIVE}" -C "${TEMP_DIR}"
  [[ -x "${TEMP_DIR}/tor-browser/Browser/start-tor-browser" ]] ||
    die "The verified Tor Browser archive had an unexpected layout."
  install -d -m 0755 /opt/tishina
  if [[ ! -x "/opt/tishina/tor-browser-${TOR_VERSION}/Browser/start-tor-browser" ]]; then
    mv "${TEMP_DIR}/tor-browser" "/opt/tishina/tor-browser-${TOR_VERSION}"
  fi
  ln -sfn "tor-browser-${TOR_VERSION}" /opt/tishina/tor-browser
  chown -R root:root "/opt/tishina/tor-browser-${TOR_VERSION}"
  chmod -R go-w "/opt/tishina/tor-browser-${TOR_VERSION}"

  cat > /usr/local/bin/tishina-tor-browser <<'TOR_LAUNCHER'
#!/usr/bin/env bash
set -Eeuo pipefail
seed="/opt/tishina/tor-browser"
user_dir="${XDG_DATA_HOME:-${HOME}/.local/share}/tishina/tor-browser"
if [[ ! -x "${user_dir}/Browser/start-tor-browser" ]]; then
  install -d -m 0700 "${user_dir}"
  cp -a "${seed}/." "${user_dir}/"
fi
exec "${user_dir}/Browser/start-tor-browser" --detach "$@"
TOR_LAUNCHER
  chmod 0755 /usr/local/bin/tishina-tor-browser

  install -d -m 0755 /usr/share/applications
  cat > /usr/share/applications/tishina-tor-browser.desktop <<'TOR_DESKTOP'
[Desktop Entry]
Name=Tor Browser
Comment=Browse the web privately with Tor
Exec=/usr/local/bin/tishina-tor-browser %u
Terminal=false
Type=Application
Icon=applications-internet
Categories=Network;WebBrowser;
StartupNotify=true
MimeType=text/html;x-scheme-handler/http;x-scheme-handler/https;
TOR_DESKTOP
fi

log "Configuring system DNS over TLS with AdGuard DNS"
install -d -m 0755 /etc/systemd/resolved.conf.d /etc/NetworkManager/conf.d
cat > /etc/systemd/resolved.conf.d/90-tishina-adguard.conf <<'DNS_CONFIG'
[Resolve]
DNS=94.140.14.14#dns.adguard-dns.com 94.140.15.15#dns.adguard-dns.com
FallbackDNS=
Domains=~.
DNSOverTLS=yes
DNSSEC=allow-downgrade
DNS_CONFIG
cat > /etc/NetworkManager/conf.d/90-tishina-resolved.conf <<'NM_CONFIG'
[main]
dns=systemd-resolved
NM_CONFIG
cat > /etc/NetworkManager/conf.d/99-tishina-mac.conf <<'NM_MAC_CONFIG'
[device]
wifi.scan-rand-mac-address=yes

[connection]
wifi.cloned-mac-address=random
ethernet.cloned-mac-address=random
NM_MAC_CONFIG
if [[ -e /etc/resolv.conf && ! -L /etc/resolv.conf ]]; then
  cp -n /etc/resolv.conf /etc/resolv.conf.tishina-backup
fi
ln -sfn /run/systemd/resolve/stub-resolv.conf /etc/resolv.conf

log "Disabling IPv6 and automatic swap"
install -d -m 0755 /etc/sysctl.d
cat > /etc/sysctl.d/99-tishina-hardening.conf <<'SYSCTL_HARDENING'
net.ipv6.conf.all.disable_ipv6=1
net.ipv6.conf.default.disable_ipv6=1
net.ipv6.conf.lo.disable_ipv6=1
fs.suid_dumpable=0
SYSCTL_HARDENING

install -d -m 0755 /etc/security/limits.d
cat > /etc/security/limits.d/99-tishina-nocore.conf <<'NOCORE_LIMITS'
* hard core 0
* soft core 0
NOCORE_LIMITS

log "Configuring UTC and disabling systemd time synchronization"
[[ -f /usr/share/zoneinfo/Etc/UTC ]] || die "UTC timezone data is missing."
printf 'Etc/UTC\n' > /etc/timezone
ln -sfn /usr/share/zoneinfo/Etc/UTC /etc/localtime
if [[ -f /lib/systemd/system/systemd-timesyncd.service ||
  -f /usr/lib/systemd/system/systemd-timesyncd.service ||
  -f /etc/systemd/system/systemd-timesyncd.service ]]; then
  systemctl --root=/ disable systemd-timesyncd.service
else
  log "systemd-timesyncd.service is not installed."
fi

cat > /etc/systemd/system/tishina-noswap.service <<'NOSWAP_UNIT'
[Unit]
Description=Disable active swap
DefaultDependencies=no
Requires=local-fs.target
After=local-fs.target
Before=sysinit.target

[Service]
Type=oneshot
ExecStart=/usr/sbin/swapoff -a
RemainAfterExit=yes

[Install]
WantedBy=sysinit.target
NOSWAP_UNIT

log "Preparing UFW defaults without applying firewall rules in the build host"
install -d -m 0755 /etc/ufw
set_ufw_enabled() {
  local value=$1
  if grep -q '^ENABLED=' /etc/ufw/ufw.conf; then
    sed -i "s/^ENABLED=.*/ENABLED=${value}/" /etc/ufw/ufw.conf
  else
    printf 'ENABLED=%s\n' "${value}" >> /etc/ufw/ufw.conf
  fi
}
if [[ -f /etc/ufw/ufw.conf ]]; then
  set_ufw_enabled no
else
  printf 'ENABLED=no\n' > /etc/ufw/ufw.conf
fi
if [[ -f /etc/default/ufw ]]; then
  sed -i 's/^IPV6=.*/IPV6=yes/' /etc/default/ufw
fi
ufw default deny incoming
ufw default deny outgoing
ufw default deny routed
python3 - <<'UFW_TOR_RULES'
from pathlib import Path

for path, chain in (
    (Path("/etc/ufw/before.rules"), "ufw-before-output"),
    (Path("/etc/ufw/before6.rules"), "ufw6-before-output"),
):
    rule = f"-A {chain} -m owner --uid-owner debian-tor -j ACCEPT"
    anchor = f"-A {chain} -o lo -j ACCEPT"
    text = path.read_text(encoding="utf-8")
    if rule not in text:
        if text.count(anchor) != 1:
            raise SystemExit(f"Unexpected UFW output rules in {path}")
        path.write_text(text.replace(anchor, f"{anchor}\n{rule}", 1), encoding="utf-8")
UFW_TOR_RULES
set_ufw_enabled yes

install -d -m 0755 /etc/tishina
cat > /etc/tishina/tor-lockdown.nft <<'TOR_FIREWALL'
table inet tishina_tor_lockdown {
  chain output {
    type filter hook output priority -200; policy drop;
    udp dport 123 drop
    oifname "lo" accept
    meta skuid "debian-tor" accept
  }
  chain forward {
    type filter hook forward priority -200; policy drop;
  }
}
TOR_FIREWALL

cat > /etc/systemd/system/tishina-tor-lockdown.service <<'TOR_FIREWALL_UNIT'
[Unit]
Description=Tishina Tor-only outbound firewall
DefaultDependencies=no
Requires=local-fs.target
After=local-fs.target
Before=network-pre.target NetworkManager.service systemd-networkd.service systemd-resolved.service docker.service ufw.service portmaster.service tor@default.service
Wants=network-pre.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f /etc/tishina/tor-lockdown.nft

[Install]
WantedBy=multi-user.target
TOR_FIREWALL_UNIT

cat > /etc/systemd/system/tishina-ipv6-firewall.service <<'IPV6_FIREWALL_UNIT'
[Unit]
Description=Set IPv6 firewall policies to drop
DefaultDependencies=no
Requires=ufw.service
After=ufw.service
Before=network-pre.target NetworkManager.service systemd-networkd.service systemd-resolved.service docker.service portmaster.service tor@default.service
ConditionPathExists=/proc/sys/net/ipv6/conf/all/disable_ipv6

[Service]
Type=oneshot
ExecStart=/usr/sbin/ip6tables -P INPUT DROP
ExecStart=/usr/sbin/ip6tables -P FORWARD DROP
ExecStart=/usr/sbin/ip6tables -P OUTPUT DROP
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
IPV6_FIREWALL_UNIT

for service in NetworkManager.service systemd-networkd.service systemd-resolved.service docker.service ufw.service portmaster.service tor@default.service; do
  install -d -m 0755 "/etc/systemd/system/${service}.d"
  cat > "/etc/systemd/system/${service}.d/90-tishina-tor-lockdown.conf" <<'TOR_FIREWALL_DEPENDENCY'
[Unit]
Requires=tishina-tor-lockdown.service
After=tishina-tor-lockdown.service
TOR_FIREWALL_DEPENDENCY
done

for service in NetworkManager.service systemd-networkd.service systemd-resolved.service docker.service portmaster.service tor@default.service; do
  cat > "/etc/systemd/system/${service}.d/91-tishina-ipv6-firewall.conf" <<'IPV6_FIREWALL_DEPENDENCY'
[Unit]
Requires=tishina-ipv6-firewall.service
After=tishina-ipv6-firewall.service
IPV6_FIREWALL_DEPENDENCY
done

install -d -m 0755 /etc/systemd/system/portmaster.service.d
cat > /etc/systemd/system/portmaster.service.d/90-tishina-ufw.conf <<'PORTMASTER_UFW_ORDER'
[Unit]
Wants=ufw.service
After=ufw.service
PORTMASTER_UFW_ORDER

log "Installing Tishina Search and configuring Docker auto-start"
install -d -m 0755 "${WEB_ROOT}" "${SEARCH_ROOT}"
install -d -m 0755 "${SEARCH_ROOT}/searxng"
install -d -m 0755 /usr/share/tishina
if [[ "${TISHINA_UNSIGNED_IMAGE:-0}" != "1" ]]; then
  install -m 0644 "${RELEASE_PUBLIC_KEY}" /usr/share/tishina/release-public-key.asc
fi
cp -a "${APP_DIR}/dist/." "${WEB_ROOT}/"
install -m 0644 "${APP_DIR}/searxng/settings.yml" "${SEARCH_ROOT}/searxng/settings.yml"
cp -a "${APP_DIR}/nginx" "${SEARCH_ROOT}/nginx"
python3 - "${SEARCH_ROOT}/searxng/settings.yml" "${SEARCH_ROOT}/nginx/searxng.conf" <<'SEARCH_CONFIG'
import pathlib
import sys

settings_path = pathlib.Path(sys.argv[1])
settings = settings_path.read_text(encoding="utf-8")
replacements = {
    '  bind_address: "0.0.0.0"': '  bind_address: "127.0.0.1"',
    '  port: 8080': '  port: 8081',
    'outgoing:\n': 'outgoing:\n  proxies:\n    all://:\n      - socks5h://127.0.0.1:9050\n  using_tor_proxy: true\n',
}
if "  proxies:" in settings or "  using_tor_proxy:" in settings:
    raise SystemExit("SearXNG proxy settings already exist; review the template.")
for old, new in replacements.items():
    if settings.count(old) != 1:
        raise SystemExit(f"Unexpected SearXNG settings: {old!r}")
    settings = settings.replace(old, new, 1)
settings_path.write_text(settings, encoding="utf-8")

gateway_path = pathlib.Path(sys.argv[2])
gateway = gateway_path.read_text(encoding="utf-8")
for old, new in {
    "    listen 8080;": "    listen 127.0.0.1:8080;",
    "proxy_pass http://searxng:8080;": "proxy_pass http://127.0.0.1:8081;",
    "    location / {\n": """    location = /_tishina_tor_guard {
        internal;
        proxy_pass http://127.0.0.1:8082/check?;
        proxy_pass_request_body off;
        proxy_pass_request_headers off;
        proxy_set_header Content-Length "";
    }

    location / {
        auth_request /_tishina_tor_guard;
""",
    '        add_header Access-Control-Allow-Headers "Accept" always;':
        '        add_header Access-Control-Allow-Headers "Accept" always;\n'
        '        add_header Access-Control-Expose-Headers "X-Tishina-Tor-Ready" always;\n'
        '        add_header X-Tishina-Tor-Ready "1" always;',
}.items():
    if gateway.count(old) != 1:
        raise SystemExit(f"Unexpected search gateway configuration: {old!r}")
    gateway = gateway.replace(old, new, 1)
gateway_path.write_text(gateway, encoding="utf-8")
SEARCH_CONFIG

cat > "${SEARCH_ROOT}/docker-compose.yml" <<'TOR_SEARCH_COMPOSE'
services:
  searxng:
    image: docker.io/searxng/searxng@sha256:faa7118f9167c2c1e09a3fbb9bd87eee0905d76456d297e62e815646afc97037
    container_name: tishina-searxng
    restart: "no"
    network_mode: host
    volumes:
      - ./searxng/settings.runtime.yml:/etc/searxng/settings.yml:ro
    environment:
      BIND_ADDRESS: "127.0.0.1:8081"
      SEARXNG_BASE_URL: "http://localhost:8080/"
      SEARXNG_LIMITER: "false"
      SEARXNG_PUBLIC_INSTANCE: "false"
      SEARXNG_IMAGE_PROXY: "false"
      SEARXNG_METHOD: "GET"
    cap_drop:
      - ALL
    cap_add:
      - CHOWN
      - SETGID
      - SETUID
      - DAC_OVERRIDE

  gateway:
    image: nginx:1.27-alpine
    container_name: tishina-searxng-gateway
    restart: "no"
    network_mode: host
    depends_on:
      - searxng
    volumes:
      - ./nginx/searxng.conf:/etc/nginx/conf.d/default.conf:ro
TOR_SEARCH_COMPOSE

chown -R root:root /opt/tishina
chmod -R go-w /opt/tishina
install -m 0755 "${SCRIPT_DIR}/prepare_search_key.sh" /usr/local/sbin/tishina-search-prepare

cat > /etc/nginx/sites-available/tishina-app <<'NGINX_SITE'
server {
    listen 127.0.0.1:4173;
    server_name localhost;
    root /opt/tishina/web;
    index index.html;

    add_header Referrer-Policy "no-referrer" always;
    add_header X-Content-Type-Options "nosniff" always;

    location = /_tishina/drop-caches {
        if ($host != 127.0.0.1) { return 403; }
        if ($http_origin != "http://127.0.0.1:4173") { return 403; }
        if ($http_x_tishina_reset != "1") { return 403; }
        limit_except POST { deny all; }
        proxy_pass http://unix:/run/tishina-cache/control.sock:;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
NGINX_SITE
ln -sfn /etc/nginx/sites-available/tishina-app /etc/nginx/sites-enabled/tishina-app
nginx -t

cat > /usr/local/sbin/tishina-drop-caches <<'DROP_CACHES'
#!/usr/bin/python3
import grp
import http.server
import logging
import os
import socketserver

socket_path = "/run/tishina-cache/control.sock"


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        if (self.path != "/_tishina/drop-caches"
                or self.headers.get("Origin") != "http://127.0.0.1:4173"
                or self.headers.get("X-Tishina-Reset") != "1"):
            self.send_error(403)
            return
        try:
            os.sync()
            with open("/proc/sys/vm/drop_caches", "w", encoding="ascii") as control:
                control.write("3\n")
        except OSError:
            logging.exception("Could not drop kernel caches")
            self.send_error(500)
            return
        self.send_response(204)
        self.end_headers()

    def log_message(self, format, *args):
        logging.info(format, *args)


logging.basicConfig(level=logging.INFO)
if os.path.exists(socket_path):
    os.unlink(socket_path)
with socketserver.UnixStreamServer(socket_path, Handler) as server:
    os.chown(socket_path, 0, grp.getgrnam("www-data").gr_gid)
    os.chmod(socket_path, 0o660)
    server.serve_forever()
DROP_CACHES
chmod 0755 /usr/local/sbin/tishina-drop-caches

cat > /etc/systemd/system/tishina-drop-caches.service <<'DROP_CACHES_UNIT'
[Unit]
Description=Tishina kernel cache reset helper
After=local-fs.target

[Service]
Type=simple
RuntimeDirectory=tishina-cache
RuntimeDirectoryMode=0755
ExecStart=/usr/local/sbin/tishina-drop-caches
Restart=on-failure
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
DROP_CACHES_UNIT

cat > /usr/local/sbin/tishina-search-compose <<'COMPOSE_RUNNER'
#!/usr/bin/env bash
set -Eeuo pipefail
cd /opt/tishina/search
if docker compose version >/dev/null 2>&1; then
  exec docker compose -f docker-compose.yml "$@"
elif command -v docker-compose >/dev/null 2>&1; then
  exec docker-compose -f docker-compose.yml "$@"
fi
printf 'Docker Compose is not installed.\n' >&2
exit 127
COMPOSE_RUNNER
chmod 0755 /usr/local/sbin/tishina-search-compose

cat > /usr/local/sbin/tishina-tor-guard <<'TOR_GUARD'
#!/usr/bin/env python3
# Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import socket
import sys


def tor_ready():
    try:
        with socket.create_connection(("127.0.0.1", 9050), timeout=2) as socks:
            socks.sendall(b"\x05\x01\x00")
            reply = b""
            while len(reply) < 2:
                part = socks.recv(2 - len(reply))
                if not part:
                    return False
                reply += part
            if reply != b"\x05\x00":
                return False

        cookie = Path("/run/tor/control.authcookie").read_bytes()
        if len(cookie) != 32:
            return False
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as control:
            control.settimeout(2)
            control.connect("/run/tor/tishina-control")
            stream = control.makefile("rb")
            control.sendall(b"AUTHENTICATE " + cookie.hex().encode("ascii") + b"\r\n")
            if stream.readline(4096) != b"250 OK\r\n":
                return False
            control.sendall(b"GETINFO status/bootstrap-phase\r\n")
            ready = False
            for _ in range(32):
                line = stream.readline(4096)
                if not line:
                    return False
                if line.startswith(b"250-status/bootstrap-phase="):
                    ready = bool(re.search(rb"(?:^| )PROGRESS=100(?: |$)", line.strip()))
                if line == b"250 OK\r\n":
                    return ready
                if not line.startswith(b"250-"):
                    return False
    except OSError as error:
        print(f"Tor readiness check failed: {error}", file=sys.stderr)
    return False


class Guard(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/check":
            self.send_response(404)
        else:
            self.send_response(204 if tor_ready() else 403)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8082), Guard).serve_forever()
TOR_GUARD
chmod 0755 /usr/local/sbin/tishina-tor-guard

cat > /etc/systemd/system/tishina-tor-guard.service <<'TOR_GUARD_UNIT'
[Unit]
Description=Tishina local Tor readiness guard
Requires=tor@default.service tishina-tor-lockdown.service
After=tor@default.service tishina-tor-lockdown.service
BindsTo=tor@default.service tishina-tor-lockdown.service

[Service]
DynamicUser=yes
SupplementaryGroups=debian-tor
ExecStart=/usr/local/sbin/tishina-tor-guard
Restart=on-failure
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
RestrictAddressFamilies=AF_UNIX AF_INET
TOR_GUARD_UNIT

cat > /etc/systemd/system/tishina-search.service <<'SEARCH_UNIT'
[Unit]
Description=Tishina local SearXNG search services
Requires=docker.service tishina-tor-lockdown.service tor@default.service tishina-tor-guard.service
After=docker.service tishina-tor-lockdown.service tor@default.service tishina-tor-guard.service network-online.target
BindsTo=tor@default.service tishina-tor-lockdown.service tishina-tor-guard.service
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/tishina/search
ExecStartPre=/usr/local/sbin/tishina-search-prepare
ExecStart=/usr/local/sbin/tishina-search-compose up -d --force-recreate
ExecStop=/usr/local/sbin/tishina-search-compose down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
SEARCH_UNIT

if docker compose version >/dev/null 2>&1; then
  docker compose -f "${SEARCH_ROOT}/docker-compose.yml" config >/dev/null
elif command -v docker-compose >/dev/null 2>&1; then
  docker-compose -f "${SEARCH_ROOT}/docker-compose.yml" config >/dev/null
else
  die "Docker Compose could not be invoked for configuration validation."
fi

log "Configuring installed browsers to use Tor"
cat > "${TEMP_DIR}/browser-policies.json" <<'BROWSER_POLICY'
{
  "policies": {
    "Homepage": {
      "URL": "http://127.0.0.1:4173/",
      "StartPage": "homepage",
      "Locked": false
    },
    "Proxy": {
      "Mode": "manual",
      "SOCKSProxy": "127.0.0.1:9050",
      "SOCKSVersion": 5,
      "UseProxyForDNS": true,
      "Passthrough": "localhost, 127.0.0.1, ::1",
      "Locked": true
    },
    "Preferences": {
      "network.proxy.socks_remote_dns": { "Value": true, "Status": "locked" },
      "network.trr.mode": { "Value": 5, "Status": "locked" },
      "media.peerconnection.enabled": { "Value": true, "Status": "locked" },
      "media.peerconnection.ice.proxy_only_if_behind_proxy": { "Value": true, "Status": "locked" },
      "media.peerconnection.ice.default_address_only": { "Value": true, "Status": "locked" }
    },
    "OverrideFirstRunPage": "",
    "DisableTelemetry": true
  }
}
BROWSER_POLICY
if command -v librewolf >/dev/null 2>&1; then
  install -d -m 0755 /usr/lib/librewolf/distribution
  install -m 0644 "${TEMP_DIR}/browser-policies.json" /usr/lib/librewolf/distribution/policies.json
fi
if command -v firefox-esr >/dev/null 2>&1; then
  install -d -m 0755 /etc/firefox-esr/policies /usr/lib/firefox-esr/distribution
  install -m 0644 "${TEMP_DIR}/browser-policies.json" /etc/firefox-esr/policies/policies.json
  install -m 0644 "${TEMP_DIR}/browser-policies.json" /usr/lib/firefox-esr/distribution/policies.json
fi

log "Configuring Tor daemon for explicit per-app use"
install -d -m 0755 /etc/tor/torrc.d
if ! grep -Fqx 'Include /etc/tor/torrc.d/*.conf' /etc/tor/torrc; then
  printf '\nInclude /etc/tor/torrc.d/*.conf\n' >> /etc/tor/torrc
fi
cat > /etc/tor/torrc.d/90-tishina.conf <<'TOR_CONFIG'
SocksPort 127.0.0.1:9050 IsolateSOCKSAuth
ControlSocket /run/tor/tishina-control
ControlSocketsGroupWritable 1
CookieAuthentication 1
CookieAuthFile /run/tor/control.authcookie
CookieAuthFileGroupReadable 1
TOR_CONFIG

if [[ "${YGGDRASIL_SUPPORTED}" -eq 1 ]]; then
  log "Installing per-device Yggdrasil identity and private-mesh enrollment"
  cat > /usr/local/sbin/tishina-yggdrasil-init <<'YGG_INIT'
#!/usr/bin/env bash
set -Eeuo pipefail
config="/etc/yggdrasil.conf"
if [[ -s "${config}" ]]; then
  exit 0
fi
temporary="$(mktemp /etc/yggdrasil.conf.XXXXXX)"
trap 'rm -f -- "$temporary"' EXIT
yggdrasil -genconf -json |
  jq '
    .Peers = []
    | .Listen = []
    | .MulticastInterfaces = []
    | .GroupPassword = ""
    | .NodeInfoPrivacy = true
  ' > "${temporary}"
chmod 0600 "${temporary}"
mv -f -- "${temporary}" "${config}"
trap - EXIT
YGG_INIT
  chmod 0750 /usr/local/sbin/tishina-yggdrasil-init

  cat > /usr/local/sbin/tishina-mesh-enroll <<'MESH_ENROLL'
#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

[[ ${EUID} -eq 0 ]] || die "Run with sudo: sudo tishina-mesh-enroll"
if systemctl is-active --quiet tishina-tor-lockdown.service ||
  nft list table inet tishina_tor_lockdown >/dev/null 2>&1; then
  die "Yggdrasil enrollment is disabled while Tor-only firewall rules are active."
fi
if ! command -v systemd-detect-virt >/dev/null ||
  systemd-detect-virt --quiet --chroot; then
  die "Run this enrollment command after booting the installed system, not inside a build chroot."
fi

version="$(yggdrasil -version 2>&1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)"
[[ -n "${version}" ]] && dpkg --compare-versions "${version}" ge 0.5.14 ||
  die "Yggdrasil 0.5.14 or newer is required for private GroupPassword networks."

config="/etc/yggdrasil.conf"
[[ -s "${config}" ]] || /usr/local/sbin/tishina-yggdrasil-init
temporary_dir="$(mktemp -d)"
trap 'rm -rf -- "$temporary_dir"' EXIT
password_file="${temporary_dir}/group-password"
peer_file="${temporary_dir}/peers"
key_file="${temporary_dir}/allowed-keys"
: > "${peer_file}"
: > "${key_file}"

read -r -s -p "Private mesh group password (at least 32 non-space characters): " password
printf '\n'
read -r -s -p "Confirm group password: " password_confirm
printf '\n'
[[ "${password}" == "${password_confirm}" ]] || die "The passwords did not match."
[[ ${#password} -ge 32 && ! "${password}" =~ [[:space:]] ]] ||
  die "Use at least 32 characters without whitespace."
printf '%s' "${password}" > "${password_file}"
unset password password_confirm

printf 'Enter each outbound TLS/QUIC peer URI with its pinned 64-hex public key.\n'
printf 'Format: tls://peer.example:12345?key=<64-hex-key>\n'
while true; do
  read -r -p "Peer URI (blank when finished): " peer_uri
  [[ -z "${peer_uri}" ]] && break
  [[ "${peer_uri}" =~ ^(tls|quic)://[^[:space:]?]+:[0-9]+\?key=[0-9A-Fa-f]{64}$ ]] ||
    die "Peer URI must use tls:// or quic:// and include ?key=<64-hex-public-key>."
  printf '%s\n' "${peer_uri}" >> "${peer_file}"
done
[[ -s "${peer_file}" ]] || die "Add at least one pinned outbound peer."

read -r -p "Accept inbound TLS peerings on port 12345 (requires pinned peer keys)? [y/N] " inbound
if [[ "${inbound}" =~ ^[Yy]$ ]]; then
  printf 'Enter each authorized remote Yggdrasil public key (64 hex characters).\n'
  while true; do
    read -r -p "Allowed public key (blank when finished): " public_key
    [[ -z "${public_key}" ]] && break
    [[ "${public_key}" =~ ^[0-9A-Fa-f]{64}$ ]] ||
      die "A Yggdrasil public key must be exactly 64 hexadecimal characters."
    printf '%s\n' "${public_key,,}" >> "${key_file}"
  done
  [[ -s "${key_file}" ]] || die "Inbound peering requires at least one allowed public key."
  listen_json='["tls://[::]:12345"]'
else
  listen_json='[]'
fi

peer_json="$(jq -Rsc 'split("\n") | map(select(length > 0))' "${peer_file}")"
key_json="$(jq -Rsc 'split("\n") | map(select(length > 0))' "${key_file}")"
backup="${temporary_dir}/yggdrasil.conf.backup"
cp -p "${config}" "${backup}"
new_config="${temporary_dir}/yggdrasil.conf"
jq \
  --argjson peers "${peer_json}" \
  --argjson allowed "${key_json}" \
  --argjson listen "${listen_json}" \
  --rawfile group "${password_file}" \
  '
    .Peers = $peers
    | .AllowedPublicKeys = $allowed
    | .Listen = $listen
    | .MulticastInterfaces = []
    | .GroupPassword = ($group | rtrimstr("\n"))
    | .NodeInfoPrivacy = true
  ' "${config}" > "${new_config}"
yggdrasil -normaliseconf -useconffile "${new_config}" >/dev/null ||
  die "Yggdrasil rejected the generated configuration."
install -m 0600 "${new_config}" "${config}"

firewall_opened=0
if [[ "${inbound}" =~ ^[Yy]$ ]]; then
  if ! ufw status | grep -q '^Status: active'; then
    install -m 0600 "${backup}" "${config}"
    die "UFW is not active; refusing to open the peer listener."
  fi
  ufw allow in 12345/tcp comment 'Tishina Yggdrasil peer listener'
  firewall_opened=1
fi

if ! systemctl enable --now yggdrasil.service; then
  install -m 0600 "${backup}" "${config}"
  if [[ "${firewall_opened}" -eq 1 ]]; then
    ufw delete allow in 12345/tcp || true
  fi
  die "Yggdrasil failed to start; the previous configuration was restored."
fi

printf '\nPrivate mesh configured. Share this node public key with authorized peers using a trusted channel.\n'
yggdrasilctl getSelf
MESH_ENROLL
  chmod 0750 /usr/local/sbin/tishina-mesh-enroll

  cat > /etc/systemd/system/tishina-yggdrasil-init.service <<'YGG_UNIT'
[Unit]
Description=Generate this device's Yggdrasil identity
Before=yggdrasil.service
ConditionPathExists=!/etc/yggdrasil.conf

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/tishina-yggdrasil-init
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
YGG_UNIT
fi
rm -f /etc/yggdrasil.conf

log "Applying Tishina OS branding and dark desktop defaults"
python3 - /etc/os-release <<'PY'
import os
import re
import sys
import tempfile

path = os.path.realpath(sys.argv[1])
with open(path, encoding="utf-8") as source:
    lines = source.readlines()

values = {
    "NAME": '"Tishina OS"',
    "PRETTY_NAME": '"Tishina OS"',
    "TISHINA_CREATOR": '"Tishina-OS Project"',
}
for key, value in values.items():
    pattern = re.compile(rf"^{key}=")
    for index, line in enumerate(lines):
        if pattern.match(line):
            lines[index] = f"{key}={value}\n"
            break
    else:
        lines.append(f"{key}={value}\n")

fd, temporary = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".os-release.")
try:
    with os.fdopen(fd, "w", encoding="utf-8") as target:
        target.writelines(lines)
    os.chmod(temporary, os.stat(path).st_mode & 0o777)
    os.replace(temporary, path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
PY
printf 'Tishina OS\n' > /etc/issue

install -d -m 0755 /usr/share/backgrounds/tishina
cat > /usr/share/backgrounds/tishina/obsidian.svg <<'WALLPAPER'
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#080c12"/>
      <stop offset="1" stop-color="#17212b"/>
    </linearGradient>
    <radialGradient id="glow">
      <stop offset="0" stop-color="#164e63" stop-opacity=".55"/>
      <stop offset="1" stop-color="#164e63" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#background)"/>
  <ellipse cx="1450" cy="400" rx="700" ry="600" fill="url(#glow)"/>
  <text x="160" y="790" fill="#e2e8f0" font-family="sans-serif" font-size="54" letter-spacing="10">TISHINA OS</text>
</svg>
WALLPAPER

install -d -m 0755 /etc/dconf/profile /etc/dconf/db/local.d
if [[ ! -f /etc/dconf/profile/user ]]; then
  printf 'user-db:user\nsystem-db:local\n' > /etc/dconf/profile/user
elif ! grep -Fqx 'system-db:local' /etc/dconf/profile/user; then
  printf '\nsystem-db:local\n' >> /etc/dconf/profile/user
fi
cat > /etc/dconf/db/local.d/90-tishina <<'DCONF_DEFAULTS'
[org/gnome/desktop/interface]
gtk-theme='Adwaita-dark'
icon-theme='Adwaita'
color-scheme='prefer-dark'

[org/gnome/desktop/background]
picture-uri='file:///usr/share/backgrounds/tishina/obsidian.svg'
picture-uri-dark='file:///usr/share/backgrounds/tishina/obsidian.svg'

[org/cinnamon/desktop/interface]
gtk-theme='Adwaita-dark'
icon-theme='Adwaita'

[org/cinnamon/desktop/wm/preferences]
theme='Adwaita-dark'

[org/cinnamon/desktop/background]
picture-uri='file:///usr/share/backgrounds/tishina/obsidian.svg'
DCONF_DEFAULTS
dconf update

python3 - /etc/default/grub <<'PY'
import os
import shlex
import sys
import tempfile

path = sys.argv[1]
with open(path, encoding="utf-8") as source:
    lines = source.readlines()

for index, line in enumerate(lines):
    stripped = line.lstrip()
    if not stripped.startswith("GRUB_CMDLINE_LINUX_DEFAULT="):
        continue
    raw_value = stripped.split("=", 1)[1].strip()
    values = shlex.split(raw_value)
    options = shlex.split(values[0]) if values else []
    for option in ("quiet", "splash"):
        if option not in options:
            options.append(option)
    lines[index] = f"GRUB_CMDLINE_LINUX_DEFAULT={shlex.quote(' '.join(options))}\n"
    break
else:
    lines.append("GRUB_CMDLINE_LINUX_DEFAULT='quiet splash'\n")

fd, temporary = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".grub.")
try:
    with os.fdopen(fd, "w", encoding="utf-8") as target:
        target.writelines(lines)
    os.chmod(temporary, os.stat(path).st_mode & 0o777)
    os.replace(temporary, path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
PY
if command -v plymouth-set-default-theme >/dev/null 2>&1; then
  plymouth-set-default-theme spinner
fi
if command -v update-initramfs >/dev/null 2>&1; then
  update-initramfs -u -k all || printf 'WARNING: initramfs update will need review in Cubic.\n' >&2
fi

log "Enabling services for the installed system"
systemctl --root=/ enable systemd-resolved.service
systemctl --root=/ enable ufw.service
systemctl --root=/ mask nftables.service
systemctl --root=/ mask swap.target
systemctl --root=/ enable tishina-noswap.service
systemctl --root=/ enable tishina-ipv6-firewall.service
systemctl --root=/ enable tishina-drop-caches.service
systemctl --root=/ enable tishina-tor-lockdown.service
systemctl --root=/ enable docker.service
systemctl --root=/ enable nginx.service
systemctl --root=/ enable tishina-search.service
systemctl --root=/ enable tor@default.service
if [[ "${PORTMASTER_INSTALLED}" -eq 1 ]]; then
  systemctl --root=/ enable portmaster.service
fi
if [[ "${YGGDRASIL_SUPPORTED}" -eq 1 ]]; then
  systemctl --root=/ enable tishina-yggdrasil-init.service
fi
if [[ -f /lib/systemd/system/yggdrasil.service ||
  -f /usr/lib/systemd/system/yggdrasil.service ||
  -f /etc/systemd/system/yggdrasil.service ]]; then
  systemctl --root=/ disable yggdrasil.service
fi

cat <<'FINISHED'

Tishina OS base configuration is staged.

After installation:
  1. Open Firefox ESR or LibreWolf; its homepage is http://127.0.0.1:4173/.
  2. Check services with: systemctl status tishina-tor-lockdown tishina-search tor@default ufw
     If Portmaster was installed, also check: systemctl status portmaster

Direct networking and Yggdrasil enrollment are blocked by the Tor-only firewall.
This configuration is unverified and does not guarantee anonymity or prevent every leak.
FINISHED

mkdir -p /opt/tishina /usr/share/doc/tishina-os
[ -f /tmp/tishina-input/THIRD-PARTY-LICENSES.md ] && install -m 0644 /tmp/tishina-input/THIRD-PARTY-LICENSES.md /opt/tishina/THIRD-PARTY-LICENSES.md && install -m 0644 /tmp/tishina-input/THIRD-PARTY-LICENSES.md /usr/share/doc/tishina-os/THIRD-PARTY-LICENSES.md || true
[ -f /tmp/tishina-input/LICENSE ] && install -m 0644 /tmp/tishina-input/LICENSE /opt/tishina/LICENSE && install -m 0644 /tmp/tishina-input/LICENSE /usr/share/doc/tishina-os/LICENSE || true
