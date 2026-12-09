# Dados abertos da calculadora do regime regular

Levantado em 9/12/2026 no sidecar local (`http://localhost:8081/api`). Fonte: OpenAPI do próprio sidecar em `/api/api-docs` (Swagger UI em `/api/swagger-ui/index.html`; `/api/v3/api-docs` dá 404). Repositório: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular

Prefixo: `/calculadora/dados-abertos/`. Todos são `GET`, sem autenticação, e quase todos exigem `data` (yyyy-MM-dd, vigência).

## Usados na F2.3

| Endpoint | Para quê | Resposta |
|---|---|---|
| `classificacoes-tributarias/cbs-ibs?data=` | cClassTrib + descrição + tratamento + % de redução (170 itens em 2026-12-09, 73 com `tpDoc` 91 = NFS-e) | lista de objetos; filtramos `tiposDfeClassificacao[].tipo == 91` |
| `nbs/lista?data=` | NBS (código + descrição), ~99 KB | `[{"codigo":"101011100","descricao":"Serviços de construção de edificações residenciais de um e dois pavimentos"}, ...]` |
| `nbs-aplicaveis?cClassTrib=&data=` | NBS em que um cClassTrib se aplica (404 se o cClassTrib não existe) | mesmo formato de `nbs/lista` |
| `classificacoes-tributarias/nbs?nbs=&data=` | cClassTrib aplicáveis a um NBS (9 dígitos) | `["000001","000002","010001", ...]` (pode repetir códigos) |

Exemplo de item de `classificacoes-tributarias/cbs-ibs` (campos usados; há ainda `creditoOperacaoAntecedente`, `indicaApropriacaoCredito*`, `tipoAliquota`, `dataAtualizacao`, `nomenclatura`):

```json
{"codigo":"200001","descricao":"Serviços de transporte de bens até as zonas de processamento de exportação ...",
 "descricaoTratamentoTributario":"Alíquota zero","exigeGrupoDesoneracao":false,
 "percentualReducaoCbs":100.0,"percentualReducaoIbsUf":100.0,"percentualReducaoIbsMun":100.0,
 "tiposDfeClassificacao":[{"sigla":"CT-e","tipo":57,"descricao":"Conhecimento de Transporte Eletrônico"},
                          {"sigla":"NFS-e","tipo":91,"descricao":"Nota Fiscal de Serviços Eletrônica"}]}
```

Os percentuais chegam como número JSON; `parseJsonDecimal` os devolve como texto (`"100.0"`).

## Correlações

- **NBS ↔ cClassTrib**: existe, nos dois sentidos (`nbs-aplicaveis` e `classificacoes-tributarias/nbs`). Para `000001` a lista de NBS é a completa. Existe também `classificacoes-tributarias/nbs-aplicavel?cClassTrib=&nbs=&dataOcorrenciaFatoGerador=` que devolve `{"valido":true}`.
- **CST**: não há campo `cst` na classificação. O agrupamento CST → cClassTrib está em `situacoes-tributarias/cbs-ibs?data=` (`[{"codigo":"000","descricao":"Tributação integral","classificacoesTributarias":[{"codigo":"000001",...}]}]`). Como a regra E0959 da DPS exige que os 3 primeiros dígitos do cClassTrib sejam o CST, a API deriva `cst = cClassTrib.slice(0,3)`.
- **cIndOp (indicador de operação)**: **não há lista** nos dados abertos. Há só consultas e validações que recebem o cIndOp (local da operação por cIndOp; validação de compatibilidade cIndOp × cClassTrib × NBS × cTribNac, nas rotas de cálculo/validação). A tabela dos códigos (Anexo VII) tem de vir da documentação oficial; por isso o campo `cIndOp` do serviço é texto livre de 6 dígitos, validado só no formato.

## Outros úteis (não usados ainda)

`situacoes-tributarias/cbs-ibs`, `classificacoes-tributarias/cbs-ibs/{cst}`, `classificacoes-tributarias/cbs-ibs/class-trib/{cClassTrib}`, `nomenclatura/{siglaDfe}/{cClassTrib}`, `fundamentacoes-legais`, `dfe/grupos` (`NFSE` = modelo 91), `aliquota-uniao|uf|municipio`, `ufs`, `ufs/municipios`, `versao`.
