#!/usr/bin/env bash
set -euo pipefail

: "${SUPABASE_DB_URL:?Configure SUPABASE_DB_URL em Replit Secrets}"

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/artifacts/ibhub/supabase/canonical/01_baseline.sql"
manifest="$root/artifacts/ibhub/supabase/canonical/baseline-manifest.txt"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

major="$(pg_dump --version | sed -E 's/.* ([0-9]+).*/\1/')"
server="$(psql "$SUPABASE_DB_URL" -X -Atc "show server_version_num")"
server_major="$((server / 10000))"
if (( major < server_major )); then
  echo "pg_dump $major é anterior ao PostgreSQL $server_major do servidor" >&2
  exit 1
fi

pg_dump "$SUPABASE_DB_URL" \
  --schema-only \
  --schema=public \
  --no-owner \
  --quote-all-identifiers \
  --file="$tmp"

python3 - "$tmp" "$out" <<'PY'
import pathlib, re, sys
src = pathlib.Path(sys.argv[1]).read_text()
needle = 'CREATE SCHEMA "public";'
guard = '''DO $baseline_guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S')
  ) THEN
    RAISE EXCEPTION 'Baseline recusada: o schema public não está vazio';
  END IF;
END
$baseline_guard$;

-- O schema public já existe em projetos Supabase novos.
'''
if needle not in src:
    raise SystemExit('CREATE SCHEMA public não encontrado no dump')
src = src.replace(needle, guard, 1)
# O papel interno supabase_admin não pode ter seus default privileges alterados
# pela connection string do projeto. O próprio Supabase gerencia esses defaults.
src = re.sub(
    r'--\n-- Name: DEFAULT PRIVILEGES FOR (?:SEQUENCES|FUNCTIONS|TABLES);'
    r' Type: DEFAULT ACL; Schema: public; Owner: -\n--\n\n'
    r'ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin".*?;\n\n',
    '',
    src,
    flags=re.S,
)
acl_marker = '''--
-- Name: SCHEMA "public"; Type: ACL; Schema: -; Owner: -
--'''
acl_reset = '''-- Normalize ACLs before replaying the production grants below.
-- Fresh Supabase projects may have broader default privileges.
REVOKE ALL ON SCHEMA "public" FROM PUBLIC, "postgres", "anon", "authenticated", "service_role", "supabase_admin";
REVOKE ALL ON ALL TABLES IN SCHEMA "public" FROM "anon", "authenticated", "service_role";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public" FROM "anon", "authenticated", "service_role";
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "public" FROM "anon", "authenticated", "service_role";

'''
if acl_marker not in src:
    raise SystemExit('Bloco ACL do schema public não encontrado no dump')
src = src.replace(acl_marker, acl_reset + acl_marker, 1)
header = '''-- BASELINE CANÔNICA GERADA DO SCHEMA REAL DE PRODUÇÃO.
-- SOMENTE PARA PROJETO SUPABASE NOVO E VAZIO.
-- Não contém dados de usuários ou de negócio.

'''
pathlib.Path(sys.argv[2]).write_text(header + src)
PY

{
  echo "generated_at_utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "source_server_major=$server_major"
  echo "sha256=$(sha256sum "$out" | cut -d' ' -f1)"
  for type in TABLE FUNCTION POLICY TRIGGER INDEX CONSTRAINT; do
    count="$(grep -c "Type: $type;" "$out" || true)"
    echo "$(printf '%s' "$type" | tr '[:upper:]' '[:lower:]')=$count"
  done
} > "$manifest"

echo "Baseline atualizada: $out"
cat "$manifest"