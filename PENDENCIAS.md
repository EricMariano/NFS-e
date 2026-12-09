# Pendências do usuário

Coisas que só você pode fazer: decisões, acessos, certificados e conferências com contador. O plano das tasks está em `docs/plano/fases.md`. Cada item diz por que é necessário e como fazer. Marque `[x]` quando concluir.

## Acessos e infraestrutura

- [ ] **Criar o repositório remoto no GitHub e fazer o push**
  O repositório não tem remoto, então o CI (task F0.6) não roda.
  Como: crie um repositório privado, depois `git remote add origin <url>` e `git push -u origin main`.

- [ ] **Destravar o credential helper do Docker Desktop**
  `docker-credential-desktop get` trava nos comandos disparados pelos agentes, e `docker pull`/`build` ficam parados em "load metadata". Os agentes contornam com uma config do Docker sem `credsStore` no scratchpad, mas o problema volta em qualquer terminal novo.
  Como: rode `docker pull hello-world` no seu terminal. Se travar, reinicie o Docker Desktop e libere o acesso ao Keychain quando o macOS pedir.

- [ ] **Rodar uma vez o workflow "Calculadoras da Receita" no GitHub**
  O build das imagens das calculadoras e a checagem `dbAtualizada` no runner nunca foram executados (F0.6). Depende do repositório remoto existir.
  Também vale conferir o primeiro run do CI, em especial o job `imagens` (smoke test de emissor, api e web, F7.4), que só rodou localmente.
  Como: aba Actions → "Calculadoras da Receita" → Run workflow. Se quiser, marque o job do CI como check obrigatório na proteção da branch `main`.

## Segredos de produção

- [ ] **Gerar e guardar a chave mestra do emissor (`EMISSOR_CHAVE_MESTRA`)**
  Quem tiver o banco e essa chave decifra todos os certificados A1 dos Prestadores (ADR 0009). O valor em `compose.yaml` e `.env.example` é só de desenvolvimento.
  Como: `openssl rand -base64 32`. Guarde num gerenciador de segredos, separado do backup do banco, e nunca versione.

- [ ] **Gerar o `EMISSOR_TOKEN` de produção**
  É o token que autentica a API no emissor. Use o mesmo valor nos dois serviços.
  Como: `openssl rand -hex 32`.

- [ ] **Criar o bucket de XMLs de produção com Object Lock em modo COMPLIANCE**
  O XML de cada NFS-e precisa ficar guardado por 5 anos (ADR 0006). COMPLIANCE é irreversível: ninguém apaga o objeto antes do prazo, nem você. O emissor recusa subir em COMPLIANCE fora de produção.
  Como: na hora de ir para produção, crie o bucket com versionamento e Object Lock, replique para outra região ou provedor e configure o emissor com `EMISSOR_S3_LOCK_MODO=COMPLIANCE` e `EMISSOR_S3_RETENCAO_DIAS=2192`. A credencial do emissor deve poder gravar e ler, nunca apagar.

- [ ] **Decidir se a chave mestra fica em variável de ambiente ou vai para KMS/Vault**
  A rotação de chave ainda não está implementada; a coluna `chave_versao` já existe para isso (ADR 0009).

## Emissão na produção restrita

- [ ] **Ter um certificado A1 (e-CNPJ) para testar na produção restrita**
  A emissão real (F7.3) exige um certificado ICP-Brasil do CNPJ que vai emitir. Os testes automáticos usam certificados falsos e não precisam dele.
  Como: use o A1 da sua empresa (arquivo `.pfx` + senha). Guarde fora do repositório; o `.gitignore` já bloqueia `*.pfx` e `*.p12`.

