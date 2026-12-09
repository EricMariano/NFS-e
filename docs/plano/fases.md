# Plano de execução do MVP em fases

9/12/2026. Escopo do MVP em `CLAUDE.md`; produto em `docs/produto.md`; decisões em `docs/adr/`.

Cada task é executada por um subagent (Sonnet) e vira um commit próprio, com o ID da task no título (`F2.3: ...`). Ações que só o usuário pode fazer vão para `PENDENCIAS.md`, na raiz.

Há duas trilhas que podem andar em paralelo, porque não tocam os mesmos arquivos:

- **Trilha TS**: `apps/api`, `apps/web`, `packages/*` (fases 0, 2, 3, 4, 5, 6).
- **Trilha Java**: `services/emissor` (fase 1).

## Regras para os agentes

1. Leia `CLAUDE.md`, `GLOSSARY.md`, as ADRs citadas na task e esta seção antes de começar. Use o vocabulário do glossário (Prestador, Tomador, DPS, NFS-e, DANFSe) em código, tabelas e telas.
2. Não faça `git commit`, `git push` nem altere branches. Quem commita é o orquestrador, depois de revisar.
3. Mexa só nos arquivos da sua trilha. Na trilha Java, não altere `compose.yaml`, `.env.example` da raiz nem nada fora de `services/emissor` e `docs/`: descreva no relatório a mudança necessária.
4. Dinheiro e alíquotas: `numeric` no Postgres, string no JSON, `decimal.js` (TS) ou `BigDecimal` (Java). Nunca `number`/`double` para valor monetário.
5. Certificado A1 e senha: nunca em log, nunca em arquivo versionado, nunca em mensagem de erro. Testes geram certificados autoassinados em tempo de execução.
6. Só produção restrita. Nenhum código pode transmitir para a produção da Sefin sem `EMISSOR_AMBIENTE=producao` e uma confirmação explícita.
7. Toda task termina com testes passando: `pnpm -r typecheck` e `pnpm -r test` (TS) ou `mvn test` dentro de container Java 25 (a máquina tem só Java 17):
   `DOCKER_CONFIG=/private/tmp/claude-501/s/429126041237/scratchpad/docker-sem-cred docker run --rm --network nfse_default -v "$PWD/services/emissor":/src -v nfse-m2:/root/.m2 -w /src maven:3.10.2-eclipse-temurin-25 mvn -B -q test` (os testes do emissor usam o Postgres do compose; o `DOCKER_CONFIG` contorna o credential helper do Docker Desktop, que trava neste ambiente: use-o em todo comando docker)
8. O ambiente local já está de pé (`docker compose ps`): Postgres 5433, Redis 6380, S3 7070, calculadora regular 8081, Simples 8082, DANFSe 8083, emissor 8090. O container `api` ocupa a porta 3000; para subir a API local use `PORT=3100`. Não derrube nem recrie containers sem necessidade; se precisar reconstruir um serviço, use `docker compose up -d --build <serviço>`.
9. Dependências novas: versões estáveis atuais. Instale com `pnpm --filter <pacote> add ...`.
10. Comentários e documentação em português, curtos. Sem refatorar o que não é da task.
11. Pesquisa: use fontes primárias (gov.br/nfse, Receita Federal, Planalto, repositórios da Receita no GitHub). Registre o que achou em `docs/pesquisa/<tema>.md` com links. Se uma regra tributária não puder ser confirmada em fonte primária, não invente: marque como pendência para o usuário.
12. Relatório final (sua última mensagem), em português:
    - **Feito**: o que entregou e os arquivos principais.
    - **Verificação**: comandos rodados e resultado.
    - **Pendências do usuário**: itens prontos para colar em `PENDENCIAS.md` (checklist + por que + como fazer), ou "nenhuma".
    - **Desvios**: o que ficou diferente do pedido e por quê.
    - **Mudanças fora da trilha** (só trilha Java): o diff sugerido para `compose.yaml`/`.env.example`.

## Decisões tomadas para o plano

Valem para todas as tasks; as que mudam arquitetura viram ADR na própria task.

