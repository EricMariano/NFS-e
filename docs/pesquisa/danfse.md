# Sidecar DANFSe da Receita: contrato

Fonte: https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse no commit fixado em `services/danfse/Dockerfile` (`8d79e6b2`), arquivos `internal/controller/danfse.go`, `router.go`, `exception_handler.go`. O Swagger do repositório é só gerado no build; a imagem local **não** expõe `/swagger/*` (404). A UI está em `/api/swagger-ui/`.

## Endpoints (porta 8080 no container, 8083 no host)

| Método e caminho | Uso |
|---|---|
| `POST /api/danfse` | Gera o DANFSe. |
| `GET /health/live`, `GET /health/ready` | Saúde (200 quando pronto). |

## `POST /api/danfse`

- Entrada: **XML bruto** da NFS-e nacional (raiz `NFSe`, `infNFSe/@Id` preenchido) no corpo, `Content-Type: application/xml`. Não é JSON nem base64.
- Query opcional: `stc` (0 válida, 1 substituída, 2 cancelada; padrão 0) e `canhoto` (`true`/`false`; padrão `true`).
- Saída 200: PDF binário, `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="danfse.pdf"` (nome fixo; a API renomeia para `<chaveAcesso>.pdf`).
- Erros: o sidecar devolve **400** com JSON `{"sucesso":false,"mensagem":"..."}` para corpo vazio ("Xml não informado."), XML malformado ("EOF"), raiz diferente de `NFSe`, `stc`/`canhoto` inválidos. Corpo acima do limite (`XML_MAX_SIZE_BYTES`, padrão 5 MiB): 413. 5xx traz mensagem genérica. Em erros 4xx a mensagem pode citar o conteúdo: a API não a repassa.
- Não valida a assinatura da NFS-e nem consulta a Sefin: só renderiza o XML recebido.

## Uso na API

`apps/api/src/danfse/danfse.client.ts` (`DANFSE_URL`, `DANFSE_TIMEOUT_MS`). O fixture `apps/api/src/danfse/__fixtures__/nfse-exemplo.xml` não existe no repositório da Receita: foi montado a partir da DPS dourada do emissor, válido no `NFSe_v1.02.xsd` (xmllint), com assinatura estrutural fictícia (o sidecar não a verifica).
