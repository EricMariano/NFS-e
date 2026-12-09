#!/usr/bin/env bash
# Roteiro ponta a ponta na PRODUÇÃO RESTRITA da Sefin Nacional (F7.3).
# Runbook: docs/runbook-producao-restrita.md. Depende só de bash, curl, jq (e sed/sha256sum ou shasum).
#
# Uso:
#   E2E_EMAIL=... E2E_SENHA=... CERT_PFX=/caminho/cert.pfx CERT_SENHA=... \
#   E2E_CNPJ=... E2E_MUNICIPIO=... E2E_RAZAO_SOCIAL=... scripts/e2e-producao-restrita.sh [opções]
#
# Opções:
#   --seco           valida ambiente e autenticação e para antes de cadastrar/transmitir (não exige certificado)
#   --reenviar-dps   depois de emitir, reenvia a mesma DPS ao emissor para provocar E0014 e conferir a adoção
#   -h, --help       esta ajuda
#
# Variáveis:
#   API_URL (http://localhost:3000)  E2E_EMAIL  E2E_SENHA  CERT_PFX  CERT_SENHA
#   E2E_CNPJ (CNPJ do certificado)  E2E_MUNICIPIO (IBGE, 7 dígitos)  E2E_RAZAO_SOCIAL
#   E2E_ANEXO (III)  E2E_ATIVIDADE_SN (9)  E2E_SERIE_DPS (1; use uma série exclusiva)  E2E_IM (opcional)
#   E2E_NBS (115022000)  E2E_CTRIBNAC (010101)  E2E_CCLASSTRIB (000001)  E2E_CST (000)  E2E_CINDOP (100301)
#   E2E_TOMADOR_CNPJ (11222333000181)  E2E_TOMADOR_NOME  E2E_TOMADOR_CEP (01001000)
#   E2E_VALOR (1.00)  E2E_COMPETENCIA (hoje, AAAA-MM-DD)  E2E_TIMEOUT (180, segundos)  E2E_SAIDA (./e2e-saida)
#   EMISSOR_INFO_URL (http://localhost:8090/api/info)
#   E2E_CONFIRMO_PRODUCAO_RESTRITA=sim  (só se o emissor não for alcançável por EMISSOR_INFO_URL)
#   --reenviar-dps: EMISSOR_URL (http://localhost:8090/api), EMISSOR_TOKEN, E2E_PSQL_CMD (opcional)
#
# Códigos de saída: 0 ok | 2 uso/variáveis/ferramentas | 3 API fora | 4 emissor não confirmado como produção restrita
#   5 autenticação | 6 prestador | 7 certificado | 8 serviço | 9 tomador | 10 criação da nota
#   11 tempo esgotado | 12 nota rejeitada | 13 nota em erro | 14 download XML/DANFSe | 15 reenvio da DPS (E0014)
set -euo pipefail

SECO=0
REENVIAR=0
for a in "$@"; do
  case "$a" in
    --seco) SECO=1 ;;
    --reenviar-dps) REENVIAR=1 ;;
    -h|--help) sed -n '2,29p' "$0"; exit 0 ;;
    *) echo "Opção desconhecida: $a (use --help)." >&2; exit 2 ;;
  esac
done

API_URL="${API_URL:-http://localhost:3000}"
API_URL="${API_URL%/}"
EMISSOR_INFO_URL="${EMISSOR_INFO_URL:-http://localhost:8090/api/info}"
EMISSOR_URL="${EMISSOR_URL:-http://localhost:8090/api}"
E2E_TIMEOUT="${E2E_TIMEOUT:-180}"
E2E_SAIDA="${E2E_SAIDA:-./e2e-saida}"
E2E_ANEXO="${E2E_ANEXO:-III}"
E2E_ATIVIDADE_SN="${E2E_ATIVIDADE_SN:-9}"
E2E_SERIE_DPS="${E2E_SERIE_DPS:-1}"
E2E_NBS="${E2E_NBS:-115022000}"
E2E_CTRIBNAC="${E2E_CTRIBNAC:-010101}"
E2E_CCLASSTRIB="${E2E_CCLASSTRIB:-000001}"
E2E_CST="${E2E_CST:-000}"
E2E_CINDOP="${E2E_CINDOP:-100301}"
E2E_TOMADOR_CNPJ="${E2E_TOMADOR_CNPJ:-11222333000181}"
E2E_TOMADOR_NOME="${E2E_TOMADOR_NOME:-Tomador de Teste Producao Restrita Ltda}"
E2E_TOMADOR_CEP="${E2E_TOMADOR_CEP:-01001000}"
E2E_VALOR="${E2E_VALOR:-1.00}"
E2E_COMPETENCIA="${E2E_COMPETENCIA:-$(date +%Y-%m-%d)}"
CORRELACAO="e2e-$(date +%Y%m%d%H%M%S)-$$"

