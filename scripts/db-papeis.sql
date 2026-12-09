-- Papéis de banco com privilégio mínimo (F7.2). NÃO é usado no compose de dev, onde tudo roda com o
-- usuário `nfse` (dono). Em produção/staging:
--
--   dono        (nfse): dono dos schemas `public` e `emissor`; roda migrações (Drizzle e Flyway). Só no deploy.
--   nfse_api    : API e worker. Só DML nas tabelas de `public`; sem acesso ao schema `emissor`
--                 (onde ficam os certificados A1 cifrados) e sem DDL.
--   nfse_emissor: emissor. Só DML nas tabelas do schema `emissor`; sem acesso a `public`.
--
-- Uso (como superusuário ou dono, depois da PRIMEIRA migração, para os schemas existirem; reexecutar é seguro):
--   psql "$URL_ADMIN" -v ON_ERROR_STOP=1 \
--     -v dono=nfse -v senha_api="$(openssl rand -hex 24)" -v senha_emissor="$(openssl rand -hex 24)" \
--     -f scripts/db-papeis.sql
-- Guarde as senhas no gerenciador de segredos (DATABASE_URL da API e EMISSOR_DB_PASSWORD do emissor).
-- O banco é o corrente (conecte-se ao banco da aplicação). Orientação completa: docs/seguranca-banco.md.

\set ON_ERROR_STOP on

-- Papéis (criação idempotente; a senha é sempre reaplicada).
SELECT 'CREATE ROLE nfse_api LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nfse_api') \gexec
SELECT 'CREATE ROLE nfse_emissor LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nfse_emissor') \gexec
ALTER ROLE nfse_api WITH LOGIN PASSWORD :'senha_api' NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER ROLE nfse_emissor WITH LOGIN PASSWORD :'senha_emissor' NOSUPERUSER NOCREATEDB NOCREATEROLE;

-- Ninguém além do dono cria objetos em `public` (PG15+ já fecha por padrão; aqui fica explícito).
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SELECT format('GRANT CONNECT ON DATABASE %I TO nfse_api, nfse_emissor', current_database()) \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'dono') \gexec

-- ---- API: DML em public, nada em emissor ----
GRANT USAGE ON SCHEMA public TO nfse_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nfse_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO nfse_api;
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nfse_api', :'dono') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO nfse_api', :'dono') \gexec
-- Migrações do Drizzle (schema `drizzle`) são do dono: a API roda com DB_MIGRAR_NO_INICIO=false.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'drizzle') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA drizzle FROM nfse_api, nfse_emissor';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'emissor') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA emissor FROM nfse_api';
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA emissor FROM nfse_api';
  END IF;
END $$;

-- ---- Emissor: DML em emissor, nada em public ----
REVOKE ALL ON SCHEMA public FROM nfse_emissor;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM nfse_emissor;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'emissor') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA emissor TO nfse_emissor';
    -- Certificados: o emissor apaga ou zera o material ao substituir/remover (F7.2).
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON emissor.certificados TO nfse_emissor';
    -- Emissões nunca são apagadas (obrigação de guarda, ADR 0006).
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON emissor.emissoes TO nfse_emissor';
    -- O histórico do Flyway fica só com o dono (o emissor migra com SPRING_FLYWAY_USER).
    EXECUTE 'REVOKE ALL ON emissor.flyway_schema_history FROM nfse_emissor';
  END IF;
END $$;
