#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

usage() {
  cat <<'USAGE'
Usage:
  sign_release.sh init KEY_DIRECTORY
  sign_release.sh sign ISO KEY_DIRECTORY [MANIFEST]
  sign_release.sh verify ISO PUBLIC_KEY [MANIFEST]

Run "init" on an offline machine with the creator's secure USB mounted.
The key directory must be empty and on a filesystem that supports Unix
permissions. Signing keys remain in KEY_DIRECTORY/gnupg.
USAGE
}

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

need_command() {
  command -v "$1" >/dev/null 2>&1 || die "$1 is required."
}

[[ $# -ge 1 ]] || {
  usage >&2
  exit 2
}

ACTION="$1"
shift

case "${ACTION}" in
  init)
    [[ $# -eq 1 ]] || {
      usage >&2
      exit 2
    }
    need_command gpg
    KEY_DIRECTORY="$1"
    mkdir -p -- "${KEY_DIRECTORY}"
    KEY_DIRECTORY="$(cd -- "${KEY_DIRECTORY}" && pwd -P)"
    [[ -z "$(find "${KEY_DIRECTORY}" -mindepth 1 -maxdepth 1 -print -quit)" ]] ||
      die "Key directory must be empty: ${KEY_DIRECTORY}"

    KEY_HOME="${KEY_DIRECTORY}/gnupg"
    install -d -m 0700 "${KEY_HOME}"
    printf 'Generating an Ed25519 signing key in %s\n' "${KEY_HOME}"
    printf 'GPG will prompt for a strong passphrase. Keep this USB offline except when signing.\n'
    GNUPGHOME="${KEY_HOME}" gpg --quick-generate-key \
      "Georgi Penchev (Tishina OS Release Signing)" ed25519 sign 0

    FINGERPRINT="$(
      GNUPGHOME="${KEY_HOME}" gpg --batch --with-colons --list-secret-keys |
        awk -F: '$1 == "fpr" { print $10; exit }'
    )"
    [[ -n "${FINGERPRINT}" ]] || die "Could not read the generated key fingerprint."
    GNUPGHOME="${KEY_HOME}" gpg --batch --armor --export "${FINGERPRINT}" \
      > "${KEY_DIRECTORY}/release-public-key.asc"
    [[ -s "${KEY_DIRECTORY}/release-public-key.asc" ]] ||
      die "Public key export failed."
    printf '%s\n' "${FINGERPRINT}" > "${KEY_DIRECTORY}/fingerprint.txt"
    chmod 0600 "${KEY_DIRECTORY}/fingerprint.txt"
    printf 'Public verification key: %s/release-public-key.asc\n' "${KEY_DIRECTORY}"
    printf 'Key fingerprint: %s\n' "${FINGERPRINT}"
    printf 'Copy only release-public-key.asc into tishina-os-builder/ before building.\n'
    ;;

  sign)
    [[ $# -ge 2 && $# -le 3 ]] || {
      usage >&2
      exit 2
    }
    need_command gpg
    need_command sha256sum
    ISO_PATH="$1"
    KEY_DIRECTORY="$2"
    [[ -f "${ISO_PATH}" ]] || die "ISO image not found: ${ISO_PATH}"
    [[ -s "${KEY_DIRECTORY}/fingerprint.txt" ]] ||
      die "Missing signing-key fingerprint in ${KEY_DIRECTORY}."

    ISO_PATH="$(realpath -- "${ISO_PATH}")"
    KEY_DIRECTORY="$(cd -- "${KEY_DIRECTORY}" && pwd -P)"
    KEY_HOME="${KEY_DIRECTORY}/gnupg"
    FINGERPRINT="$(tr -d '[:space:]' < "${KEY_DIRECTORY}/fingerprint.txt")"
    [[ "${FINGERPRINT}" =~ ^([[:xdigit:]]{40}|[[:xdigit:]]{64})$ ]] ||
      die "Invalid signing-key fingerprint file."
    KEY_INFO="$(GNUPGHOME="${KEY_HOME}" gpg --batch --with-colons \
      --list-secret-keys "${FINGERPRINT}")"
    printf '%s\n' "${KEY_INFO}" | grep -Fq ":${FINGERPRINT}:" ||
      die "The matching private signing key is not available in ${KEY_HOME}."
    printf '%s\n' "${KEY_INFO}" |
      awk -F: '$1 == "sec" && $4 == "22" { valid = 1 } END { exit !valid }' ||
      die "The release signing key must be Ed25519."

    if [[ $# -eq 3 ]]; then
      MANIFEST_PATH="$3"
      [[ -f "${MANIFEST_PATH}" ]] || die "Manifest not found: ${MANIFEST_PATH}"
      MANIFEST_PATH="$(realpath -- "${MANIFEST_PATH}")"
      GENERATED_MANIFEST=0
    else
      MANIFEST_PATH="${ISO_PATH}.manifest"
      [[ ! -e "${MANIFEST_PATH}" && ! -L "${MANIFEST_PATH}" ]] ||
        die "Refusing to overwrite existing manifest: ${MANIFEST_PATH}"
      GENERATED_MANIFEST=0
    fi

    ISO_SIGNATURE="${ISO_PATH}.sig"
    MANIFEST_SIGNATURE="${MANIFEST_PATH}.sig"
    [[ ! -e "${ISO_SIGNATURE}" && ! -L "${ISO_SIGNATURE}" ]] ||
      die "Refusing to overwrite ${ISO_SIGNATURE}."
    [[ ! -e "${MANIFEST_SIGNATURE}" && ! -L "${MANIFEST_SIGNATURE}" ]] ||
      die "Refusing to overwrite ${MANIFEST_SIGNATURE}."

    ISO_SIGNATURE_TEMP=""
    MANIFEST_SIGNATURE_TEMP=""
    MANIFEST_TEMP=""
    cleanup_sign() {
      if [[ -n "${ISO_SIGNATURE_TEMP}" ]]; then
        rm -f -- "${ISO_SIGNATURE_TEMP}"
      fi
      if [[ -n "${MANIFEST_SIGNATURE_TEMP}" ]]; then
        rm -f -- "${MANIFEST_SIGNATURE_TEMP}"
      fi
      if [[ -n "${MANIFEST_TEMP}" ]]; then
        rm -f -- "${MANIFEST_TEMP}"
      fi
      if [[ "${GENERATED_MANIFEST}" -eq 1 && -e "${MANIFEST_PATH}" &&
        ! -e "${ISO_SIGNATURE}" && ! -e "${MANIFEST_SIGNATURE}" ]]; then
        rm -f -- "${MANIFEST_PATH}"
      fi
    }
    trap cleanup_sign EXIT

    if [[ $# -eq 2 ]]; then
      MANIFEST_TEMP="$(mktemp "${MANIFEST_PATH}.tmp.XXXXXX")"
      (
        cd -- "$(dirname -- "${ISO_PATH}")"
        sha256sum -- "$(basename -- "${ISO_PATH}")"
      ) > "${MANIFEST_TEMP}"
      chmod 0644 "${MANIFEST_TEMP}"
      mv -- "${MANIFEST_TEMP}" "${MANIFEST_PATH}"
      MANIFEST_TEMP=""
      GENERATED_MANIFEST=1
    fi

    ISO_SIGNATURE_TEMP="$(mktemp "${ISO_SIGNATURE}.tmp.XXXXXX")"
    MANIFEST_SIGNATURE_TEMP="$(mktemp "${MANIFEST_SIGNATURE}.tmp.XXXXXX")"
    GNUPGHOME="${KEY_HOME}" gpg --yes --local-user "${FINGERPRINT}" \
      --armor --detach-sign --output "${ISO_SIGNATURE_TEMP}" "${ISO_PATH}"
    GNUPGHOME="${KEY_HOME}" gpg --yes --local-user "${FINGERPRINT}" \
      --armor --detach-sign --output "${MANIFEST_SIGNATURE_TEMP}" "${MANIFEST_PATH}"
    chmod 0644 "${ISO_SIGNATURE_TEMP}" "${MANIFEST_SIGNATURE_TEMP}"
    mv -- "${ISO_SIGNATURE_TEMP}" "${ISO_SIGNATURE}"
    mv -- "${MANIFEST_SIGNATURE_TEMP}" "${MANIFEST_SIGNATURE}"
    trap - EXIT
    printf 'ISO signature: %s\n' "${ISO_SIGNATURE}"
    printf 'Manifest: %s\n' "${MANIFEST_PATH}"
    printf 'Manifest signature: %s\n' "${MANIFEST_SIGNATURE}"
    ;;

  verify)
    [[ $# -ge 2 && $# -le 3 ]] || {
      usage >&2
      exit 2
    }
    need_command gpg
    need_command sha256sum
    ISO_PATH="$1"
    PUBLIC_KEY="$2"
    [[ -f "${ISO_PATH}" ]] || die "ISO image not found: ${ISO_PATH}"
    [[ -s "${PUBLIC_KEY}" ]] || die "Public key not found: ${PUBLIC_KEY}"
    ISO_PATH="$(realpath -- "${ISO_PATH}")"
    PUBLIC_KEY="$(realpath -- "${PUBLIC_KEY}")"
    MANIFEST_PATH="${3:-${ISO_PATH}.manifest}"
    [[ -f "${MANIFEST_PATH}" ]] || die "Manifest not found: ${MANIFEST_PATH}"
    MANIFEST_PATH="$(realpath -- "${MANIFEST_PATH}")"
    [[ -f "${ISO_PATH}.sig" ]] || die "ISO signature not found: ${ISO_PATH}.sig"
    [[ -f "${MANIFEST_PATH}.sig" ]] ||
      die "Manifest signature not found: ${MANIFEST_PATH}.sig"

    VERIFY_HOME="$(mktemp -d)"
    chmod 0700 "${VERIFY_HOME}"
    trap 'rm -rf -- "${VERIFY_HOME}"' EXIT
    GNUPGHOME="${VERIFY_HOME}" gpg --batch --import "${PUBLIC_KEY}" >/dev/null
    GNUPGHOME="${VERIFY_HOME}" gpg --batch --verify "${ISO_PATH}.sig" "${ISO_PATH}"
    GNUPGHOME="${VERIFY_HOME}" gpg --batch --verify \
      "${MANIFEST_PATH}.sig" "${MANIFEST_PATH}"
    CHECKSUMS_VERIFIED=0
    if grep -Eq '^([[:xdigit:]]{64}|\\[[:xdigit:]]{64}) [ *]' "${MANIFEST_PATH}"; then
      (
        cd -- "$(dirname -- "${MANIFEST_PATH}")"
        sha256sum --check --status -- "$(basename -- "${MANIFEST_PATH}")"
      ) || die "Manifest checksum verification failed."
      CHECKSUMS_VERIFIED=1
    fi
    printf 'Verified ISO and manifest signatures.\n'
    if [[ "${CHECKSUMS_VERIFIED}" -eq 1 ]]; then
      printf 'Manifest checksums also match.\n'
    fi
    ;;

  *)
    usage >&2
    exit 2
    ;;
esac