erro() { echo "ERRO: $*" >&2; }
falha() { local cod="$1"; shift; erro "$*"; exit "$cod"; }
passo() { echo; echo "==> $*"; }

for ferramenta in curl jq sed; do
  command -v "$ferramenta" >/dev/null 2>&1 || falha 2 "Ferramenta ausente: $ferramenta."
done
if command -v sha256sum >/dev/null 2>&1; then
  sha256() { sha256sum "$1" | cut -d' ' -f1; }
elif command -v shasum >/dev/null 2>&1; then
  sha256() { shasum -a 256 "$1" | cut -d' ' -f1; }
else
  falha 2 "Precisa de sha256sum ou shasum."
fi

exigir() {
  local v
  for v in "$@"; do
    [ -n "${!v:-}" ] || falha 2 "Variável obrigatória não definida: $v."
  done
}
exigir E2E_EMAIL E2E_SENHA
if [ "$SECO" -eq 0 ]; then
  exigir CERT_PFX CERT_SENHA E2E_CNPJ E2E_MUNICIPIO E2E_RAZAO_SOCIAL
  [ -r "$CERT_PFX" ] || falha 2 "CERT_PFX não existe ou não pode ser lido."
  [[ "$E2E_MUNICIPIO" =~ ^[0-9]{7}$ ]] || falha 2 "E2E_MUNICIPIO deve ter 7 dígitos (código IBGE)."
  [[ "$E2E_VALOR" =~ ^[0-9]+(\.[0-9]{1,2})?$ ]] || falha 2 "E2E_VALOR deve ser decimal com ponto e até 2 casas."
fi
if [ "$REENVIAR" -eq 1 ]; then
  exigir EMISSOR_TOKEN
fi

# Área temporária (cookie de sessão e corpos de resposta), apagada na saída.
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
JAR="$TMP/cookies"
CORPO="$TMP/corpo"

# api METODO CAMINHO [json via stdin se $3 = stdin] -> imprime o status HTTP; corpo em $CORPO.
# O JSON vai por stdin: segredos nunca aparecem nos argumentos do processo nem na URL.
api() {
  local metodo="$1" caminho="$2" entrada="${3:-}"
  if [ "$entrada" = "stdin" ]; then
    curl -sS -o "$CORPO" -w '%{http_code}' -X "$metodo" -b "$JAR" -c "$JAR" \
      -H 'Content-Type: application/json' -H "X-Correlation-Id: $CORRELACAO" \
      --data-binary @- "$API_URL$caminho" || echo 000
  else
    curl -sS -o "$CORPO" -w '%{http_code}' -X "$metodo" -b "$JAR" -c "$JAR" \
      -H "X-Correlation-Id: $CORRELACAO" "$API_URL$caminho" || echo 000
  fi
}
# Mensagem curta do erro da API (nunca ecoa o corpo da requisição).
msg_erro() { jq -r '[.codigo, (.message | if type=="array" then join("; ") else . end)] | map(select(. != null)) | join(" - ")' "$CORPO" 2>/dev/null | head -c 400 || true; }

echo "Correlation id desta execução: $CORRELACAO (use-o para achar os logs: docker compose logs | grep $CORRELACAO)"

# ---- 0. API e ambiente do emissor ----
passo "API em $API_URL"
st="$(curl -sS -o "$CORPO" -w '%{http_code}' "$API_URL/saude" || echo 000)"
[ "$st" = "200" ] || falha 3 "API não respondeu 200 em /saude (status $st). Suba com: docker compose --profile apps up -d"
echo "API ok."

