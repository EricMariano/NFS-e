# Permissões do banco (F7.2)

No compose de dev tudo roda com o usuário `nfse` (dono do banco). Em produção, use três papéis (`scripts/db-papeis.sql`):

| Papel | Uso | Pode |
|---|---|---|
| dono (ex.: `nfse`) | migrações, só no deploy | DDL nos schemas `public` e `emissor` |
| `nfse_api` | API e worker | SELECT/INSERT/UPDATE/DELETE em `public`; nada em `emissor` |
| `nfse_emissor` | emissor | SELECT/INSERT/UPDATE/DELETE em `emissor.certificados`; SELECT/INSERT/UPDATE em `emissor.emissoes`; nada em `public` |

Por quê: um SQL injection ou vazamento da credencial da API não alcança os certificados A1 cifrados (schema `emissor`), e o emissor não lê contas, sessões nem notas. Ninguém além do dono altera o esquema.

## Como aplicar

1. Suba uma vez a API e o emissor com o usuário dono, para criar as tabelas (`DB_MIGRAR_NO_INICIO=true` na API; o emissor migra sozinho).
2. Rode o script como dono ou superusuário (reexecutar é seguro):
   `psql "$URL_ADMIN" -v ON_ERROR_STOP=1 -v dono=nfse -v senha_api=... -v senha_emissor=... -f scripts/db-papeis.sql`
3. Reconfigure os serviços:
   - API e worker: `DATABASE_URL` com `nfse_api` e `DB_MIGRAR_NO_INICIO=false`.
   - Emissor: `EMISSOR_DB_USER=nfse_emissor` e `EMISSOR_DB_PASSWORD`; o Flyway continua com o dono: `SPRING_FLYWAY_USER` e `SPRING_FLYWAY_PASSWORD`.
4. Em cada deploy com migração nova: rode a API (ou o emissor) uma vez com o dono antes de trocar para os papéis restritos. Os privilégios de tabelas novas vêm de `ALTER DEFAULT PRIVILEGES` no script (o dono precisa ser o mesmo `dono` informado).

Conferência rápida: `psql` como `nfse_api` e `SELECT * FROM emissor.certificados` deve dar `permission denied`.
