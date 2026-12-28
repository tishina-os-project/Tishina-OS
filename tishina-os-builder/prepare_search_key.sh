#!/usr/bin/env bash
# Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components
set -Eeuo pipefail

readonly SETTINGS_DIR="/opt/tishina/search/searxng"
readonly TEMPLATE="${SETTINGS_DIR}/settings.yml"
readonly RUNTIME="${SETTINGS_DIR}/settings.runtime.yml"
readonly PLACEHOLDER='__TISHINA_RUNTIME_SECRET__'

[[ -s "${TEMPLATE}" ]] || {
  printf 'SearXNG settings template is missing: %s\n' "${TEMPLATE}" >&2
  exit 1
}
grep -Fq "${PLACEHOLDER}" "${TEMPLATE}" || {
  printf 'SearXNG runtime-secret placeholder is missing.\n' >&2
  exit 1
}

if [[ -s "${RUNTIME}" ]] &&
  grep -Eq '^  secret_key: "[0-9a-f]{64}"$' "${RUNTIME}"; then
  secret="$(sed -n 's/^  secret_key: "\([0-9a-f]\{64\}\)"$/\1/p' "${RUNTIME}")"
else
  secret="$(openssl rand -hex 32)"
fi
temporary="$(mktemp "${SETTINGS_DIR}/settings.runtime.XXXXXX")"
trap 'rm -f -- "${temporary}"' EXIT
sed "s/${PLACEHOLDER}/${secret}/g" "${TEMPLATE}" > "${temporary}"
if grep -Fq "${PLACEHOLDER}" "${temporary}"; then
  printf 'Could not replace the SearXNG runtime-secret placeholder.\n' >&2
  exit 1
fi

chmod 0600 "${temporary}"
mv -f -- "${temporary}" "${RUNTIME}"
trap - EXIT