passo "Ambiente do emissor"
# A API não expõe o ambiente do emissor; o emissor responde em /api/info (sem token).
# Na subida o emissor já recusa produção sem EMISSOR_CONFIRMA_PRODUCAO=sim e URL de produção restrita fora do ambiente restrito.
amb="$(curl -sS --max-time 5 "$EMISSOR_INFO_URL" 2>/dev/null | jq -r '.ambiente // empty' 2>/dev/null || true)"
if [ -n "$amb" ]; then
  [ "$amb" = "producao-restrita" ] || falha 4 "O emissor informa ambiente '$amb'. Este roteiro só roda na produção restrita (EMISSOR_AMBIENTE=producao-restrita)."
  echo "Emissor em producao-restrita (via $EMISSOR_INFO_URL)."
elif [ "${E2E_CONFIRMO_PRODUCAO_RESTRITA:-}" = "sim" ]; then
  echo "Emissor não alcançável em $EMISSOR_INFO_URL; seguindo por E2E_CONFIRMO_PRODUCAO_RESTRITA=sim (sua confirmação)."
else
  falha 4 "Não consegui consultar $EMISSOR_INFO_URL e não há como saber o ambiente do emissor pela API. Confirme que EMISSOR_AMBIENTE=producao-restrita e exporte E2E_CONFIRMO_PRODUCAO_RESTRITA=sim, ou aponte EMISSOR_INFO_URL."
fi

# ---- 1. Conta ----
passo "Conta de teste ($E2E_EMAIL)"
st="$(jq -n --arg e "$E2E_EMAIL" --arg s "$E2E_SENHA" '{email:$e,senha:$s}' | api POST /auth/login stdin)"
if [ "$st" != "200" ] && [ "$st" != "201" ]; then
  if [ "$st" = "401" ]; then
    st="$(jq -n --arg n "E2E Producao Restrita" --arg e "$E2E_EMAIL" --arg s "$E2E_SENHA" '{nomeConta:$n,email:$e,senha:$s}' | api POST /auth/cadastro stdin)"
    [ "$st" = "201" ] || [ "$st" = "200" ] || falha 5 "Cadastro da conta falhou (status $st): $(msg_erro). A senha precisa ter 10+ caracteres."
    echo "Conta criada."
  else
    falha 5 "Login falhou (status $st): $(msg_erro)."
  fi
else
  echo "Login ok."
fi
[ "$(api GET /auth/eu)" = "200" ] || falha 5 "Sessão não ficou válida após o login."

if [ "$SECO" -eq 1 ]; then
  echo
  echo "Modo --seco concluído: API, ambiente do emissor e autenticação conferidos. Nada foi cadastrado nem transmitido."
  exit 0
fi

# ---- 2. Prestador ----
passo "Prestador (CNPJ $E2E_CNPJ)"
CNPJ="$(printf '%s' "$E2E_CNPJ" | tr -d './-' | tr 'a-z' 'A-Z')"
[[ "$CNPJ" =~ ^[0-9A-Z]{14}$ ]] || falha 2 "E2E_CNPJ inválido (14 caracteres)."
[ "$(api GET /prestadores)" = "200" ] || falha 6 "Não consegui listar Prestadores: $(msg_erro)."
PRESTADOR_ID="$(jq -r --arg c "$CNPJ" '(if type=="array" then . else (.itens // []) end) | map(select(.cnpj==$c)) | .[0].id // empty' "$CORPO")"
if [ -z "$PRESTADOR_ID" ]; then
  st="$(jq -n --arg cnpj "$CNPJ" --arg rs "$E2E_RAZAO_SOCIAL" --arg mun "$E2E_MUNICIPIO" --arg em "${E2E_EMAIL_PRESTADOR:-$E2E_EMAIL}" \
      --arg im "${E2E_IM:-}" --arg anexo "$E2E_ANEXO" --argjson at "$E2E_ATIVIDADE_SN" --argjson serie "$E2E_SERIE_DPS" \
      '{cnpj:$cnpj,razaoSocial:$rs,codigoMunicipio:$mun,email:$em,anexoPadrao:$anexo,atividadeSnPadrao:$at,regApTribSN:1,serieDps:$serie}
       + (if $im != "" then {inscricaoMunicipal:$im} else {} end)' | api POST /prestadores stdin)"
  [ "$st" = "201" ] || falha 6 "Cadastro do Prestador falhou (status $st): $(msg_erro)."
  PRESTADOR_ID="$(jq -r '.id' "$CORPO")"
  echo "Prestador criado: $PRESTADOR_ID (série $E2E_SERIE_DPS, anexo $E2E_ANEXO, Simples)."
