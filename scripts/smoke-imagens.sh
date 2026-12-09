#!/usr/bin/env bash
# Smoke test das imagens de emissor, api e web (F7.4). Constrói cada imagem e a sobe com
# Postgres, Redis e S3 do compose, sem as calculadoras nem o DANFSe. Pega o que os testes
# não pegam: o emissor já falhou só no jar empacotado (protocolo `nested` no XSD).
#
# Variáveis opcionais: EMISSOR_URL, API_URL, WEB_URL (padrões nas portas do compose),
# ESPERA (segundos por serviço, padrão 120). Em falha, mostra os logs dos contêineres.
set -uo pipefail
cd "$(dirname "$0")/.."

EMISSOR_URL="${EMISSOR_URL:-http://localhost:8090}"
API_URL="${API_URL:-http://localhost:3000}"
WEB_URL="${WEB_URL:-http://localhost:5180}"
ESPERA="${ESPERA:-120}"

logs() {
  echo "::group::logs dos contêineres"
  docker compose --profile apps ps -a
  docker compose --profile apps logs --no-color --tail 80
  echo "::endgroup::"
}
falha() { echo "FALHA: $*" >&2; logs; exit 1; }

# espera até `comando` sair com 0 (ESPERA segundos)
esperar() {
  local descricao="$1"; shift
  for _ in $(seq 1 "$ESPERA"); do "$@" >/dev/null 2>&1 && return 0; sleep 1; done
  falha "$descricao não ficou pronto em ${ESPERA}s"
}

status() { curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$@"; }
espera_status() { # url, código esperado
  [ "$(status "$1")" = "$2" ]
}

echo "== infraestrutura: postgres, redis, s3, s3-init"
docker compose up -d --wait postgres redis s3 || falha "infraestrutura"
docker compose up --no-deps s3-init || falha "s3-init (bucket com Object Lock)"

echo "== emissor: build, subida, GET /api/info e rota protegida sem token"
docker compose up -d --build --no-deps --wait --wait-timeout "$ESPERA" emissor || falha "emissor não subiu ou não ficou saudável"
[ "$(status "$EMISSOR_URL/api/info")" = 200 ] || falha "emissor: GET /api/info não deu 200"
curl -s --max-time 5 "$EMISSOR_URL/api/info" | grep -q '"servico":"emissor"' || falha "emissor: corpo de /api/info inesperado"
[ "$(status "$EMISSOR_URL/api/certificados/00000000-0000-0000-0000-000000000000")" = 401 ] \
  || falha "emissor: rota protegida sem token não deu 401"

echo "== api: build, subida e GET /saude (não depende das calculadoras)"
docker compose --profile apps up -d --build --no-deps api || falha "api não subiu"
esperar "api (GET /saude)" espera_status "$API_URL/saude" 200
saude="$(curl -s --max-time 5 "$API_URL/saude")"
echo "$saude" | grep -q '"api":"ok"' || falha "api: /saude sem api=ok: $saude"
echo "$saude" | grep -Eq '"postgres":\{"ok":true' || falha "api: Postgres indisponível em /saude: $saude"
[ "$(status "$API_URL/notas")" = 401 ] || falha "api: rota protegida sem sessão não deu 401"

echo "== web: build, subida, GET / e headers de segurança"
docker compose --profile apps up -d --build --no-deps web || falha "web não subiu"
esperar "web (GET /)" espera_status "$WEB_URL/" 200
cabecalhos="$(curl -s -D - -o /dev/null --max-time 5 "$WEB_URL/" | tr -d '\r')"
for h in content-security-policy x-content-type-options x-frame-options referrer-policy; do
  echo "$cabecalhos" | grep -qi "^$h:" || falha "web: header $h ausente"
done
curl -s --max-time 5 "$WEB_URL/" | grep -q '<div id="root"' || falha "web: index.html sem o ponto de montagem da SPA"

echo "OK: emissor, api e web sobem e respondem."
