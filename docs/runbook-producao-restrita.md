# Runbook: roteiro de ponta a ponta na produção restrita

Objetivo: emitir uma NFS-e de teste na produção restrita da Sefin Nacional (sem valor fiscal), baixar o XML e o DANFSe e conferir os pontos que a pesquisa não conseguiu confirmar (URL base, formato do Id em `/dps/{id}`, algoritmo de assinatura, E0014). O script é `scripts/e2e-producao-restrita.sh`. Só a produção restrita: o script se recusa a rodar se o emissor não estiver nela, e o emissor só transmite para produção com `EMISSOR_AMBIENTE=producao` e `EMISSOR_CONFIRMA_PRODUCAO=sim`.

## Pré-requisitos

- Certificado A1 (e-CNPJ ICP-Brasil, `.pfx`) do CNPJ que vai emitir, válido, com a senha. Guarde fora do repositório (`.gitignore` já bloqueia `*.pfx`/`*.p12`). O certificado pode ser real: a produção restrita aceita certificados reais, e as notas não têm valor fiscal.
- Município do CNPJ com convênio ativo no Sistema Nacional NFS-e (E0037, E0038) e `cLocEmi` igual ao município do cadastro do CNPJ (E0041). Confira no Emissor Nacional.
- Série de DPS exclusiva deste sistema (1 a 49999). Se o mesmo CNPJ já emitiu na mesma série e número por outro emissor, vem E0014 de verdade. O sistema numera a partir de 1 na série do Prestador.
- Docker com o ambiente de pé: `docker compose --profile apps up -d` (api, worker, web, emissor, Postgres, Redis, S3, calculadoras, DANFSe). `curl` e `jq` na máquina.
- Uma conta de teste (e-mail e senha de 10+ caracteres); o script cria se não existir.

## Variáveis do emissor a ajustar

O `compose.yaml` repassa as três abaixo ao emissor. Para mudá-las, exporte-as no shell ou ponha-as no `.env` da raiz (modelo em `.env.example`):

```bash
export EMISSOR_SEFIN_URL=https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional
export EMISSOR_SEFIN_ID_DPS_FORMATO=auto
export EMISSOR_ASSINATURA_ALGORITMO=rsa-sha1
```

Depois: `docker compose up -d emissor` (recria o contêiner com os novos valores). Sem definir nada valem os padrões da tabela; `EMISSOR_SEFIN_URL` vazia usa a URL padrão. Não defina `EMISSOR_ASSINATURA_ALGORITMO` nem `EMISSOR_SEFIN_ID_DPS_FORMATO` como string vazia no emissor fora do compose: o Spring não cai no padrão e o serviço não sobe.

| Variável | Padrão | O que fazer |
|---|---|---|
| `EMISSOR_SEFIN_URL` | `https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional` (não confirmada) | Se a Sefin responder 404 em `POST /nfse`, tente `https://sefin.producaorestrita.nfse.gov.br/SefinNacional` (sem `/API`, usada por projetos de terceiros). O host precisa conter `restrita`; senão o emissor nem sobe. |
| `EMISSOR_SEFIN_ID_DPS_FORMATO` | `auto` | `auto` tenta os dois formatos de `{id}` em `/dps/{id}` (42 dígitos e `DPS`+42). Quando descobrir o aceito, fixe em `sem-prefixo` ou `com-prefixo`. |
| `EMISSOR_ASSINATURA_ALGORITMO` | `rsa-sha1` (como o manual) | Se vier **E0714** (assinatura inválida), troque para `rsa-sha256` e reenvie. |

## Passo a passo

1. Variáveis do script (não coloque a senha em arquivo versionado nem em histórico compartilhado; use `read -s`):

   ```bash
   read -rs E2E_SENHA && export E2E_SENHA CERT_SENHA   # digite a senha da conta; repita para CERT_SENHA
   export E2E_EMAIL=teste@exemplo.com.br CERT_PFX=$HOME/certs/empresa.pfx
   export E2E_CNPJ=00000000000000 E2E_MUNICIPIO=3550308 E2E_RAZAO_SOCIAL="Minha Empresa Ltda"
   export E2E_SERIE_DPS=9001   # série exclusiva
   ```

   Opcionais (padrões de TI do projeto): `E2E_ANEXO=III`, `E2E_ATIVIDADE_SN=9`, `E2E_NBS=115022000`, `E2E_CTRIBNAC=010101`, `E2E_CCLASSTRIB=000001`, `E2E_CST=000`, `E2E_CINDOP=100301`, `E2E_VALOR=1.00`, `E2E_TIMEOUT=180`, `E2E_SAIDA=./e2e-saida`. Esses códigos de TI ainda não foram validados por contador (ver `PENDENCIAS.md`); servem para o teste.