else
  echo "Prestador já existe: $PRESTADOR_ID (reaproveitado; a série configurada nele vale)."
fi

# ---- 3. Certificado ----
passo "Certificado A1"
api GET "/prestadores/$PRESTADOR_ID" >/dev/null
CERT_ID="$(jq -r '.certificadoId // empty' "$CORPO")"
if [ -n "$CERT_ID" ] && [ "${E2E_TROCAR_CERTIFICADO:-}" != "sim" ]; then
  echo "Prestador já tem certificado ($(jq -r '.certificadoTitular' "$CORPO"), válido até $(jq -r '.certificadoValidoAte' "$CORPO")); mantido. E2E_TROCAR_CERTIFICADO=sim reenvia."
else
  # A senha vai por configuração em stdin (builtin printf): não aparece em ps nem em URL.
  esc="$(printf '%s' "$CERT_SENHA" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
  st="$(printf 'form-string = "senha=%s"\n' "$esc" | curl -sS -o "$CORPO" -w '%{http_code}' -b "$JAR" -c "$JAR" \
      -H "X-Correlation-Id: $CORRELACAO" -K - -F arquivo=@"$CERT_PFX" \
      "$API_URL/prestadores/$PRESTADOR_ID/certificado" || echo 000)"
  unset esc
  case "$st" in
    201) echo "Certificado aceito: $(jq -r '.certificadoTitular' "$CORPO"), válido até $(jq -r '.certificadoValidoAte' "$CORPO")." ;;
    *) falha 7 "Envio do certificado falhou (status $st): $(msg_erro). Confira senha, validade e se o CNPJ do certificado é $CNPJ." ;;
  esac
fi

# ---- 4. Serviço ----
passo "Serviço (NBS $E2E_NBS, cTribNac $E2E_CTRIBNAC, cClassTrib $E2E_CCLASSTRIB)"
[ "$(api GET /servicos)" = "200" ] || falha 8 "Não consegui listar Serviços: $(msg_erro)."
SERVICO_ID="$(jq -r --arg p "$PRESTADOR_ID" --arg n "$E2E_NBS" --arg t "$E2E_CTRIBNAC" --arg c "$E2E_CCLASSTRIB" \
  '(if type=="array" then . else (.itens // []) end) | map(select(.prestadorId==$p and .nbs==$n and .cTribNac==$t and .cClassTrib==$c and .confirmado==true)) | .[0].id // empty' "$CORPO")"
if [ -z "$SERVICO_ID" ]; then
  st="$(jq -n --arg p "$PRESTADOR_ID" --arg n "$E2E_NBS" --arg t "$E2E_CTRIBNAC" --arg c "$E2E_CCLASSTRIB" --arg cst "$E2E_CST" --arg io "$E2E_CINDOP" \
      '{prestadorId:$p,descricao:"Desenvolvimento de software sob demanda (teste em producao restrita)",nbs:$n,cTribNac:$t,cClassTrib:$c,cst:$cst,cIndOp:$io}' | api POST /servicos stdin)"
  [ "$st" = "201" ] || falha 8 "Cadastro do Serviço falhou (status $st): $(msg_erro)."
  SERVICO_ID="$(jq -r '.id' "$CORPO")"
  st="$(api POST "/servicos/$SERVICO_ID/confirmar")"
  [ "$st" = "200" ] || [ "$st" = "201" ] || falha 8 "Confirmação do Serviço falhou (status $st): $(msg_erro)."
  echo "Serviço criado e confirmado: $SERVICO_ID. ATENÇÃO: a classificação de teste não foi validada por contador (PENDENCIAS.md)."
else
  echo "Serviço confirmado já existe: $SERVICO_ID."
