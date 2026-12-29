# Tishina OS build suite

This suite prepares a Linux Mint or Debian-based Cubic chroot with Tishina
branding, Firefox ESR or LibreWolf, Tor, optional Safing Portmaster and private-mesh tools,
Docker, and the local Tishina Search web app. The original customization
script can be used with Cubic; `make_iso.sh` also configures live-build to
produce a Debian Bookworm hybrid ISO.

## Automated ISO build

On a disposable Debian Bookworm amd64 build machine, install Node.js 22,
live-build, debootstrap, xorriso, squashfs-tools, skopeo, Python 3, and the
Syslinux/GRUB tools. Then run as root:

```bash
bash tishina-os-builder/make_iso.sh
```

The script builds the web app in a temporary workspace and writes
`Tishina-OS-amd64.iso` plus `.sha3-512` and `.sha256` files in the workspace
root. It refuses to overwrite existing outputs and reports the retained
live-build directory; use live-build's cleanup before removing it. It downloads
the search container images during the build so the configured firewall does
not require them to be pulled at runtime. Temporary copies of the chroot inputs
increase peak disk usage; the build needs sufficient free space.

The host needs network access and DNS for Debian repositories, `npm ci`, and
the SearXNG and gateway image downloads; failures can still stop the build.
Live-build downloads Debian packages directly from the official mirrors, so
network access and DNS must also work inside the chroot. Required packages are
installed before the customization hook.

The ISO uses Firefox ESR and includes Debian `non-free-firmware`. In offline
chroot mode the LibreWolf repository, Portmaster and Tor Browser downloads are
skipped. Yggdrasil is optional and can only be installed from the local APT
cache; the mesh tools require version 0.5.14 or newer. Debian Bookworm's 0.4.7
package is too old for those tools. Firefox ESR and LibreWolf, when installed,
receive the same Tor proxy and WebRTC preferences; these settings are not a
substitute for privacy testing.

The `Build Tishina OS ISO` workflow can also be started manually with a new
release tag. Images larger than 1.9 GiB are uploaded as numbered
`.iso.part001`, `.iso.part002`, etc. Download all
parts and reconstruct the image in order before verifying its checksums:

```bash
cat Tishina-OS-amd64.iso.part[0-9][0-9][0-9] > Tishina-OS-amd64.iso
sha256sum --check Tishina-OS-amd64.iso.sha256
```

Verify SHA3-512 as shown in the integrity-seal section below, using the
`.iso.sha3-512` file. These automated images are **unsigned** and contain no
release verification key. Checksums do not prove authenticity. The build does
not itself test booting, installation, or privacy protections; verify these in
an isolated environment before use. Secure Boot may need to be disabled.

## Important security notes

- SearXNG's secret is generated locally before its first start and stored only
  in an ignored runtime settings file. The browser does not receive a shared
  signing key. Image and favicon proxy endpoints are disabled to prevent
  attacker-controlled search results from making the local service fetch
  arbitrary URLs; image/video previews therefore remain hidden.
- The search gateway accepts browser requests only from the local Tishina
  development and preview origins. Keep its published port bound to loopback.
- The master script refuses to run outside a Cubic chroot by default. It
  changes package and system configuration in that chroot and enables services
  for the resulting image. Do not bypass this guard on a daily-use computer.
- The image does **not** contain a shared Yggdrasil password or node private
  key. When supported Yggdrasil is available, enrollment is blocked while the
  Tor-only firewall is active; the generated configuration has no peers or listeners.
- The Tor-only nftables service is intended to deny IPv4 and IPv6 output
  except loopback and the `debian-tor` user, and to deny forwarded traffic.
  Outgoing UDP port 123 is dropped before either exception.
  SearXNG uses host networking and the local Tor SOCKS proxy. UFW also denies
  outgoing and routed traffic except loopback and the Tor user. The stock
  `nftables.service` is masked to avoid its default ruleset flush.
- IPv6 is disabled through sysctl, and Live boot also uses `ipv6.disable=1`.
  When IPv6 is available, a service sets the IPv6 INPUT, FORWARD and OUTPUT
  policies to DROP after UFW starts. The Live boot uses `noswap`; the image
  masks `swap.target` and runs `swapoff -a` at startup. These settings do not
  prevent a privileged process from explicitly enabling swap later.
- NetworkManager is configured to randomize Wi-Fi scan and connection MAC
  addresses and Ethernet connection MAC addresses. Device support and explicit
  connection-profile settings can affect whether randomization is applied.
- The system uses UTC and disables `systemd-timesyncd`. No replacement time
  synchronization is configured; an inaccurate clock can break TLS.
- `fs.suid_dumpable=0` disables dumps for non-dumpable privilege transitions,
  and PAM limits set core size to zero for ordinary user sessions. These limits
  do not by themselves cover every system service or external dump handler.
- On the local OS web app, the Silence button also requests a privileged
  helper to sync and drop reclaimable page cache, dentries and inodes. This
  does not erase application memory or securely wipe data on disk. Failure is
  reported in the app and in the helper's systemd journal.
