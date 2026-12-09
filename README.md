# NFS-e para PJ de TI no Simples Nacional

Emissão de NFS-e Nacional e simulador de IBS/CBS para PJs de TI no Simples Nacional. Produto em `docs/produto.md`, vocabulário em `GLOSSARY.md`, regras para agentes em `CLAUDE.md`, plano das fases em `docs/plano/fases.md`.

## O que o MVP faz

- Cadastro do Prestador (CNPJ, Simples, anexo) e upload do certificado A1.
- Alíquota efetiva do Simples calculada a partir da receita e da folha, com conferência contra o extrato do DAS.
- Serviços com NBS e cClassTrib confirmados pelo usuário; Tomadores PJ, PF e exterior.
- Emissão de NFS-e Nacional direto na Sefin, na produção restrita (DPS assinada, mTLS), com prévia de IBS/CBS, XML guardado e DANFSe em PDF.
- Notas mensais recorrentes para contratos fixos.
- Simulador: Simples "por dentro" × IBS/CBS "por fora", 2026 × 2027.

Nenhum tributo é calculado por LLM: IBS, CBS e bases vêm das calculadoras oficiais da Receita; só a alíquota efetiva do Simples é código determinístico e testado.

## Arquitetura

```
web (React) ──HTTP──> api (NestJS) ──outbox──> Redis/BullMQ ──> worker (mesma imagem da api)
                        │                                           │
                        ├── calculadoras da Receita (HTTP)          ├── calculadora do Simples
                        └── emissor (Java) ── mTLS ──> Sefin Nacional
                              └── XML no bucket S3 com Object Lock
Postgres: schema público (API) e schema `emissor` (certificados cifrados e emissões)
```

| Pasta | O que é | Porta no host |
|---|---|---|
| `apps/web` | React + Vite, SPA servida por nginx no container (ADR 0005) | 5173 (dev) / 5180 (container) |
| `apps/api` | NestJS: API HTTP (`dist/main.js`) e worker BullMQ (`dist/worker.js`), processos separados | 3000 (só a API) |
| `services/emissor` | Java 25 + Spring Boot: monta, assina e transmite a DPS; custódia do certificado (ADRs 0003, 0009) | 8090 |
| `services/calculadoras` | Calculadoras RTC da Receita: Simples e regime regular, imagens fixadas por commit | 8082 / 8081 |
| `services/danfse` | Gerador de DANFSe da Receita | 8083 |
| `packages/contratos` | `openapi.json` da API e tipos gerados, usados pela web | |
| `compose.yaml` | Postgres 5433, Redis 6380, S3 local (Versity) 7070 e os serviços acima | |

Decisões em `docs/adr/`: [0001](docs/adr/0001-aliquota-efetiva-calculada-pelo-produto.md) alíquota efetiva, [0002](docs/adr/0002-emissao-direta-na-sefin-nacional.md) emissão direta na Sefin, [0003](docs/adr/0003-emissor-em-java-isolado.md) emissor em Java, [0004](docs/adr/0004-fila-bullmq-com-outbox.md) fila com outbox, [0005](docs/adr/0005-monorepo-pronto-para-separar.md) monorepo, [0006](docs/adr/0006-xml-em-bucket-com-object-lock.md) XML no bucket, [0007](docs/adr/0007-drizzle-no-postgres.md) Drizzle, [0008](docs/adr/0008-autenticacao-por-sessao.md) sessão, [0009](docs/adr/0009-custodia-do-certificado-no-emissor.md) certificado no emissor.

## Pré-requisitos

Docker, Node 22 (`.nvmrc`) e pnpm 10. Java não é necessário na máquina: tudo que é Java compila dentro do Docker.

## Subir tudo

```bash
cp .env.example .env
pnpm install
docker compose --profile apps up -d --build    # tudo em containers; web em http://localhost:5180
```

O primeiro build demora alguns minutos: as calculadoras são compiladas de commits fixos dos repositórios da Receita e o banco SQLite é gerado com Flyway.

Perfis do compose:

- **sem perfil** (`pnpm infra:up`): postgres, redis, s3 (+ `s3-init`, que cria o bucket com Object Lock), calculadora-simples, calculadora-regular, danfse e emissor. Para desenvolver com `pnpm dev:api`, `pnpm dev:worker` e `pnpm dev:web` (http://localhost:5173) em cima disso.
- **`apps`**: acrescenta api, worker e web.

Serviços e portas no host: web 5180, api 3000, emissor 8090, calculadora-regular 8081, calculadora-simples 8082, danfse 8083, postgres 5433, redis 6380, s3 7070. O worker não abre porta. A porta de saúde do emissor (9190) não é publicada.

Uma NFS-e de exemplo calculada direto na calculadora do Simples: `pnpm exemplo:nfse`. Swagger das calculadoras: http://localhost:8082/api/swagger-ui.html e http://localhost:8081/api/swagger-ui.html. Swagger da API: `/docs` (só fora de produção).

## Variáveis de ambiente

- Raiz: [`.env.example`](.env.example): Postgres, S3, `EMISSOR_CHAVE_MESTRA`, `EMISSOR_TOKEN` e as variáveis da Sefin e da assinatura. Os valores são só de desenvolvimento.
- API e worker: [`apps/api/.env.example`](apps/api/.env.example): `DATABASE_URL`, `REDIS_URL`, URLs das calculadoras, do emissor e do DANFSe, cookie, CSRF (`ORIGENS_PERMITIDAS`), `TRUST_PROXY`, limites, logs e cron das recorrências.
- Emissor: padrões e comentários em `services/emissor/src/main/resources/application.yml`.

## Testes

```bash
pnpm -r typecheck
pnpm -r test            # vitest; --maxWorkers=3 se a máquina estiver carregada
```

Os testes de integração da API usam o Postgres e o Redis locais (`docker compose up -d postgres redis`; padrões em `DATABASE_URL` e `REDIS_URL`) e os que dependem das calculadoras ou do DANFSe se pulam sozinhos se elas não responderem.

O emissor (testes no Postgres do compose; a máquina pode ter só Java 17, então roda em container Java 25):

```bash
docker run --rm --network nfse_default -v "$PWD/services/emissor":/src -v nfse-m2:/root/.m2 \
  -w /src maven:3.10.2-eclipse-temurin-25 mvn -B -q test
```

No CI (`.github/workflows/ci.yml`): typecheck, testes, `openapi.json` em dia, build da web, `mvn test` do emissor e um smoke test que constrói as imagens de api, web e emissor e as sobe. O workflow agendado `calculadoras.yml` constrói as calculadoras e roda `scripts/checar-versao-calculadoras.sh` (`dbAtualizada` nas duas).

## Contrato OpenAPI

A API gera `packages/contratos/openapi.json` sem subir servidor; os tipos da web saem dele. Depois de mudar controllers ou DTOs:

```bash
pnpm --filter @nfse/api openapi:gerar
pnpm --filter @nfse/contratos gerar
```

O CI falha se o resultado commitado estiver desatualizado. Migrações do banco: `pnpm --filter @nfse/api db:generate` e `db:migrate`.

## Fluxo de uso

1. Crie a conta e entre (`/cadastro`, `/entrar`).
2. **Prestador**: CNPJ, município, regime e anexo; envie o certificado A1 (`.pfx` + senha). O emissor o guarda cifrado; a API só vê titular e validade.
3. **Serviço**: descrição, NBS, cTribNac e cClassTrib; confirme a classificação (sem confirmação o serviço não emite). Confirme os códigos com um contador (`PENDENCIAS.md`).
4. **Tomador**: PJ, PF ou exterior.
5. **Alíquota efetiva**: lance receita e folha mensais; a tela mostra a memória do cálculo e compara com a alíquota do extrato do DAS.
6. **Nota**: escolha Tomador, Serviço, valor e competência, veja a prévia de IBS/CBS e emita. A API grava nota e outbox na mesma transação; o worker publica na fila, chama o emissor e acompanha até `emitida`, `rejeitada` ou `erro`. Reprocessar nunca duplica a nota (idempotência pelo Id da DPS).
7. No detalhe da nota baixe o **XML** (conferido pelo SHA-256) e o **DANFSe** (PDF).
8. **Notas mensais**: cadastre uma recorrência (Tomador, Serviço, valor, dia); o worker cria a nota de cada competência todo dia às 8h (`RECORRENCIAS_CRON`).
9. **Simulador**: compara Simples "por dentro" × IBS/CBS "por fora", em 2026 e 2027, com os valores das calculadoras oficiais.

## Logs e correlationId

Logs em JSON (pino na API e no worker; ECS no emissor), com senha, certificado, cookie e token redigidos. Cada ação carrega um `correlationId` (header `X-Correlation-Id`, gerado se faltar) que atravessa web, API, worker e emissor:

```bash
docker compose logs api worker emissor | grep <correlationId>
```

`LOG_FORMATO` e `LOG_NIVEL` ajustam o formato e o nível.

## Produção restrita

O ambiente só transmite para a produção restrita da Sefin (sem valor fiscal). O emissor só vai para a produção real com `EMISSOR_AMBIENTE=producao` e `EMISSOR_CONFIRMA_PRODUCAO=sim`. O roteiro de ponta a ponta com certificado real, as variáveis a ajustar (`EMISSOR_SEFIN_URL`, `EMISSOR_SEFIN_ID_DPS_FORMATO`, `EMISSOR_ASSINATURA_ALGORITMO`) e os erros comuns estão em [`docs/runbook-producao-restrita.md`](docs/runbook-producao-restrita.md) (script `scripts/e2e-producao-restrita.sh`). Permissões do banco em produção: [`docs/seguranca-banco.md`](docs/seguranca-banco.md).

## Pendências

O que só o usuário pode fazer (segredos de produção, certificado, conferências com contador, HTTPS) fica em [`PENDENCIAS.md`](PENDENCIAS.md).

## Atualizando as calculadoras

Os commits ficam em `services/calculadoras/Dockerfile` (`REGULAR_SHA` e `SIMPLES_SHA`) e `services/danfse/Dockerfile` (`DANFSE_SHA`). As duas calculadoras usam o banco gerado pelo repositório do regime regular: atualize os dois SHAs juntos e confira `pnpm calculadoras:versao` (`GET /api/versao/status`, campo `dbAtualizada`).