fi

# ---- 5. Tomador ----
passo "Tomador PJ de teste ($E2E_TOMADOR_CNPJ)"
TCNPJ="$(printf '%s' "$E2E_TOMADOR_CNPJ" | tr -d './-' | tr 'a-z' 'A-Z')"
[ "$TCNPJ" != "$CNPJ" ] || falha 9 "O Tomador não pode ter o mesmo CNPJ do Prestador (E0202)."
[ "$(api GET /tomadores)" = "200" ] || falha 9 "Não consegui listar Tomadores: $(msg_erro)."
TOMADOR_ID="$(jq -r --arg c "$TCNPJ" '(if type=="array" then . else (.itens // []) end) | map(select(.cnpj==$c)) | .[0].id // empty' "$CORPO")"
if [ -z "$TOMADOR_ID" ]; then
  st="$(jq -n --arg c "$TCNPJ" --arg n "$E2E_TOMADOR_NOME" --arg m "$E2E_MUNICIPIO" --arg cep "$E2E_TOMADOR_CEP" \
      '{tipo:"pj",cnpj:$c,nome:$n,endereco:{logradouro:"Praca da Se",numero:"1",bairro:"Se",nacional:{municipio:$m,cep:$cep}}}' | api POST /tomadores stdin)"
  [ "$st" = "201" ] || falha 9 "Cadastro do Tomador falhou (status $st): $(msg_erro)."
  TOMADOR_ID="$(jq -r '.id' "$CORPO")"
  echo "Tomador criado: $TOMADOR_ID."
else
  echo "Tomador já existe: $TOMADOR_ID."
fi

# ---- 6. Nota ----
passo "Nota de R\$ $E2E_VALOR, competência $E2E_COMPETENCIA"
st="$(jq -n --arg p "$PRESTADOR_ID" --arg t "$TOMADOR_ID" --arg s "$SERVICO_ID" --arg c "$E2E_COMPETENCIA" --arg v "$E2E_VALOR" \
    '{prestadorId:$p,tomadorId:$t,servicoId:$s,competencia:$c,valorServico:$v}' | api POST /notas stdin)"
[ "$st" = "201" ] || [ "$st" = "202" ] || falha 10 "Criação da nota falhou (status $st): $(msg_erro)."
NOTA_ID="$(jq -r '.id' "$CORPO")"
echo "Nota criada: $NOTA_ID (status inicial: $(jq -r '.status' "$CORPO")). A fila (worker) emite em seguida."

# ---- 7. Acompanhamento ----
passo "Acompanhando o status (timeout ${E2E_TIMEOUT}s)"
inicio="$(date +%s)"
ultimo=""
while :; do
  [ "$(api GET "/notas/$NOTA_ID")" = "200" ] || falha 11 "Não consegui consultar a nota: $(msg_erro)."
  status="$(jq -r '.status' "$CORPO")"
  [ "$status" = "$ultimo" ] || { echo "  status: $status"; ultimo="$status"; }
  case "$status" in
    emitida) break ;;
    rejeitada)
      erro "Nota rejeitada pela Sefin:"; jq -r '.errosSefin[]? | "  \(.codigo): \(.descricao) \(.complemento // "")"' "$CORPO" >&2
      echo "Veja a tabela de erros comuns no runbook (E0714, E0014, E0037, E0041...)." >&2
      exit 12 ;;
    erro)
      erro "Nota em erro (esgotou as tentativas):"; jq -r '.errosSefin[]? | "  \(.codigo): \(.descricao)"' "$CORPO" >&2
      echo "Procure os logs com o correlationId da nota/emissor (veja o runbook)." >&2
      exit 13 ;;
  esac
  [ $(( $(date +%s) - inicio )) -lt "$E2E_TIMEOUT" ] || falha 11 "Tempo esgotado (${E2E_TIMEOUT}s) com a nota em '$status'. O worker está de pé? (docker compose --profile apps ps worker)"
  sleep 3
done
NOTA_JSON="$TMP/nota.json"
cp "$CORPO" "$NOTA_JSON"
CHAVE="$(jq -r '.chaveAcesso' "$NOTA_JSON")"
NUMERO="$(jq -r '.numeroNfse // .numero' "$NOTA_JSON")"
ID_DPS="$(jq -r '.idDps' "$NOTA_JSON")"

