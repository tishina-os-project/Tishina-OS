# Tishina OS build suite

This suite prepares a Linux Mint or Debian-based Cubic chroot with Tishina
branding, LibreWolf, Tor, Safing Portmaster, a private-mesh enrollment tool,
Docker, and the local Tishina Search web app. It does not create an ISO itself;
Cubic performs the filesystem and boot-image assembly.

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
  key. Each installed device creates its own identity on first boot. Run
  `sudo tishina-mesh-enroll` on each device and provide the same private
  `GroupPassword` and verified peer keys through a trusted channel. Keep the
  password in a password manager; a person who obtains it can join the private
  overlay. Pinned peer keys restrict peering, but they are not a replacement
  for host firewall rules.
- AdGuard DNS-over-TLS provides DNS-based ad/tracker filtering for system
  resolver traffic. UFW blocks host-originated plaintext DNS and restricts
  DNS-over-TLS to AdGuard's configured endpoints. This is not a universal
  network filter: applications that use their own DNS-over-HTTPS or hard-coded
  IPs may bypass it. UFW denies unsolicited inbound traffic and allows
  outbound and routed traffic so Docker's SearXNG containers can reach their
  upstream search engines. Validate container DNS and the firewall policy for
  your deployment.
- Safing Portmaster is installed from Safing's current Debian installer and
  enabled as a system service. Its global filter lists (`TRAC`, `MAL`, `BAD`,
  and `UNBREAK`) are enabled in its initial configuration to block known
  trackers, malware, and unwanted domains. Portmaster's global inbound-block
  option remains off because it would also block the project's explicitly
  opted-in Yggdrasil listener. UFW denies unsolicited inbound traffic and only
  opens that peer port after enrollment. The Portmaster service is ordered
  after UFW at boot so it can install its rules after UFW initializes. UFW
  remains enabled; Portmaster is an additional application/network filter, not
  a replacement for UFW. These controls cannot guarantee zero telemetry or
  prevent every leak: applications can use hard-coded IPs, unsupported
  protocols, or alternate DNS, and Portmaster cannot filter traffic while its
  service is stopped. Portmaster also manages its own upstream update channel;
  that channel is separate from Tishina's release signatures. Its installer is
  fetched from Safing's latest HTTPS URL without a version/hash pin. Verify the
  active policy on the installed system.
- The Tor daemon is not a system-wide VPN. Use `torsocks command ...` only for
  applications that should use the daemon. LibreWolf remains direct for fast
  normal browsing; Tor Browser uses its own Tor connection. Portmaster does
  not force direct applications through Tor.
- The SHA3-512 file detects changes to an ISO but does not prove who built it.
  The offline Ed25519 release key signs ISO files and manifests; users must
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

The public key is required. Generate the release keypair first, while offline,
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

   The script installs packages, verifies the Tor Browser archive against its
   pinned signing key, configures DNS-over-TLS and UFW, stages the local search
   app and SearXNG Compose project, and enables services for the installed
   system. It intentionally does not start Docker, UFW, Tor, Portmaster, or
   Yggdrasil in Cubic's shared build environment.

5. Return to Cubic's project/options pages. Keep the source distribution's
   kernel and bootloader settings unless you have tested an alternative.
   Generate the ISO and use Cubic's emulator before distributing it.

On the installed system, run `sudo tishina-mesh-enroll` to configure the
private Yggdrasil overlay. The command prompts for the shared group password,
pinned outbound peer URIs, and—optionally—authorized inbound peer public keys.
The same group password must be entered on each authorized device. Inbound
peering opens TCP port 12345 only after the user opts in and supplies at least
one allowed public key.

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

- LibreWolf homepage: `http://127.0.0.1:4173/`
- Local SearXNG API: `http://127.0.0.1:8080/`
- Docker stack: `systemctl status tishina-search`
- Portmaster core: `systemctl status portmaster`
- Embedded release verification key:
  `/usr/share/tishina/release-public-key.asc`
- Tor daemon SOCKS proxy: `127.0.0.1:9050`
- Tor Browser: **Tor Browser** in the application menu. Its verified release
  bundle is seeded under `/opt/tishina` and copied to each user's data
  directory on first launch so that user-level updates can work.
- Private mesh: `sudo tishina-mesh-enroll`; Yggdrasil is not enabled until
  enrollment succeeds.