2. Ensaio sem transmitir: `scripts/e2e-producao-restrita.sh --seco` (confere API, ambiente do emissor e login; não cadastra nada nem pede certificado).
3. Rodada completa: `scripts/e2e-producao-restrita.sh`. Ele cadastra (ou reaproveita) Prestador, envia o certificado, cadastra e confirma o Serviço, cadastra um Tomador PJ de teste, cria a nota (R$ 1,00), acompanha até `emitida`, `rejeitada` ou `erro`, baixa XML e DANFSe e imprime o resumo (chave de acesso, número, caminhos, SHA-256 do XML).
4. Reenvio da DPS (E0014 e adoção): `scripts/e2e-producao-restrita.sh --reenviar-dps` (exige `EMISSOR_TOKEN`; veja a seção abaixo).

Em produção restrita o emissor, ao ver o ambiente, não pede confirmação; a trava está no próprio emissor. Se o emissor não estiver acessível em `EMISSOR_INFO_URL` (padrão `http://localhost:8090/api/info`), a API não expõe o ambiente e o script exige `E2E_CONFIRMO_PRODUCAO_RESTRITA=sim`: confirme antes por `docker compose exec emissor env | grep EMISSOR_AMBIENTE`.

## O que conferir em cada etapa

| Etapa | Conferir |
|---|---|
| Ambiente | O script imprime "Emissor em producao-restrita". |
| Certificado | A resposta traz titular e validade; recusas: senha errada, vencido, CNPJ diferente do Prestador, sem chave privada. |
| Envio da DPS (URL base) | Logs do emissor sem 404 de rota. 404 = tentar a outra URL base. |
| Formato do Id | Com `auto`, o log mostra qual formato a Sefin aceitou em `/dps/{id}`; fixe esse valor depois. |
| Assinatura | Sem E0714 a 0717. E0714 = `rsa-sha256`. |
| NFS-e | `chaveAcesso` de 50 caracteres, número, XML com `infNFSe`; o SHA-256 baixado bate com o da nota (o script confere). |
| DANFSe | PDF começa com `%PDF`; abra e compare os dados com o XML. |
| E0014 | Veja abaixo. |

## Reenvio da mesma DPS (E0014) e adoção

O que se quer: confirmar que, quando a Sefin diz E0014 para uma DPS que já gerou nota, o emissor consulta a nota pelo Id, confere o leiaute devolvido com a DPS (F1.7) e a adota (resposta `EMITIDA` com a mesma chave), em vez de duplicar ou falhar.

Limitação honesta: a API não tem rota para reenviar uma DPS aceita, e o emissor, com a linha local já `EMITIDA`, responde do banco sem falar com a Sefin (idempotência). Para a Sefin ver a DPS de novo, `--reenviar-dps` faz:

1. Remonta o corpo original de `POST /emissoes` com a mesma lógica de `apps/api/src/emissor/dps.ts`, a partir da fotografia da nota (`GET /notas/{id}`), e lê o `pTotTribSN` do XML da NFS-e (a API não o expõe). O emissor compara o hash do corpo: se divergir, responde 409 `DPS_CONTEUDO_DIVERGENTE`.
2. Devolve a linha local do emissor ao estado `REJEITADA` com um `UPDATE` em `emissor.emissoes` via `docker compose exec postgres psql` (ou `E2E_PSQL_CMD`, que recebe o SQL em stdin). É uma alteração direta no banco do emissor, só aceitável em desenvolvimento; o objeto no bucket (Object Lock) não é tocado e a nota da API continua `emitida`.
3. Chama `POST $EMISSOR_URL/emissoes` com `X-Emissor-Token`. Como a linha está `REJEITADA`, o emissor transmite de novo; a Sefin responde E0014; o emissor consulta por Id, confere e adota.
4. Passa se a resposta for 200, `status` `EMITIDA` e a mesma `chaveAcesso`.

Resultados possíveis e leitura:
- 200 `EMITIDA` com a mesma chave: adoção funcionou.
- 409 `DPS_NUMERO_JA_USADO` com `camposDivergentes`: a conferência achou divergência real entre a NFS-e devolvida e a DPS; compare com o XML baixado. Pode indicar campo mapeado de forma diferente no leiaute real.
- 409 `DPS_CONTEUDO_DIVERGENTE`: o corpo remontado não bate com o original; ajuste o script ou provoque o E0014 de outro jeito (abaixo).
- 502 com `ultimoErro` `E0014_SEM_CONSULTA`: a Sefin deu E0014 mas a consulta por Id falhou (formato do Id, URL base ou permissão da consulta). Veja os logs.