# ---- 8. XML e DANFSe ----
passo "Baixando XML e DANFSe para $E2E_SAIDA"
mkdir -p "$E2E_SAIDA"
XML="$E2E_SAIDA/nfse-$CHAVE.xml"
PDF="$E2E_SAIDA/danfse-$CHAVE.pdf"
st="$(curl -sS -o "$XML" -w '%{http_code}' -b "$JAR" -H "X-Correlation-Id: $CORRELACAO" "$API_URL/notas/$NOTA_ID/xml" || echo 000)"
[ "$st" = "200" ] || { rm -f "$XML"; falha 14 "Download do XML falhou (status $st)."; }
st="$(curl -sS -o "$PDF" -w '%{http_code}' -b "$JAR" -H "X-Correlation-Id: $CORRELACAO" "$API_URL/notas/$NOTA_ID/danfse" || echo 000)"
[ "$st" = "200" ] || { rm -f "$PDF"; falha 14 "Download do DANFSe falhou (status $st). O XML foi salvo em $XML."; }
head -c 5 "$PDF" | grep -q '%PDF' || falha 14 "O DANFSe baixado não parece um PDF."
SHA="$(sha256 "$XML")"
SHA_API="$(jq -r '.sha256 // empty' "$NOTA_JSON")"
if [ -n "$SHA_API" ] && [ "$SHA" != "$SHA_API" ]; then
  falha 14 "SHA-256 do XML baixado ($SHA) difere do registrado na nota ($SHA_API)."
fi