- **Testes TS**: Vitest (com `unplugin-swc` na API, por causa dos decorators do Nest).
- **Banco na API**: Drizzle ORM + `drizzle-kit` para migrações, driver `pg`. `numeric` mapeado como string. ADR 0007.
- **Autenticação**: e-mail e senha (argon2id), sessão em cookie `httpOnly`, `SameSite=Lax`, guardada no Postgres. Cada Prestador pertence a uma conta; toda consulta é filtrada pela conta da sessão. ADR 0008.
- **Contratos**: `@nestjs/swagger` gera `openapi.json`; `openapi-typescript` gera os tipos em `packages/contratos`; a web usa `openapi-fetch`. Nenhum import de `apps/api` na web (ADR 0005).
- **Web**: React Router, TanStack Query, CSS simples (sem framework de UI).
- **Validação de entrada na API**: `class-validator` + `class-transformer` com `ValidationPipe` global.
- **Emissor**: guarda o certificado cifrado (AES-256-GCM, chave mestra em `EMISSOR_CHAVE_MESTRA`) no schema `emissor` do Postgres, com Flyway próprio. API → emissor autenticado por token compartilhado (`EMISSOR_TOKEN`). ADR 0009.
- **Worker**: mesmo pacote `apps/api`, entrypoint separado (`src/worker.ts`), processo e serviço de compose próprios (ADR 0004).

---

## Fase 0 — Fundação de engenharia (trilha TS)

### F0.1 Testes na API
- Vitest + `unplugin-swc` em `apps/api`; script `test` no app e `pnpm -r test` na raiz.
- Testes de `parseJsonDecimal` (decimais preservados como texto, inteiros seguros como number, expoente) e do `CalculosController` com cliente falso (erro do serviço vira 502).
- Teste de integração da calculadora do Simples com o exemplo de `exemplos/`, pulado automaticamente se `localhost:8082` não responder.
- Aceite: `pnpm -r test` verde.

### F0.2 Banco de dados na API (ADR 0007)
- Drizzle + `pg` em `apps/api/src/db`; migrações em `apps/api/drizzle`; scripts `db:generate` e `db:migrate`; `DATABASE_URL` no `.env.example` da API e no `compose.yaml` (serviço `api`).
- Módulo Nest que expõe o cliente Drizzle; `GET /saude` passa a checar o Postgres.
- Helper de teste que cria um schema/banco isolado por execução e roda as migrações.
- Escrever `docs/adr/0007-drizzle-no-postgres.md` (curta, no estilo das outras).
- Aceite: migração inicial aplicada no Postgres local; teste de integração do helper verde.