- [ ] **Confirmar que o município do seu CNPJ tem convênio ativo no Sistema Nacional NFS-e**
  ME/EPP só emite se o município tiver convênio ativo (rejeições E0037 e E0038), e o local de emissão tem de ser o município do CNPJ (E0041).
  Como: entre no Emissor Nacional (https://www.nfse.gov.br/EmissorNacional) com o certificado ou consulte o convênio do município no portal da NFS-e.

- [ ] **Confirmar a URL base da API da Sefin na produção restrita e o formato do JSON**
  O Swagger da Sefin exige certificado de cliente (mTLS), então a pesquisa (F1.1) não conseguiu lê-lo. A URL base pode ser `.../API/SefinNacional` (página oficial) ou `.../SefinNacional` (projetos de terceiros), e o corpo `{"dpsXmlGZipB64": ...}` veio de terceiros. Sem isso, a F1.5 só confirma no primeiro envio real.
  Como: com o A1 instalado no navegador, abra https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional/docs/index e salve o `swagger.json` (ou `openapi.json`) em `docs/pesquisa/` (fora de qualquer pasta com certificado).
  Também falta confirmar o formato do `{id}` em `/dps/{id}` (42 dígitos ou `DPS` + 42) e os nomes dos campos das respostas. O emissor tolera as variações e tenta os dois formatos de Id (F1.5); depois de confirmar, fixe `EMISSOR_SEFIN_URL` e `EMISSOR_SEFIN_ID_DPS_FORMATO` no emissor.

- [ ] **Escolher uma série de DPS só para este sistema**
  A Sefin identifica a DPS por CNPJ, série e número. Se você também emite pelo Emissor Nacional (site) ou por outro sistema na mesma série, os números colidem (rejeição E0014). O sistema numera a partir de 1 na série configurada no Prestador (padrão 1).
  Como: veja no Emissor Nacional quais séries você já usou e configure no Prestador uma série que nenhum outro emissor use (de 1 a 49999).

- [ ] **Confirmar o algoritmo de assinatura aceito pela Sefin (SHA-1 ou SHA-256)**
  O manual antigo pede RSA-SHA1, e a documentação 1.02 não diz nada. O emissor assina com RSA-SHA1 por padrão e aceita RSA-SHA256 por configuração (F1.4). Se a Sefin recusar, o erro esperado é E0714.
  Como: no primeiro envio real (F7.3), se vier E0714, defina `EMISSOR_ASSINATURA_ALGORITMO=rsa-sha256` no emissor e reenvie.

- [ ] **Acompanhar o XSD do Simples para IBS/CBS**
  A NT 009 descreve campos para o Simples (`regApIBSCBSSN`, `cAtvSN`, `vReceitaBrutaSN`, `gTribSN`, `opSimpNac` 4) que ainda não existem no XSD 1.02. Por enquanto o emissor não os envia; quando o XSD mudar, o emissor precisa de atualização.
  Como: confira a cada release em https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/atualizacoes-e-implantacoes e avise quando sair XSD novo.

- [ ] **Rodar o roteiro de ponta a ponta na produção restrita (F7.3)**
  Único jeito de confirmar de verdade a URL base, o formato do Id, o algoritmo de assinatura e a adoção após E0014. Depende do seu certificado A1. Passo a passo e erros comuns em `docs/runbook-producao-restrita.md`.
  Checklist:
  - [ ] Pré-requisitos dos itens acima prontos (certificado, convênio do município, série exclusiva).
  - [ ] Ambiente de pé: `docker compose --profile apps up -d`.
  - [ ] Ensaio: `E2E_EMAIL=... E2E_SENHA=... scripts/e2e-producao-restrita.sh --seco`.
  - [ ] Rodada completa (comando abaixo): nota `emitida`, XML e DANFSe em `./e2e-saida`.
  - [ ] Se E0714: `EMISSOR_ASSINATURA_ALGORITMO=rsa-sha256` e repetir; se 404 na Sefin: trocar `EMISSOR_SEFIN_URL` (sem `/API`).
  - [ ] Reenvio da DPS: `--reenviar-dps` (E0014 tratado, mesma chave de acesso).
  - [ ] Registrar em `docs/pesquisa/emissao-nfse-nacional.md` a URL, o formato do Id e o algoritmo que funcionaram, e fixar as variáveis do emissor.
  Comando:
  `E2E_EMAIL=teste@exemplo.com.br E2E_SENHA=... CERT_PFX=$HOME/certs/empresa.pfx CERT_SENHA=... E2E_CNPJ=<cnpj> E2E_MUNICIPIO=<ibge> E2E_RAZAO_SOCIAL="<razão>" E2E_SERIE_DPS=<série exclusiva> scripts/e2e-producao-restrita.sh [--reenviar-dps]`

## Tributário (conferir com contador)

- [ ] **Validar NBS, cTribNac e cClassTrib dos serviços de TI**
  O sistema exige que o usuário confirme a classificação de cada serviço; os valores do exemplo (NBS 1.1502.20.00, cClassTrib 000001, atividade 09) precisam do aval de um contador antes de uso real.
  Inclui CST e cIndOp: a amostra da DPS usa CST 000, cClassTrib 000001 e cIndOp 100301, a conferir na tabela de classificação e na calculadora.

- [ ] **Decidir com contador a classificação de exportação do serviço de TI**
  Para Tomador no exterior, `tribISSQN` 3 com `cPaisResult` (resultado no exterior) ou `tribISSQN` 1 (tributável no município) depende de onde ocorre o resultado do serviço (LC 116/2003). Os CST/cClassTrib de exportação da amostra (410 / 410004) são ilustrativos.
  Como: leve ao contador o cenário (software sob demanda para tomador no exterior, ME/EPP no Anexo III ou V) e anote `tribISSQN`, `cPaisResult`, CST e cClassTrib.
  Confirme também os valores fixos do grupo de comércio exterior que o sistema envia hoje (`COMERCIO_EXTERIOR_PADRAO` em `apps/api/src/emissor/dps.ts`): moeda 220 (dólar), prestação transfronteiriça, sem vínculo entre as partes, sem mecanismo de apoio, sem movimentação de bens e sem envio ao MDIC. Se algum mudar, o cadastro do Serviço ganha esses campos.

- [ ] **Confirmar com o contador o `pTotTribSN` da DPS**
  A DPS do Simples exige o percentual aproximado de tributos (`pTotTribSN`). O sistema usa a alíquota efetiva do anexo aplicado na competência, com 2 casas, gravada na nota na primeira tentativa. Não há fonte primária confirmando que é esse o percentual esperado.

- [ ] **Revisar com o contador as regras da alíquota efetiva de 2027 (F3.1)**
  O cálculo da alíquota efetiva (ADR 0001) segue `docs/pesquisa/aliquota-efetiva-simples.md`. As tabelas da LC 214/LC 227 foram conferidas célula a célula, mas alguns pontos não têm fonte primária lida ou dependem do PGDAS-RTC, que ainda não saiu. Leve o documento (seção 10) ao contador e confirme:
  - [ ] Res. CGSN 190 e 196/2026 no DOU (10/8/2026 e 24/11/2026), arts. 21, 22 e 26: a pesquisa leu cópias de terceiros.
  - [ ] Bordas do Fator R em 2027 (§ 7º do art. 26): folha zero, RBT12 zero, truncamento em 2 casas.
  - [ ] Quantas casas decimais o extrato do DAS de 2027 mostra. A conferência da F3.3 compara com ele; confira com o primeiro DAS real de 2027.
  - [ ] Base legal do par "sem redistribuição do ISS" (ISS retido, exportação) na 5ª faixa dos Anexos III e IV.
  - [ ] A atividade (`cAtivSN`) e o CNAE do seu Prestador: só programação e análogos entram no Fator R (09); outras atividades de TI caem direto no Anexo III (07) ou no IV. A escolha errada muda a alíquota.
  - [ ] Como a opção semestral pelo regime regular de IBS/CBS desconta as parcelas do DAS quando há redistribuição do ISS.

- [ ] **Revisar com o contador as regras do simulador Simples × IBS/CBS por fora (F6.1)**
  O simulador segue `docs/pesquisa/simulador.md` (seção 7). Valores de IBS/CBS vêm sempre das calculadoras oficiais; o que falta confirmar são regras e alíquotas de entrada:
  - [ ] Res. CGSN 190/2026 no DOU, arts. 22-A, 40-C e 40-D (prazos de opção pelo regime regular e dedução do DAS): a pesquisa leu cópia de terceiro.
  - [ ] Qual valor de IBS/CBS por dentro o Tomador pode creditar: o da NFS-e (a calculadora arredonda a alíquota a 2 casas, R$ 183,00 no exemplo) ou o do DAS (R$ 183,43). Confira no primeiro DAS e na primeira NFS-e de 2027.
  - [ ] Na 5ª faixa (redistribuição do ISS), qual par de alíquotas se deduz do DAS quando há opção pelo regime regular.
  - [ ] Se o ISS sai da base do IBS/CBS por fora para optante do Simples (LC 214, art. 12, § 2º, V). No exemplo a base cairia de R$ 10.000,00 para R$ 9.640,88.
  - [ ] Janela de opção pelo regime regular: a próxima é de 1º a 31/3/2027, com efeitos em 1º/7/2027, semestral e irretratável.

- [ ] **Atualizar as alíquotas de referência de 2027 quando o Senado publicar a resolução**
  A calculadora do regime regular exige a alíquota de referência de 2027 e ainda não a traz. Até a resolução sair (prazo 15/12/2026), o simulador usa a CBS calculada pelo TCU (11,3468%, menos 0,1 ponto em 2027) com o rótulo "ainda não fixada". O IBS de 2029 a 2033 também não está fixado.
  Como: quando sair, avise para atualizar `aliquotas-referencia` (F6.2) com a fonte oficial.

- [ ] **Decidir quem arca com o IBS/CBS por fora no simulador**
  Por padrão o simulador assume que o preço do serviço se mantém e o Tomador paga o tributo por cima (custo do Tomador igual nos dois cenários depois do crédito). A alternativa é preço final fixo, em que o Prestador absorve o tributo. Diga se quer a alternativa como opção na tela.

## Segurança em produção (F7.2)

- [ ] **Servir a web e a API por HTTPS e ligar `COOKIE_SECURE=true`**
  Sem TLS o cookie de sessão trafega em claro. Com `COOKIE_SECURE=true` o cookie vira `Secure` e a API e o nginx da web passam a enviar HSTS.
  Como: coloque um proxy com certificado (Caddy, Traefik, balanceador do provedor) na frente do nginx da web, e defina `COOKIE_SECURE=true` na API e no contêiner da web (o nginx lê a mesma variável). Só ligue HSTS quando tiver certeza do HTTPS: o navegador passa a recusar http por 180 dias.

- [ ] **Definir `ORIGENS_PERMITIDAS` e `TRUST_PROXY` na API de produção**
  `ORIGENS_PERMITIDAS` (ex.: `https://app.seudominio.com.br`, várias separadas por vírgula) é a lista usada na defesa CSRF e no CORS; sem ela vale `WEB_ORIGIN`, e o padrão é `localhost`. `TRUST_PROXY` faz o limite de login e cadastro enxergar o IP real; sem ele, todos os usuários atrás do proxy dividem um IP e se bloqueiam. Ajuste o número de saltos ao seu proxy (`1` com o nginx da web direto na frente).
  Como: variáveis de ambiente do serviço `api`. Se a API for exposta sem proxy, não defina `TRUST_PROXY` (o header `X-Forwarded-For` seria falsificável).

- [ ] **Criar os papéis de banco com privilégio mínimo**
  Hoje API e emissor usam o mesmo usuário dono do banco. Um vazamento da credencial da API alcançaria os certificados A1 cifrados.
  Como: siga `docs/seguranca-banco.md` (`scripts/db-papeis.sql`): três papéis (dono, `nfse_api`, `nfse_emissor`), `DB_MIGRAR_NO_INICIO=false` na API e `SPRING_FLYWAY_USER` no emissor. Em banco gerenciado, rode o script com o usuário administrador do provedor.

- [ ] **Restringir a rede do emissor**
  O emissor só tem o token compartilhado (`EMISSOR_TOKEN`, ver "Segredos de produção") como defesa; qualquer processo que o alcance com o token apaga ou usa certificados.
  Como: não publique a porta 8090 (nem a 9190) fora da rede interna dos serviços.

- [ ] **Rodar a API de produção com `NODE_ENV=production`**
  `/docs` (Swagger UI) só sobe com `NODE_ENV` diferente de `production`; confirme que a API de produção roda com `NODE_ENV=production`.
  Como: defina `NODE_ENV=production` no serviço `api`.