# ---- 9. Reenvio da DPS (E0014) ----
RESULT_REENVIO="não executado"
if [ "$REENVIAR" -eq 1 ]; then
  passo "Reenvio da mesma DPS (provoca E0014 e adoção pela conferência da F1.7)"
  # O emissor responde direto do banco quando a linha já está EMITIDA, sem falar com a Sefin. Para a Sefin
  # ver a DPS de novo, a linha local precisa voltar a um estado reenviável (REJEITADA) e o corpo ser idêntico
  # ao original (hash). O corpo é remontado como apps/api/src/emissor/dps.ts, com pTotTribSN lido do XML da NFS-e.
  PTOT="$(sed -n 's/.*<pTotTribSN>\([0-9.]*\)<\/pTotTribSN>.*/\1/p' "$XML" | head -n1)"
  [ -n "$PTOT" ] || falha 15 "Não achei <pTotTribSN> no XML; sem ele não dá para remontar o corpo original da DPS."
  jq --arg ptot "$PTOT" --arg comp "$E2E_COMPETENCIA" '
    . as $n | $n.fotografia as $f | ($f.tomador.endereco) as $end | ($f.tomador.tipo == "exterior") as $ext |
    { certificadoId: $f.prestador.certificadoId,
      dps: ({ serie: $n.serie, numero: $n.numero, competencia: $n.competencia, emitidaEm: $n.dhEmi,
        prestador: { cnpj: $f.prestador.cnpj, municipioEmissor: $f.prestador.codigoMunicipio,
                     inscricaoMunicipal: $f.prestador.inscricaoMunicipal,
                     email: (if ($f.prestador.email|length) <= 80 then $f.prestador.email else null end),
                     regApTribSN: $f.prestador.regApTribSN },
        tomador: { cnpj: (if $f.tomador.tipo=="pj" then $f.tomador.cnpj else null end),
                   cpf: (if $f.tomador.tipo=="pf" then $f.tomador.cpf else null end),
                   nif: (if $ext then $f.tomador.nif else null end),
                   motivoSemNif: (if $ext and ($f.tomador.nif|not) then $f.tomador.motivoSemNif else null end),
                   nome: $f.tomador.nome,
                   endereco: (if $end then { nacional: ($end.nacional | if . then {municipio, cep} else null end),
                                             exterior: $end.exterior, logradouro: $end.logradouro, numero: $end.numero,
                                             complemento: $end.complemento, bairro: $end.bairro } else null end),
                   telefone: $f.tomador.telefone,
                   email: (if ($f.tomador.email // "" | length) <= 80 then $f.tomador.email else null end) },
        servico: { municipioPrestacao: $f.prestador.codigoMunicipio, codigoTributacaoNacional: $f.servico.cTribNac,
                   nbs: $f.servico.nbs, descricao: $n.descricao },
        valores: { valorServico: $n.valorServico, tribIssqn: $f.servico.tribISSQN, percentualTotalTributosSn: $ptot },
        ibsCbs: { indFinal: $f.servico.indFinal, cIndOp: $f.servico.cIndOp, cst: $f.servico.cst, cClassTrib: $f.servico.cClassTrib }
      } | del(..|nulls)) }' "$NOTA_JSON" > "$TMP/reenvio.json"
  [ "$(jq -r '.dps.tomador.nif // .dps.tomador.motivoSemNif // empty' "$TMP/reenvio.json")" = "" ] || falha 15 "O reenvio automático só cobre Tomador PJ/PF (este roteiro usa PJ)."

  # Faz a linha do emissor voltar a REJEITADA (não apaga o objeto do bucket, que tem Object Lock).
  SQL="UPDATE emissor.emissoes SET status='REJEITADA', chave_acesso=NULL, numero=NULL, chave_objeto=NULL, sha256=NULL, emitida_em=NULL WHERE id_dps='$ID_DPS' AND status='EMITIDA'"
  if [ -n "${E2E_PSQL_CMD:-}" ]; then
    printf '%s\n' "$SQL" | bash -c "$E2E_PSQL_CMD" >/dev/null || falha 15 "E2E_PSQL_CMD falhou ao preparar a linha do emissor."
  elif command -v docker >/dev/null 2>&1; then
    printf '%s\n' "$SQL" | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-nfse}" -d "${POSTGRES_DB:-nfse}" >/dev/null \
      || falha 15 "Não consegui preparar a linha do emissor via docker compose (rode na raiz do projeto ou defina E2E_PSQL_CMD)."
  else
    falha 15 "Sem docker e sem E2E_PSQL_CMD: não há como devolver a linha do emissor a REJEITADA. Veja o runbook, seção do E0014."
  fi

  st="$(curl -sS -o "$TMP/reenvio-resp.json" -w '%{http_code}' -X POST -H 'Content-Type: application/json' \
      -H "X-Emissor-Token: $EMISSOR_TOKEN" -H "X-Correlation-Id: $CORRELACAO" --data-binary @"$TMP/reenvio.json" "$EMISSOR_URL/emissoes" || echo 000)"
  r_status="$(jq -r '.status // empty' "$TMP/reenvio-resp.json" 2>/dev/null || true)"
  r_chave="$(jq -r '.chaveAcesso // empty' "$TMP/reenvio-resp.json" 2>/dev/null || true)"
  if [ "$st" = "200" ] && [ "$r_status" = "EMITIDA" ] && [ "$r_chave" = "$CHAVE" ]; then
    RESULT_REENVIO="ok: E0014 tratado, nota adotada com a mesma chave"
    echo "$RESULT_REENVIO"
  else
    erro "Reenvio inesperado: HTTP $st, status '$r_status', código '$(jq -r '.codigo // empty' "$TMP/reenvio-resp.json" 2>/dev/null)', campos divergentes '$(jq -r '.camposDivergentes // [] | join(",")' "$TMP/reenvio-resp.json" 2>/dev/null)', último erro '$(jq -r '.ultimoErro // empty' "$TMP/reenvio-resp.json" 2>/dev/null)'."
    echo "409 DPS_CONTEUDO_DIVERGENTE = corpo remontado não bate com o original; 409 DPS_NUMERO_JA_USADO = conferência achou divergência real. Veja o runbook." >&2
    exit 15
  fi
fi

# ---- Resumo ----
passo "Resumo"
cat <<RESUMO
  Status:            emitida
  Chave de acesso:   $CHAVE
  Número da NFS-e:   $NUMERO
  Id da DPS:         $ID_DPS
  XML:               $XML
  DANFSe (PDF):      $PDF
  SHA-256 do XML:    $SHA
  Reenvio (E0014):   $RESULT_REENVIO
  Correlation id:    $CORRELACAO
RESUMO
