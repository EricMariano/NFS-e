# Drizzle ORM no Postgres, com migrações versionadas

A API acessa o Postgres com Drizzle ORM sobre o driver `pg`. O esquema vive em `apps/api/src/db/schema.ts` e as migrações SQL, geradas por `drizzle-kit`, em `apps/api/drizzle`, versionadas no repositório (`db:generate`, `db:migrate`). Colunas `numeric` usam `mode: 'string'`, para que dinheiro e alíquotas nunca passem por `number`. Testes de integração criam um schema exclusivo por execução, aplicam as migrações nele e o apagam ao final.

## Considered Options

- Prisma: gerador e engine próprios pesam no build e no Dockerfile; o SQL escondido atrapalha transações explícitas e `SELECT ... FOR UPDATE`, que a numeração da DPS e o outbox exigem (ADR 0004).
- TypeORM: decorators e migrações menos previsíveis; tipagem mais fraca.
- Kysely ou SQL puro: bom controle, mas sem esquema único de onde gerar migrações.

## Consequences

- O esquema `emissor` do Postgres pertence ao Flyway do emissor (Java); a API nunca lê nem escreve nele.
