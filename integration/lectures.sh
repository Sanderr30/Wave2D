#!/bin/sh
# Use the same Compose project directory and COMPOSE_FILE as the deployment.
set -eu
umask 077

if [ "$#" -ne 2 ]; then
  echo "Usage: $0 backup NEW_FILE.tar | restore TRUSTED_FILE.tar" >&2
  exit 2
fi
file=$2
case "$1" in
  backup)
    if [ -e "$file" ]; then
      echo "Backup path already exists" >&2
      exit 1
    fi
    tmp=$(mktemp "$file.tmp.XXXXXXXX")
    trap 'rm -f "$tmp"' EXIT
    docker compose exec -T classroom tar -C /lectures -cf - . > "$tmp"
    tar -tf "$tmp" > /dev/null
    # Link only a complete archive. A concurrent backup cannot overwrite it.
    ln "$tmp" "$file"
    echo "Saved $file"
    ;;
  restore)
    # Restore a trusted backup into a new volume, before starting the API.
    test -s "$file"
    tar -tf "$file" > /dev/null
    docker compose run --rm -T --no-deps --entrypoint /bin/sh classroom -ec '
      cd /lectures
      if [ -n "$(ls -A)" ]; then
        echo "Refusing to overwrite an existing lecture store" >&2
        exit 1
      fi
      tar -xf -
    ' < "$file"
    echo "Restored $file"
    ;;
  *)
    echo "Expected backup or restore" >&2
    exit 2
    ;;
esac
