#!/usr/bin/env bash
# Envia a NFS-e de exemplo (dev de software, Anexo III pelo Fator R) direto à
# calculadora do Simples. Requer `pnpm infra:up` (ou a calculadora na porta 8082).
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${CALCULADORA_SIMPLES_URL:-http://localhost:8082/api}"
curl -sS --fail-with-body -X POST "$URL/calculadora/observabilidade/simples-nacional/nao-assistido" \
  -H 'Content-Type: application/json' \
  -d @exemplos/nfse-simples-dev-anexo-iii.json
echo
