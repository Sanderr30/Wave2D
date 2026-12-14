#!/bin/sh
set -eu

cd "$(dirname "$0")/../.."

trim() {
  trimmed=${1#"${1%%[![:space:]]*}"}
  printf '%s' "${trimmed%"${trimmed##*[![:space:]]}"}"
}

# Let local web settings override the project file while keeping shell overrides.
for dotenv_path in .env web/.env; do
  [ -f "$dotenv_path" ] || continue
  while IFS= read -r line || [ -n "$line" ]; do
    line=$(trim "$line")
    case "$line" in
      ''|\#*) continue ;;
      export[[:space:]]*) line=$(trim "${line#export}") ;;
    esac
    name=$(trim "${line%%=*}")
    case "$name:$line" in
      OPENROUTER_API_KEY:*=*|OPENROUTER_MODEL:*=*) ;;
      *) continue ;;
    esac
    value=$(trim "${line#*=}")
    case "$value" in
      \"*\") value=${value#\"}; value=${value%\"} ;;
      \'*\') value=${value#\'}; value=${value%\'} ;;
      *) value=$(trim "${value%%[[:space:]]\#*}") ;;
    esac
    case "$name" in
      OPENROUTER_API_KEY) dotenv_key=$value ;;
      OPENROUTER_MODEL) dotenv_model=$value ;;
    esac
  done < "$dotenv_path"
done

if [ "${OPENROUTER_API_KEY+x}" != x ] && [ "${dotenv_key+x}" = x ]; then
  export OPENROUTER_API_KEY="$dotenv_key"
fi
if [ "${OPENROUTER_MODEL+x}" != x ] && [ "${dotenv_model+x}" = x ]; then
  export OPENROUTER_MODEL="$dotenv_model"
fi

if [ -x ./web/.wave2d/wave2d ]; then
  export WAVE2D_WEB_DIR="$PWD/web/dist"
  export PORT="${PORT:-18173}"
  exec ./web/.wave2d/wave2d "$@"
fi

exec ./start-defense.sh "$@"
