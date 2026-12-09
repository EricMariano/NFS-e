# Autenticação por sessão em cookie, com contas

Cada cliente do produto é uma **conta**; usuários (e-mail e senha) pertencem a uma conta, e Prestadores, serviços e tomadores pertencem à conta. A API autentica por sessão guardada no Postgres: o login gera um token aleatório de 256 bits, enviado em cookie `httpOnly`, `SameSite=Lax` (e `Secure` em produção); o banco guarda só o SHA-256 do token. A senha usa argon2id. A sessão expira em 7 dias de inatividade (renovada no máximo uma vez por hora) e nunca passa de 30 dias. Um guard global exige sessão em toda rota, salvo as marcadas com `@Publico()` (`/saude`, `/auth/*`); os módulos de negócio recebem o `contaId` da sessão com `@ContaId()` e filtram toda consulta por ele, nunca por um id vindo do cliente.

O limite de tentativas de login é por e-mail + IP (5 falhas em 15 minutos, depois 429) e fica numa tabela do Postgres, não no Redis: o volume é baixo e evita mais uma dependência no caminho do login.

## Considered Options

- JWT em header ou cookie: sem estado no servidor, mas logout e revogação exigem lista de bloqueio, o que recria a sessão no banco. Descartado.
- Provedor externo (Auth0, Clerk, Cognito): custo e dependência no fluxo principal antes de validar o produto.
- Sessão em Redis: mais rápido, mas o Redis é só fila (ADR 0004) e perder sessões num restart é ruim; o Postgres já é o banco de registro.

## Consequences

- Proteção contra CSRF vem de `SameSite=Lax` e, desde a F7.2, de um middleware que recusa (403) POST/PUT/PATCH/DELETE cujo `Origin` (ou `Referer`) não esteja em `ORIGENS_PERMITIDAS` (padrão: `WEB_ORIGIN`). Requisições sem `Origin` e sem `Referer` passam: não vêm de navegador. A web chama a API com `credentials: 'include'` e o CORS libera só essas origens. O login rotaciona a sessão (token novo e o anterior do navegador é apagado) e a API limita por IP login, cadastro e envio de certificado (em memória, por processo).
- Atrás de proxy reverso, definir `TRUST_PROXY` para o limite de login enxergar o IP real do cliente.
- Cadastro devolve 409 para e-mail já usado (permite descobrir e-mails cadastrados); aceito por ora, rever se houver cadastro aberto na internet.
- Sem recuperação de senha, verificação de e-mail nem papéis dentro da conta; entram quando houver necessidade.
