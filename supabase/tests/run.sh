#!/usr/bin/env bash
# Testa as migrations do Supabase num Postgres local descartável.
#
#   bash supabase/tests/run.sh
#
# Precisa de PostgreSQL instalado (initdb/pg_ctl/psql no PATH ou em /usr/lib/postgresql/*/bin).
# Ou use um banco vazio já existente:  DATABASE_URL=postgres://... bash supabase/tests/run.sh
# Nunca aponte DATABASE_URL para o banco de produção: o script cria e altera tabelas.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
MIG="$HERE/../migrations"

if [[ -z "${DATABASE_URL:-}" ]]; then
  PGBIN="$(dirname "$(command -v pg_ctl 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/pg_ctl 2>/dev/null | sort -V | tail -1)")"
  if [[ ! -x "$PGBIN/pg_ctl" ]]; then
    echo "PostgreSQL não encontrado. Instale o Postgres ou defina DATABASE_URL para um banco VAZIO de teste." >&2
    exit 2
  fi
  TMP="$(mktemp -d)"
  PORT="${PGPORT_TESTE:-54329}"
  cleanup() { "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
  trap cleanup EXIT
  RUNAS=()
  if [[ "$(id -u)" == "0" ]]; then
    id postgres >/dev/null 2>&1 || { echo "Rodando como root sem usuário postgres." >&2; exit 2; }
    chown -R postgres "$TMP"; RUNAS=(runuser -u postgres --)
  fi
  "${RUNAS[@]}" "$PGBIN/initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
  "${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
  DATABASE_URL="postgresql://postgres@/postgres?host=$TMP&port=$PORT"
fi

PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X --pset=pager=off)

echo "▶ Preparando ambiente Supabase simulado"
"${PSQL[@]}" -f "$HERE/00_supabase_stub.sql" >/dev/null

echo "▶ Aplicando migrations em ordem"
for f in "$MIG"/*.sql; do
  printf '   %s ... ' "$(basename "$f")"
  "${PSQL[@]}" -f "$f" >/dev/null 2>/dev/null && echo ok || { echo "FALHOU"; "${PSQL[@]}" -f "$f" >/dev/null; exit 1; }
done

echo "▶ Rodando as migrations de novo (devem poder ser reaplicadas sem erro)"
REAPLICA_FALHAS=()
for f in "$MIG"/*.sql; do
  "${PSQL[@]}" -f "$f" >/dev/null 2>&1 || REAPLICA_FALHAS+=("$(basename "$f")")
done
if ((${#REAPLICA_FALHAS[@]})); then
  echo "   (aviso) não podem ser reaplicadas: ${REAPLICA_FALHAS[*]}"
else
  echo "   ok"
fi

echo "▶ Testes de segurança (RLS) e regras do banco"
"${PSQL[@]}" -f "$HERE/10_rls.test.sql"