- This configuration has not been validated against leaks, service restarts,
  boot races or conflicting firewall tools. It cannot guarantee anonymity:
  the first Tor relay and network provider can see the device's IP address.
  Root or processes able to assume the Tor user's UID can bypass UID-based
  restrictions. Verify it in an isolated environment before relying on it.
- Safing Portmaster is optional. If its installer download fails, the build
  warns and continues without installing or enabling it; an installation or
  configuration error still fails the build. When downloaded successfully,
  it is installed from Safing's current Debian installer and enabled as a
  system service. Its global filter lists (`TRAC`, `MAL`, `BAD`,
  and `UNBREAK`) are enabled in its initial configuration to block known
  trackers, malware, and unwanted domains. Portmaster's global inbound-block
  option remains off. The Portmaster service is ordered after UFW at boot so
  it can install its rules after UFW initializes. UFW
  remains enabled; Portmaster is an additional application/network filter, not
  a replacement for UFW. These controls cannot guarantee zero telemetry or
  prevent every leak: applications can use hard-coded IPs, unsupported
  protocols, or alternate DNS, and Portmaster cannot filter traffic while its
  service is stopped. Portmaster also manages its own upstream update channel;
  that channel is separate from Tishina's release signatures. Its installer is
  fetched from Safing's latest HTTPS URL without a version/hash pin. Verify the
  active policy on the installed system.
- The firewall blocks direct network access; it does not transparently route
  applications through Tor. Applications must use the system Tor SOCKS proxy.
  Firefox ESR, LibreWolf, Tor Browser, updates and other direct-network programs
  may not work without additional configuration.
- The SHA3-512 file detects changes to an ISO but does not prove who built it.
  For signed Cubic releases, the offline Ed25519 release key signs ISO files
  and manifests; users must
  verify the detached signatures against the embedded public key before using
  an image or update. This build suite has no automatic updater, so signature
  enforcement is not automatic.
- A generated ISO must still be tested in a VM and on representative hardware.
  Review upstream package updates, DNS policy, and peer enrollment before
  distributing it. This script is an image customization baseline, not a
  security certification.

## 1. Prepare the inputs

Use an Ubuntu-based Linux Mint desktop for Cubic. Install Cubic from its
maintained PPA:

```bash
sudo apt-add-repository universe
sudo apt-add-repository ppa:cubic-wizard/release
sudo apt update
sudo apt install --no-install-recommends cubic
```

Then build the web application from the workspace:

```bash
cd project
npm ci
npm run build
```

In the workspace root, stage only the required web files (do not copy
`node_modules`):

```text
project/
  dist/
  docker-compose.yml
  nginx/
  searxng/
tishina-os-builder/
  build_tishina_os.sh
  generate_integrity_seal.sh
  sign_release.sh
  release-public-key.asc
  README_BUILD.md
```