Alternativa sem tocar no banco: emita pelo Emissor Nacional (site) na mesma série e número que o sistema usará; a próxima nota do sistema recebe E0014 e a conferência deve achar divergência (`CONFLITO_NUMERACAO`), exercitando o caminho contrário.

## Logs e correlationId

Todo log é JSON com `correlationId`; o script envia `X-Correlation-Id` (`e2e-AAAAMMDDhhmmss-pid`) em todas as chamadas, e a API o repassa ao job e ao emissor. O emissor também coloca `idDps` no contexto de cada linha.

```bash
docker compose logs api worker emissor | grep e2e-20261209111518-70090
docker compose logs emissor | grep DPS<id-da-dps>
docker compose logs worker --since 10m | jq -R 'fromjson? | select(.nivel=="error" or .level=="error")'
```

Senha, certificado, cookie e token são redigidos; se encontrar algum em log, trate como bug.

## Erros comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Saída 4 do script | Ambiente do emissor não confirmado | Conferir `EMISSOR_AMBIENTE`; exportar `E2E_CONFIRMO_PRODUCAO_RESTRITA=sim` se o emissor não for alcançável. |
| Saída 7 | Senha, validade ou CNPJ do certificado | Conferir `E2E_CNPJ` e o certificado. |
| Nota presa em `enfileirada`/`processando` (saída 11) | Worker parado ou Redis fora | `docker compose --profile apps ps worker redis`; ver logs do worker. |
| E0714 a E0717 | Algoritmo ou perfil da assinatura | `EMISSOR_ASSINATURA_ALGORITMO=rsa-sha256`; reiniciar o emissor; nova nota (a rejeitada fica final). |
| E0014 em nota nova | Série e número usados por outro emissor | Mudar a série do Prestador para uma exclusiva. |
| E0037, E0038, E0039 | Município sem convênio ativo ou não parametrizado | Confirmar convênio no Emissor Nacional (ME/EPP com competência a partir de 01/11/2026 tem exceção no E0039). |
| E0041 | `cLocEmi` diferente do município do CNPJ | Corrigir `E2E_MUNICIPIO`. |
| E0116, E0120 | Inscrição municipal informada sem cadastro no município | Omitir `E2E_IM`. |
| E0202 | Tomador igual ao Prestador | Usar outro `E2E_TOMADOR_CNPJ`. |
| E0188, E0190 | CNPJ do Tomador inexistente | Usar um CNPJ real e ativo. |
| 502 do emissor, nota em `erro` | Sefin fora, TLS/mTLS, URL base errada | Logs do emissor; testar a outra URL base; conferir `EMISSOR_SEFIN_TRUSTSTORE` se a cadeia TLS não for reconhecida. |
| Rejeição de XSD/leiaute (400 com `Exxxx`) | Campo do Simples/IBS-CBS fora do XSD 1.02 | Registrar o código; ver a pesquisa e a NT 009/2026. |

Notas rejeitadas ou em erro não são reprocessadas pelo script: corrija a causa e rode de novo (cria nota nova com novo número).

## Fontes primárias

As mesmas de `docs/pesquisa/emissao-nfse-nacional.md`:

- Documentação técnica: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica
- APIs em produção restrita e produção: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/apis-prod-restrita-e-producao
- Produção restrita (XSD e Anexo I, DPS e NFS-e, v1.02): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita
- Manual de contribuintes, Emissor Público API: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/manual-contribuintes-emissor-publico-api-snnfse-v1.0-20250317.pdf
- Manual de contribuintes, API ADN: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/manual-contribuintes-api-adn-snnfse-v1-1-20261103.pdf
- Manual Integrado v1.00.02 (perfil da assinatura): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/leiaute-e-esquemas-antigos/manualintegradosnnfse_v1-00-02-producao.pdf
- Swagger da Sefin (exige certificado de cliente): https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional/docs/index
- Atualizações e implantações: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/atualizacoes-e-implantacoes

A URL base, o formato do `{id}`, os nomes dos campos das respostas e o algoritmo de assinatura não têm fonte primária legível; o que o roteiro descobrir deve voltar para `docs/pesquisa/emissao-nfse-nacional.md` e para as variáveis do emissor.
