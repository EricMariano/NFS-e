# NFS-e para PJ de TI no Simples Nacional

Emissão de NFS-e Nacional e simulador de IBS/CBS. Contexto do produto em `docs/produto.md`, decisões em `docs/adr/`, regras para agentes em `CLAUDE.md`.

## Estrutura

| Pasta | O que é | Porta no host |
|---|---|---|
| `apps/web` | React + Vite | 5173 (dev) / 5180 (container) |
| `apps/api` | NestJS | 3000 |
| `services/emissor` | Java 25 + Spring Boot: assina e transmite a DPS | 8090 |
| `services/calculadoras` | Calculadoras RTC da Receita (Simples e regime regular) | 8082 / 8081 |
| `services/danfse` | Gerador de DANFSe da Receita | 8083 |
| `compose.yaml` | Postgres 5433, Redis 6380, S3 local 7070 e os serviços acima | |

## Rodando

Pré-requisitos: Docker, Node 22 e pnpm. Java não é necessário na máquina: tudo que é Java compila dentro do Docker.

```bash
cp .env.example .env
pnpm install
pnpm infra:up          # sobe infraestrutura, calculadoras, DANFSe e emissor
pnpm exemplo:nfse      # NFS-e de exemplo direto na calculadora do Simples
pnpm dev:api           # API em http://localhost:3000
pnpm dev:web           # web em http://localhost:5173
```

O primeiro `infra:up` demora alguns minutos: as imagens das calculadoras são compiladas a partir de commits fixos dos repositórios da Receita, e o banco SQLite é gerado com Flyway durante o build.

Para rodar tudo em containers, inclusive API e web: `docker compose --profile apps up -d --build` e abra http://localhost:5180.

## Endpoints úteis

- `GET  /saude` — API e calculadoras
- `GET  /calculos/simples/nfse/exemplo` — NFS-e de exemplo calculada pela calculadora do Simples
- `POST /calculos/simples/nfse` — mesma chamada com uma operação informada (contrato em `apps/api/src/calculadoras/calculadora-simples.types.ts`)
- Swagger das calculadoras: http://localhost:8082/api/swagger-ui.html e http://localhost:8081/api/swagger-ui.html

## Atualizando as calculadoras

Os commits ficam em `services/calculadoras/Dockerfile` (`REGULAR_SHA` e `SIMPLES_SHA`) e `services/danfse/Dockerfile` (`DANFSE_SHA`). As duas calculadoras usam o banco gerado pelo repositório do regime regular: atualize os dois SHAs juntos e confira `GET /api/versao/status` em cada uma.