For the Cubic process below, the public key is required. Generate the release
keypair first, while offline,
as described in [Create the offline signing key](#3-create-the-offline-signing-key).
Copy only `release-public-key.asc` into `tishina-os-builder/`; never put the
private key or its USB directory in the build workspace or ISO inputs.

The script expects `project/` and `tishina-os-builder/` to be sibling
directories. If you stage them elsewhere, set `TISHINA_APP_DIR` to the staged
`project` directory before running the build script.

## 2. Customize a Mint ISO with Cubic

1. Download a supported Linux Mint ISO and create a new Cubic project.
2. Proceed to Cubic's **Terminal** page. In the terminal, prepare a staging
   directory:

   ```bash
   mkdir -p /tmp/tishina-input
   cd /tmp/tishina-input
   ```

3. Use Cubic's **Copy files** button to copy the staged `project/` and
   `tishina-os-builder/` directories into `/tmp/tishina-input`, preserving the
   directory names.
4. Confirm the expected files are present, then run:

   ```bash
   bash /tmp/tishina-input/tishina-os-builder/build_tishina_os.sh
   ```

   The script defaults to offline chroot mode: required packages, including
   Firefox ESR and Docker Compose, must already be installed or available in
   the local APT cache. Otherwise it fails with an explicit error. LibreWolf,
   Portmaster and Tor Browser are not downloaded in this mode.

   For a Cubic chroot with working network and DNS, explicitly set
   `TISHINA_OFFLINE_CHROOT=0` to try LibreWolf; Firefox ESR is installed if the
   repository or LibreWolf installation fails. Portmaster and Tor Browser
   downloads are optional; a downloaded Tor Browser archive must still pass
   signature verification. In both modes the script configures UFW and
   Tor-only nftables rules, stages the local search app and SearXNG Compose
   project, and enables services without starting them in the chroot.

5. Return to Cubic's project/options pages. Keep the source distribution's
   kernel and bootloader settings unless you have tested an alternative.
   Generate the ISO and use Cubic's emulator before distributing it.

Yggdrasil enrollment is unavailable with the Tor-only firewall active. Docker
images must already be available locally; Docker cannot pull them directly
while the firewall is active.

## 3. Create the offline signing key

Run these commands from `tishina-os-builder/` on the offline signing machine.
On a trusted machine that is disconnected from the network, mount an encrypted
USB drive formatted with a filesystem that supports Unix permissions (for
example, ext4). Create the signing key directly on that drive:

```bash
bash sign_release.sh init /media/$USER/TISHINA-KEYS/tishina-release-key
```

The target key directory must be empty. GPG prompts for a strong passphrase;
the Ed25519 private key and its fingerprint remain in that directory. Keep the
drive offline and physically secure except when signing. Back it up securely;
loss of the private key prevents signing future releases. Copy the generated
`release-public-key.asc` into `tishina-os-builder/` before running the build.
The signing identity is `Tishina-OS Project (Tishina OS Release Signing)`. The
build embeds the public key at `/usr/share/tishina/release-public-key.asc` and
records `Tishina-OS Project` as `TISHINA_CREATOR` in `/etc/os-release`.

## 4. Sign and verify releases

After Cubic creates the ISO, connect the secure key drive only to the trusted
signing machine and sign the release:

```bash
bash sign_release.sh sign Tishina-OS-v1.0.iso \
  /media/$USER/TISHINA-KEYS/tishina-release-key
```

This writes `Tishina-OS-v1.0.iso.sig`, a SHA-256 checksum manifest named
`Tishina-OS-v1.0.iso.manifest`, and its detached signature
`Tishina-OS-v1.0.iso.manifest.sig`. To sign a separately prepared update
manifest, pass its path as the third argument. Verification checks referenced
files when the manifest uses standard `sha256sum` format; otherwise it checks
the detached signature only. Include the ISO checksum if you want verification
to check the ISO along with the other referenced files. Pass the same manifest
path as the third argument to `sign_release.sh verify`.

Verify both signatures and the manifest checksums before using an image or
update. From the builder directory, use the verification mode and the copied
public key:

```bash
bash sign_release.sh verify Tishina-OS-v1.0.iso release-public-key.asc
```

On an installed system, verify with GPG and the embedded key:

```bash
set -e
verify_home="$(mktemp -d)"
trap 'rm -rf -- "$verify_home"' EXIT
chmod 0700 "$verify_home"
GNUPGHOME="$verify_home" gpg --batch --import \
  /usr/share/tishina/release-public-key.asc
GNUPGHOME="$verify_home" gpg --batch --verify \
  Tishina-OS-v1.0.iso.sig Tishina-OS-v1.0.iso
GNUPGHOME="$verify_home" gpg --batch --verify \
  Tishina-OS-v1.0.iso.manifest.sig Tishina-OS-v1.0.iso.manifest
(cd "$(dirname Tishina-OS-v1.0.iso.manifest)" &&
  sha256sum --check -- Tishina-OS-v1.0.iso.manifest)
```

For the first ISO, verify the signing-key fingerprint through a trusted
out-of-band channel before accepting it; a key shipped only alongside an
untrusted ISO or update is not an independent trust anchor.

For downloaded updates, verify the signatures and manifest before installing
or executing any content. Signature verification proves the signer had the
matching private key; it does not prove the software is safe or force an
existing update mechanism to enforce signatures.

## 5. Generate the SHA3 integrity seal (optional)

Copy the final ISO to `tishina-os-builder/` and run:

```bash
cd tishina-os-builder
bash generate_integrity_seal.sh Tishina-OS-v1.0.iso
```

The script writes `Tishina-OS-v1.0.iso.sha3` next to the ISO. Verify the seal
on another machine with:

```bash
python3 - Tishina-OS-v1.0.iso Tishina-OS-v1.0.iso.sha3 <<'PY'
import hashlib
import pathlib
import sys

image = pathlib.Path(sys.argv[1])
expected = pathlib.Path(sys.argv[2]).read_text(encoding="ascii").split()[0]
digest = hashlib.sha3_512()
with image.open("rb") as source:
    for block in iter(lambda: source.read(8 * 1024 * 1024), b""):
        digest.update(block)
if digest.hexdigest() != expected:
    raise SystemExit("FAIL: SHA3-512 does not match")
print("OK: SHA3-512 matches")
PY
```

## Installed services and entry points

- The application menu includes VLC, Audacious, Ristretto, Viewnior, LibreOffice Writer,
  Calc and Impress, XFCE Terminal, Geany, Python 3 and Git Terminal.
- Firefox ESR / LibreWolf homepage: `http://127.0.0.1:4173/`
- Local SearXNG API: `http://127.0.0.1:8080/`
- Docker stack: `systemctl status tishina-search`
- Portmaster core (if installed): `systemctl status portmaster`
- Embedded release verification key (signed Cubic builds only):
  `/usr/share/tishina/release-public-key.asc`
- Tor daemon SOCKS proxy: `127.0.0.1:9050`
- Tor Browser (if downloaded and verified): **Tor Browser** in the application menu. Its verified release
  bundle is seeded under `/opt/tishina` and copied to each user's data
  directory on first launch so that user-level updates can work.
- Tor-only firewall: `systemctl status tishina-tor-lockdown`
- Private mesh: disabled while the Tor-only firewall is active.
