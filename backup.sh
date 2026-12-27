#!/bin/sh
set -eu
: "${SUPABASE_DB_URL:?Set your Supabase Session pooler connection URI with sslmode=require}"
umask 077
mkdir -p backups
file="backups/sitewarrior-$(date -u +%Y%m%d-%H%M%S).dump"
pg_dump --dbname="$SUPABASE_DB_URL" --format=custom --data-only --table='public.sw_*' --file="$file.tmp"
pg_restore --list "$file.tmp" >/dev/null
mv "$file.tmp" "$file"
printf '%s\n' "$file"
