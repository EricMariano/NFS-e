#!/usr/bin/env bash
# Confere GET /versao/status das duas calculadoras da Receita.
# Falha se `dbAtualizada` for false em qualquer uma. `aplicacaoAtualizada` só vale
# no regime regular: no Simples ela compara com a versão online do regime regular
# e sempre dá false (CLAUDE.md).
# Requer jq e as calculadoras no ar (`pnpm infra:up`).
set -euo pipefail

REGULAR="${CALCULADORA_REGULAR_URL:-http://localhost:8081/api}"
SIMPLES="${CALCULADORA_SIMPLES_URL:-http://localhost:8082/api}"
falhou=0

consulta() { # nome url checar_aplicacao
  local nome="$1" url="$2" checar_app="$3" corpo
  if ! corpo=$(curl -sS --fail-with-body --max-time 15 "$url/versao/status"); then
    echo "ERRO  $nome: sem resposta de $url/versao/status" >&2
    falhou=1
    return
  fi
  echo "$nome: $corpo"
  if [ "$(jq -r '.dbAtualizada' <<<"$corpo")" != "true" ]; then
    echo "FALHA $nome: dbAtualizada != true (tabelas desatualizadas; atualize REGULAR_SHA e SIMPLES_SHA em par)" >&2
    falhou=1
  fi
  if [ "$checar_app" = "sim" ] && [ "$(jq -r '.aplicacaoAtualizada' <<<"$corpo")" != "true" ]; then
    echo "FALHA $nome: aplicacaoAtualizada != true (há versão mais nova da aplicação)" >&2
    falhou=1
  fi
}

command -v jq >/dev/null || { echo "jq não encontrado" >&2; exit 2; }
consulta "regime-regular" "$REGULAR" sim
consulta "simples-nacional" "$SIMPLES" nao

if [ "$falhou" -eq 0 ]; then echo "OK: calculadoras atualizadas"; fi
exit "$falhou"