### F0.3 Contas e autenticação (ADR 0008)
- Tabelas `contas`, `usuarios`, `sessoes`. Endpoints: `POST /auth/cadastro`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/eu`.
- argon2id; cookie `httpOnly`, `SameSite=Lax`, `Secure` fora de dev; expiração e renovação; guard global com `@Publico()` para rotas abertas (`/saude`, `/auth/*`).
- Decorator/serviço que dá o `contaId` da sessão para os módulos de negócio.
- Limite de tentativas de login por e-mail+IP (em Redis ou tabela).
- Aceite: testes de integração do fluxo cadastro → login → eu → logout e de rota protegida sem sessão (401).

### F0.4 OpenAPI e `packages/contratos`
- `@nestjs/swagger` na API; script `openapi:gerar` que escreve `packages/contratos/openapi.json` sem subir servidor HTTP.
- `packages/contratos` com tipos gerados por `openapi-typescript` e script `gerar`.
- Teste/CI que falha se o `openapi.json` commitado estiver desatualizado.
- Aceite: `pnpm --filter @nfse/contratos gerar` produz tipos que compilam.

### F0.5 Base da web
- React Router, TanStack Query, cliente `openapi-fetch` tipado por `@nfse/contratos`, layout com navegação, telas de cadastro de conta e login, rota protegida.
- Vitest + Testing Library para a web, com um teste do fluxo de login usando fetch falso.
- Aceite: `pnpm --filter @nfse/web build` e testes verdes.

### F0.6 CI
- `.github/workflows/ci.yml`: install, typecheck, testes TS (com serviços Postgres e Redis), `mvn test` do emissor, checagem do `openapi.json`.
- `scripts/checar-versao-calculadoras.sh`: chama `GET /versao/status` nas duas calculadoras e falha se `dbAtualizada` for `false` (não usar `aplicacaoAtualizada` no Simples). Workflow agendado semanal que constrói as imagens e roda o script.
- Aceite: YAML válido (`actionlint` se disponível); script testado contra as calculadoras locais.

## Fase 1 — Emissor Java (trilha Java)

### F1.1 Pesquisa da emissão na Sefin Nacional
- Ler a documentação técnica em https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica: manual da API do Emissor Público Nacional, leiaute da DPS vigente (NT 009/2026), XSDs, URLs da produção restrita, regras de assinatura (algoritmos, elemento assinado, canonicalização), formato do envio (XML compactado em GZip e Base64 dentro de JSON, se for o caso), consulta por chave e por Id da DPS, códigos de erro, regra de formação do Id da DPS.
- Baixar os XSDs vigentes para `services/emissor/src/main/resources/xsd/` (com a versão no caminho).
- Escrever `docs/pesquisa/emissao-nfse-nacional.md` com o resumo e os links.
- Aceite: documento cobre todos os itens acima, cada um com link de fonte; XSDs no repositório.

### F1.2 Custódia do certificado A1 (ADR 0009)
- Flyway no emissor, schema `emissor`, tabela de certificados (id, CNPJ, titular, validade, PKCS#12 e senha cifrados com AES-256-GCM, nonce, versão da chave).
- `POST /certificados` (multipart: arquivo, senha, CNPJ esperado): valida o PKCS#12, extrai o CNPJ do titular (OID ICP-Brasil 2.16.76.1.3.3 ou CN), confere com o esperado, recusa vencido. `GET /certificados/{id}` devolve só metadados.
- Autenticação por header com `EMISSOR_TOKEN`. Nada do certificado ou da senha em log, exceção ou resposta.
- Escrever `docs/adr/0009-custodia-do-certificado-no-emissor.md`.
- Aceite: testes com PKCS#12 autoassinado gerado no teste (CNPJ certo, CNPJ errado, vencido, senha errada); teste que captura os logs e prova que a senha não aparece.

### F1.3 Montagem da DPS e validação por XSD
- DTO JSON de entrada (prestador, tomador, serviço, valores, classificação de IBS/CBS: `indFinal`, `cIndOp`, CST, cClassTrib) → XML da DPS no leiaute vigente (XSD 1.02), com Id da DPS formado pela regra oficial.
- A DPS 1.02 não leva valores de IBS/CBS: a Sefin calcula e grava na NFS-e (ver `docs/pesquisa/emissao-nfse-nacional.md`). Respeitar as regras do Simples achadas na F1.1 (sem `prest/xNome` e `prest/end`, `regApTribSN` obrigatório, `pTotTribSN`, sem `pAliq` sem retenção).
- Validação contra o XSD antes de assinar.
- Aceite: testes com XML de referência (golden file) para tomador PJ nacional e tomador no exterior; teste de XSD inválido.

### F1.4 Assinatura XMLDSig
- Assinatura no padrão do manual (F1.1) com o certificado custodiado. Algoritmo configurável (padrão RSA-SHA1/SHA-1, como no manual), conferindo que o JDK 25 aceita SHA-1 em XMLDSig (pode exigir ajuste de `jdk.xml.dsig.secureValidationPolicy`).
- Aceite: teste que assina e verifica a assinatura com a chave pública; teste de canonicalização estável.

### F1.5 Cliente da Sefin Nacional com mTLS
- Envio da DPS e consulta por Id da DPS e por chave de acesso, com mTLS usando o certificado do Prestador.
- URL da produção restrita por configuração; trava que impede produção sem `EMISSOR_AMBIENTE=producao` e `EMISSOR_CONFIRMA_PRODUCAO=sim`.
- Tratamento de rejeição (códigos e mensagens da Sefin) e de falha de rede.
- Aceite: testes com servidor HTTP falso (WireMock ou MockWebServer) cobrindo sucesso, rejeição, timeout e a trava de produção.

### F1.6 Emissão idempotente e XML no bucket
- `POST /emissoes`: recebe o DTO da F1.3 e o id do certificado; idempotente pelo Id da DPS (tabela de emissões; ao reprocessar, consulta a Sefin pelo Id antes de reenviar).
- Grava o XML da NFS-e no bucket (Object Lock, ADR 0006): objeto primeiro, linha depois; devolve chave de acesso, número, chave do objeto e SHA-256.
- `GET /emissoes/{idDps}` (status) e `GET /emissoes/{idDps}/xml` (confere o SHA-256 antes de devolver).
- Aceite: testes de idempotência (duas chamadas, um envio), de ordem de gravação e de hash divergente.

### F1.7 Conferir a NFS-e achada pelo Id da DPS
- Hoje, com E0014 ou numa retomada, o emissor consulta a Sefin pelo Id da DPS e trata a nota achada como sua. Se o número já tiver sido usado por outro emissor (Emissor Nacional web ou outro sistema), o emissor adotaria a nota de outra operação.
- Antes de aceitar, comparar a NFS-e achada com a DPS montada (CNPJ do Prestador, documento do Tomador, `vServ`, `dCompet`, cTribNac). Divergência: status `CONFLITO_NUMERACAO`, com código fixo, sem gravar no bucket, para a API sinalizar ao usuário.
- Aceite: testes com servidor Sefin falso para nota igual (aceita) e diferente (conflito).

## Fase 2 — Cadastros (trilha TS)

### F2.1 Prestador
- Tabela e CRUD `/prestadores`: CNPJ (com dígitos verificadores), razão social, nome fantasia, município (código IBGE), inscrição municipal opcional, regime (`opSimpNac` 3), anexo padrão, e-mail. Filtrado pela conta.
- Aceite: testes de validação de CNPJ e de isolamento entre contas.

### F2.2 Upload do certificado A1 (depende de F1.2)
- `POST /prestadores/:id/certificado` repassa o multipart ao emissor sem gravar em disco nem logar; guarda no Prestador só id, titular e validade.
- Cliente HTTP do emissor na API (`EMISSOR_URL`, `EMISSOR_TOKEN`).
- Aceite: teste com emissor falso; teste que garante que o corpo não aparece em log.

### F2.3 Serviços
- Tabela e CRUD `/servicos`: descrição, NBS, código de tributação nacional (cTribNac), cClassTrib, `cAtivSN`, `tribISSQN`, e campo `confirmadoEm` (o usuário confirma a classificação).
- Endpoints de apoio que listam opções de NBS e cClassTrib a partir dos dados abertos da calculadora do regime regular (cache em memória).
- Aceite: testes; serviço sem confirmação não pode ser usado para emitir (regra exposta para a F4).

### F2.4 Tomadores
- Tabela e CRUD `/tomadores`: PJ nacional (CNPJ), PF (CPF), exterior (NIF ou motivo de não ter, país ISO, endereço). Validação de CPF/CNPJ.
- CNPJ alfanumérico (vigente desde jul/2026; o XSD 1.02 já aceita `[0-9A-Z]{14}`): `cnpjValido` em `apps/api/src/comum/documentos.ts` passa a aceitar letras, com o DV oficial da Receita, e vale também para o Prestador.
- Município IBGE: há códigos oficiais que não batem com o dígito verificador convencional. Trocar a validação por formato (7 dígitos, UF existente) para não recusar município válido.
- Aceite: testes dos três tipos e de isolamento entre contas.

### F2.5 Telas de cadastro
- Prestador (com upload do certificado e validade em destaque), serviços (com busca de NBS/cClassTrib e confirmação explícita), tomadores.
- Aceite: build e testes da web verdes; regenerar `packages/contratos`.

### F2.6 Ajustes do contrato OpenAPI e lista de cTribNac
- Corrigir o que a F2.5 contornou na web: parâmetro `path` `{id}` não declarado em `/prestadores/{id}`, `/servicos/{id}`, `/tomadores/{id}`; campos de texto anuláveis gerados como `Record<string, never> | null` (falta `type: String`); corpo do 422 do certificado e dos outros 422 com `codigo` não documentado. Depois, remover os contornos da web (`paramId`, `textoOuNulo`, casts do erro).
- Lista de cTribNac (lista de serviços nacional) com endpoint de apoio `GET /servicos/apoio/tributacao-nacional`, a partir da documentação oficial (planilhas do pacote da NFS-e), e busca na tela de Serviços.
- Aceite: tipos gerados sem `never` indevido; build e testes verdes.

## Fase 3 — Alíquota efetiva do Simples (ADR 0001, trilha TS)

### F3.1 Pesquisa das tabelas
- Anexos I a V da LC 123/2006 (faixas, alíquota nominal, parcela a deduzir, percentuais de repartição) e a repartição com CBS e IBS a partir de 2027 (LC 214/2025 e regulamentação). Regra do Fator R, do teto de ISS de 5% e da redistribuição (campo `semRedistribuicaoISS` da calculadora). Como a calculadora oficial usa esses números (ler o código e os testes do repositório do Simples).
- Escrever `docs/pesquisa/aliquota-efetiva-simples.md` com fontes. Qualquer número sem fonte primária vira pendência.
- Aceite: documento com tabelas e links.

### F3.2 Cálculo determinístico da alíquota efetiva
- Módulo puro em `apps/api/src/simples/` com `decimal.js`: RBT12, folha de 12 meses, Fator R, faixa, alíquota efetiva `(RBT12 × nominal − PD) / RBT12`, parcelas de CBS e IBS por anexo, com e sem redistribuição do ISS; monta o objeto `aliquotasEfetivas` da calculadora.
- Aceite: testes por tabela cobrindo todas as faixas, limites exatos, Fator R em 28%, início de atividade (RBT12 proporcional) e os números do exemplo de `exemplos/` quando reproduzíveis.

### F3.3 Receita, folha e conferência com o DAS
- Tabelas de receita bruta e folha mensais por Prestador; `GET /prestadores/:id/aliquota-efetiva?competencia=AAAA-MM` devolve o cálculo com a memória; o usuário informa a alíquota do extrato do DAS e a API mostra a diferença.
- Tela de lançamento mensal e de conferência.
- Aceite: testes da API e da web.

## Fase 4 — Emissão ponta a ponta (trilha TS, depende de F1 e F2)

### F4.1 Notas, numeração da DPS e outbox
- Tabelas `notas` (status: rascunho, enfileirada, processando, emitida, rejeitada, erro; série; número; Id da DPS; valores em numeric) e `outbox`.
- Numeração sequencial por Prestador e série sem buracos nem repetição sob concorrência.
- `POST /notas` grava nota e outbox na mesma transação.
- Aceite: teste concorrente de numeração; teste de atomicidade nota+outbox.

### F4.2 Publicador do outbox, BullMQ e worker
- Antes: a numeração da DPS passa a ser por CNPJ do Prestador + série (global, não por Prestador da conta), porque a Sefin identifica a DPS por município, CNPJ, série e número. Dois Prestadores com o mesmo CNPJ em contas diferentes não podem gerar o mesmo Id.
- `src/worker.ts` com processo próprio; publicador lê o outbox e enfileira com `jobId` = Id da DPS; retentativas com backoff. Serviço `worker` no `compose.yaml` (perfil `apps`) e script `dev:worker`.
- Aceite: teste de integração com Redis local: mesma linha publicada duas vezes gera um job.

### F4.3 Job de emissão
- Calcula IBS/CBS na calculadora do Simples (alíquotas da F3) para mostrar e guardar a prévia (a DPS leva só a classificação; o valor oficial vem na NFS-e devolvida pela Sefin, que deve ser lido do XML e gravado), monta o DTO do emissor, chama `POST /emissoes`, grava chave de acesso, número, chave do objeto e SHA-256; trata rejeição (status `rejeitada` com motivo) e falha transitória (retentativa).
- `POST /notas/previa`: mesmo cálculo de IBS/CBS sem gravar nada, ligado ao espaço já reservado na tela Nova nota (F4.5). `GET /notas` passa a devolver o nome do Tomador (da fotografia) para a lista.
- Aceite: testes com calculadora e emissor falsos; reprocessar uma nota emitida não chama o emissor de novo.

### F4.4 DANFSe e download do XML
- `GET /notas/:id/xml` (via emissor, que confere o hash) e `GET /notas/:id/danfse` (XML → sidecar DANFSe → PDF).
- Aceite: teste de integração com o sidecar local usando um XML de NFS-e de exemplo.

### F4.5 Telas de emissão
- Nova nota (tomador, serviço confirmado, valor, competência, prévia do cálculo), lista com status (atualização automática), detalhe com download de XML e DANFSe.
- Aceite: build e testes da web verdes.

## Fase 5 — Nota recorrente mensal (trilha TS)

### F5.1 Contratos recorrentes
- Tabela e CRUD `/recorrencias` (tomador, serviço, valor, dia do mês, início, fim, ativa). Job agendado diário (BullMQ job scheduler) cria as notas da competência pelo fluxo da F4; unicidade (recorrência, competência).
- Aceite: teste de que rodar o agendador duas vezes no mesmo dia cria uma nota.

### F5.2 Tela de recorrências
- Aceite: build e testes da web verdes.

## Fase 6 — Simulador (trilha TS)

### F6.1 Pesquisa do simulador
- Como a calculadora do Simples representa "por dentro" e "por fora" (`regApIBSCBSSN`), o que muda entre 2026 e 2027 (data da operação), e o crédito que o Tomador B2B aproveita em cada caso. Escrever `docs/pesquisa/simulador.md`.

### F6.2 API do simulador
- `POST /simulacoes`: para um Prestador, serviço e faturamento mensal, roda os cenários na calculadora oficial (Simples por dentro × IBS/CBS por fora; 2026 × 2027) e devolve, por cenário, tributo total, crédito para o Tomador e custo efetivo para o Tomador. Nenhum cálculo de tributo fora da calculadora, exceto a alíquota efetiva (F3.2).
- Aceite: testes com calculadora falsa e um teste de integração com a local.

### F6.3 Tela do simulador
- Comparação lado a lado, com a explicação de cada cenário em linguagem simples.
- Aceite: build e testes da web verdes.

## Fase 7 — Prontidão (trilha TS + Java)

### F7.1 Logs e correlação
- Logs estruturados (pino na API e worker, JSON no emissor) com redaction de senha, certificado, cookie e token; id de correlação de ponta a ponta (web → API → worker → emissor).
- Aceite: teste de redaction.

### F7.2 Revisão de segurança
- CSRF para rotas com cookie, headers de segurança, rate limit, tamanho máximo de upload, permissões do usuário do banco, revisão do fluxo do certificado (inclui apagar no emissor o certificado substituído: hoje ele fica guardado). Corrigir o que achar; registrar o resto em `PENDENCIAS.md`.

### F7.3 Roteiro de teste em produção restrita
- `scripts/e2e-producao-restrita.sh` e `docs/runbook-producao-restrita.md`: cadastra Prestador com o certificado do usuário, emite uma nota, baixa XML e DANFSe. O roteiro também reenvia uma DPS já aceita para provocar E0014 e conferir que a nota é adotada pela conferência da F1.7 (leiaute real da NFS-e devolvida), confirma URL base, formato do Id em `/dps/{id}` e algoritmo de assinatura. Execução depende do usuário (certificado real).

### F7.4 Documentação final
- README atualizado (como rodar tudo, worker, testes), GLOSSARY com termos novos.
- CI constrói as imagens de API, web e emissor e sobe cada uma (smoke test): o emissor já falhou só no jar empacotado (protocolo `nested` no carregamento do XSD), o que os testes não pegam.
