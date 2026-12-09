# Simulador: Simples "por dentro" × IBS/CBS "por fora", 2026 × 2027

Levantado em 9/12/2026 para a F6.1 (especificação da F6.2). Chamadas reais às calculadoras locais (Simples em `http://localhost:8082/api`, regime regular em `http://localhost:8081/api`; ambas com `dbAtualizada true`, banco V0074 de 26/11/2026). Onde a regra não veio de fonte primária ou da calculadora, está marcado **NÃO CONFIRMADO** e entra na seção 7.

## 0. Resumo

1. `regApIBSCBSSN` **não é** a chave "por dentro × por fora" da forma que o nome sugere. 1 = IBS e CBS pelo Simples (por dentro). 3 = optou pelo regime regular de IBS/CBS (por fora): a calculadora do Simples **não calcula nada** (devolve `NAO_CALCULADO`, só a receita). 2 = excesso de sublimite (só a CBS no Simples; IBS fora), que **não é a opção** e não entra no simulador do MVP.
2. O cálculo "por fora" é feito na **calculadora do regime regular** (`POST /calculadora/regime-geral`), que a partir de 2027 **exige as alíquotas nominais no payload**: o banco só tem alíquotas de 2026 (CBS 0,9%, IBS 0,1%). As alíquotas de 2027 em diante não estão na calculadora nem fixadas em resolução (CBS 2027: TCU calculou 11,3468%, Senado ainda não fixou). O simulador precisa de uma fonte configurável para essas alíquotas e deve rotulá-las como referência.
3. Crédito do Tomador (regime regular): por dentro, só o valor "cobrado por meio do Simples" (as parcelas de CBS e IBS do DAS, informadas no documento); por fora, o IBS/CBS destacado integral (LC 214, art. 47 e § 9º, II; LC 123, art. 23 com a redação da LC 214/227).
4. 2026: o Simples não paga IBS/CBS (LC 214, art. 348, III, "c") e a calculadora do Simples recusa NFS-e de 2026 (VSN-015: o tpDoc 91 só está habilitado a partir de 2027-01-01). A opção pelo regime regular só vale a partir de 2027. O cenário 2026 do simulador é, portanto, o DAS atual, sem chamada de calculadora.
5. Propriedade útil: no modo "por fora", o custo efetivo do Tomador (preço + tributo − crédito) é o valor da nota, **qualquer que seja a alíquota**. A alíquota só muda o caixa (o que o Tomador desembolsa e o que o Prestador repassa).

## 1. Fontes

| Sigla | Fonte | Uso |
|---|---|---|
| LC 214 | [LC 214/2025, texto compilado (Planalto)](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm) | Arts. 12, 41, 47, 343 a 349, 353, 517 (altera a LC 123). Lida em cópia local do texto do Planalto (a ferramenta de leitura trunca antes do art. 343). Valem as redações marcadas "LC 227". |
| LC 227 | [LC 227/2026 (Planalto)](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp227.htm) | `§§ 9º a 11 do art. 13` da LC 123; art. 23, § 1º-A. |
| Res. CGSN 190 | [Resolução CGSN 190/2026, cópia de terceiro](https://www.normaslegais.com.br/legislacao/Resolucao-cgsn-190-2026.htm) | Arts. 22-A, 40-C, 40-D. Cópia de terceiro, resumida por modelo de leitura: **conferir no DOU** (pendência 1). |
| Calc. Simples | [calculadora-rtc-simples-nacional, commit a926d5a](https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional/tree/a926d5a76095ac0295a6612a9a54db7ffead2396) | `CodigoRegimeApuracaoSimplesEnum`, `RegraAliquotaSimplesEnum`, `MotivoNaoCalculoSimplesEnum`, OpenAPI do `nao-assistido`. |
| Calc. regular | [calculadora-rtc-regime-regular, commit 0d4b073](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/tree/0d4b073da96db8d015e50736d1552bbc7623224e) | Flyway `V0050`, `V0071` (enquadramento do regime, whitelist de tpDoc), OpenAPI de `regime-geral` e `nfse/base-calculo`. |
| TCU/Senado | [Agência Senado, 3/11/2026](https://www12.senado.leg.br/noticias/materias/2026/11/03/senado-deve-receber-calculo-da-cbs-na-proxima-terca-para-definir-aliquota); [Migalhas, 7/12/2026](https://www.migalhas.com.br/quentes/470018/aliquota-da-cbs-para-2027-esta-na-pauta-da-cae-do-senado-nesta-terca) | CBS de referência 2027: 11,3468% (arredondado 11,3%) pelo TCU em 28/10/2026 (citado como Acórdão 2.933/2026 em reportagens, número não confirmado em fonte primária); fixação pelo Senado até 15/12/2026. Reportagens, não o ato oficial. |

## 2. O que significam `regApIBSCBSSN` e `regApTribSN` (pergunta 1)

Fonte: OpenAPI da calculadora e Flyway `V0071` (tabela `ENQUADRAMENTO_REGIME_SIMPLES_NACIONAL`, vigência 2027-01-01).

| `opSimpNac` | `regApIBSCBSSN` | Regime neutro da calculadora | Significado | O que a calculadora devolve |
|---|---|---|---|---|
| 3 (ME/EPP) | 1 | `SN_PLENO` | IBS e CBS apurados e pagos no Simples (por dentro) | `CALCULADO`: `vCBSSN` e `vIBSSN` |
| 3 | 2 | `SN_SUBLIMITE` | CBS pelo Simples, IBS pelo regime regular. Na prática é o **excesso de sublimite** (R$ 3,6 milhões), não uma opção | `CALCULADO` só CBS (sem `pIBSSN`/`vIBSSN`) |
| 3 | 3 | `SOMENTE_RECEITA` | IBS e CBS pelo regime regular (a opção da LC 214, art. 41, § 3º) | `NAO_CALCULADO`, motivo `REGIME_SOMENTE_RECEITA`, só `vRBSNitem` |
| 4 (opção pendente) | 1 | `PENDENTE` | Tudo pendente/suspenso | valores vão para `vIBSPendSusp`/`vCBSPendSusp`; `vIBSSN`/`vCBSSN` zerados |
| 4 | 2 / 3 | `PENDENTE_SUBLIMITE` / `SOMENTE_RECEITA` | idem (a calculadora marca `PENDENTE_SUBLIMITE` como hipótese) | — |

`regApTribSN` (1: federais e ISS pelo Simples; 2: federais pelo Simples e ISS fora; 3: federais e ISS fora) **não muda o regime do IBS/CBS**. Só entra na escolha do par de alíquotas: com 2 ou 3 (ISS fora do Simples) usa-se o par `semRedistribuicaoISS` (regra `ISS_FORA_DO_SIMPLES`). `regApIBSCBSSN 2` com `regApTribSN 1` é marcado como incoerente.

### Chamadas reais (payload de `exemplos/nfse-simples-dev-anexo-iii.json`, data 2027-03-15, `cAtivSN 09`, base R$ 10.000,00)

Alíquotas do exemplo oficial (III com redistribuição 2,2154 / 0,0257; sem redistribuição 1,99 / 0,0231; sintéticas, ver `aliquota-efetiva-simples.md` seção 7.3):

| `regApIBSCBSSN` / `regApTribSN` | Estado | Par escolhido | `pCBSSN` / `pIBSSN` na nota | `vCBSSN` / `vIBSSN` | Total |
|---|---|---|---|---|---|
| 1 / 1 | CALCULADO | III, `COM_REDISTRIBUICAO` | 2.22 / 0.03 | 222.00 / 3.00 | 225.00 |
| 1 / 1, `fatorR false` | CALCULADO | V, `COM_REDISTRIBUICAO` | 3.25 / 0.04 | 325.00 / 4.00 | 329.00 |
| 1 / 2 e 1 / 3 | CALCULADO | III, `SEM_REDISTRIBUICAO` | 1.99 / 0.02 | 199.00 / 2.00 | 201.00 |
| 2 / 1 e 2 / 2 | CALCULADO, só CBS | III, `SEM_REDISTRIBUICAO` | 1.99 / (ausente) | 199.00 / (ausente) | 199.00 |
| 3 / 1, 3 / 3 | NAO_CALCULADO (`REGIME_SOMENTE_RECEITA`) | — | — | — | `total` só com `vRBSNtot 10000.00` |
| `opSimpNac 4` (1 / 1) | CALCULADO, pendente | III | 2.22 / 0.03 | 0.00 / 0.00 (`vCBSPendSusp 222.00`, `vIBSPendSusp 3.00`) | 0.00 |

Datas: 2026-01-02 e 2026-12-15 devolvem **422 VSN-015** (`Tipo de documento não suportado pelo cálculo do Simples Nacional, recebido: '91'`); 2027-01-01, 2027-03-15, 2027-07-15, 2029-06-01 e 2033-01-01 calculam normalmente. Em 2029 e 2033 a calculadora do Simples usa as alíquotas que o chamador manda: **ela não sabe das tabelas de transição**; é o produto que manda o par certo do ano.

Observação sobre arredondamento (verificado): a calculadora arredonda a alíquota para 2 casas antes de aplicar à base. Com `pCBSSN 1.813305` e `pIBSSN 0.020995` a nota sai com `1.81`/`0.02` e `vCBSSN 181.00`/`vIBSSN 2.00` (soma 183,00), enquanto o cálculo exato dá 181,3305 + 2,0995 = 183,43. Ver pendência 3.

## 3. "Por dentro" × "por fora": quem paga o quê (pergunta 2)

### 3.1 Base legal

- **Por dentro (padrão)**: o optante do Simples recolhe tudo no DAS, inclusive as parcelas de CBS e IBS da faixa (LC 214, art. 41, § 2º: "ficam sujeitos às regras desses regimes").
- **Por fora (opção)**: "É facultado ao optante pelo Simples Nacional apurar e recolher o IBS e a CBS de acordo com o regime regular ..., hipótese em que as parcelas a eles relativas não serão cobradas pelo regime único" (LC 123, art. 13, § 9º, incluído pela LC 227; LC 214, art. 41, § 3º). A opção é semestral e irretratável: semestres iniciados em janeiro e julho, exercida em setembro (para janeiro) e março (para julho), na forma do CGSN (LC 123, art. 13, § 10, redação LC 227). Res. CGSN 190: art. 40-C (a faculdade), art. 40-D (de 1º a 30/9 para janeiro, com efeitos em 1º/1 do ano seguinte; de 1º a 31/3 para julho; cancelável em caráter irretratável até 30/11 e 31/5; em início de atividade, junto com a opção pelo Simples). O texto compilado do Planalto traz "setembro e março" (LC 227) e a redação original "setembro e abril": vale a da LC 227.
- **O que sai do DAS**: Res. CGSN 190, art. 22-A (via cópia de terceiro): o valor mensal é o do art. 22 "deduzidas as parcelas correspondentes à CBS e ao IBS previstas para a faixa de receita bruta", sem dispensar a apuração do IBS/CBS pelo regime regular. Como deduzir quando há redistribuição do ISS: **NÃO CONFIRMADO** (pendência 4).
- **Em relação à janela**: hoje (9/12/2026) a janela de 1º a 30/9/2026 para o semestre de janeiro/2027 já fechou (e o cancelamento terminou em 30/11). A próxima é março/2027 (efeitos em 1º/7/2027), salvo início de atividade. O simulador deve informar isso ao usuário.

### 3.2 O que o Prestador paga em cada cenário

| Item | Por dentro | Por fora |
|---|---|---|
| DAS | alíquota efetiva × receita (inclui CBS e IBS) | o mesmo DAS **menos** as parcelas de CBS e IBS da faixa (Res. 190, art. 22-A) |
| IBS e CBS | já no DAS; destacados na NFS-e pelas alíquotas do Simples | apurados no regime regular: alíquotas nominais sobre a base; destacados na NFS-e, em regra **somados ao preço** (preço por fora; quem arca é decisão comercial) |
| Crédito do IBS/CBS das compras do Prestador | **não há** (LC 214, art. 47, § 9º, I) | **há**, pelas regras do regime regular (LC 214, art. 47, caput; excluídos uso e consumo pessoal, art. 57) |
| ISS | continua no DAS (`regApTribSN 1`) | continua no DAS |

Alíquotas de IBS/CBS por fora (nominais):

| Ano | CBS | IBS | Fonte |
|---|---|---|---|
| 2026 | 0,9% | 0,1% (estadual) | LC 214, arts. 346 e 343. Banco da calculadora: 0,9 / 0,1 / 0,0 (município). **Não se aplicam ao optante do Simples** (art. 348, III, "c") |
| 2027 e 2028 | alíquota de referência (art. 14, I) **menos 0,1 ponto percentual** (art. 347) | 0,05% estadual + 0,05% municipal (art. 344) | A referência da CBS 2027 é fixada por resolução do Senado (art. 349); cálculo do TCU: 11,3468%, Senado ainda sem resolução; se não fixar até 22/12/2026, valem os cálculos do TCU (art. 349, § 2º). Com 11,3%: CBS cobrada 11,2%. **Valor definitivo NÃO CONFIRMADO** |
| 2029 a 2032 | CBS de referência (Senado) | IBS de referência estadual e municipal fixadas pelo Senado (art. 349, II) e proporção de transição | **NÃO CONFIRMADO**: nenhuma alíquota fixada; a calculadora não traz |
| 2033 em diante | idem | idem; sem ISS | **NÃO CONFIRMADO** |

O `8.8` e o `8.85` que aparecem nos exemplos do repositório da Receita são valores de exemplo, não alíquotas oficiais: não usar.

### 3.3 Como se calcula por fora (pergunta 2, segunda parte)

- **Calculadora do Simples com `regApIBSCBSSN 3`**: não serve para calcular; devolve `NAO_CALCULADO` (só receita). Serve apenas para saber o que a NFS-e levaria ao Simples e para confirmar que a receita entra no DAS.
- **Calculadora do regime regular**: `POST http://localhost:8081/api/calculadora/regime-geral`. Payload mínimo para uma NFS-e (testado):

```json
{
  "id": "6194602ea71cbf9431c236de4409d920",
  "versao": "1.0.0",
  "dhFatoGerador": "2027-03-15T10:00:00-03:00",
  "municipio": 3550308,
  "uf": "SP",
  "tpDoc": 91,
  "itens": [{
    "numero": 1, "nbs": "115022000", "cst": "000", "cClassTrib": "000001",
    "baseCalculo": 10000, "quantidade": 1, "unidade": "UN",
    "aliquotasNominais": { "cbs": 11.2, "ibsEstadual": 0.05, "ibsMunicipal": 0.05 }
  }]
}
```

Resposta (resumida): `objetos[0].tribCalc.IBSCBS.gIBSCBS` com `vBC`, `gCBS {pCBS, vCBS}`, `gIBSUF {pIBSUF, vIBSUF}`, `gIBSMun {pIBSMun, vIBSMun}`, `vIBS`; `total.tribCalc.IBSCBSTot` com `gCBS.vCBS`, `gIBS.vIBS`; `calculoSimulado true` e o header `x-warning-dados-simulados: 6` (alíquotas informadas pelo usuário, redutor de compras governamentais não definido).

Fatos verificados:
- Data de 2026: sem `aliquotasNominais`, a calculadora usa o banco (CBS 0,90 / IBS UF 0,10 / município 0,00): base 10.000 dá CBS 90,00 e IBS 10,00.
- Data a partir de 2027 sem `aliquotasNominais`: **422** `aliquotas-nominais-nao-informadas` ("os três campos cbs, ibsEstadual e ibsMunicipal devem ser informados"). Os endpoints `dados-abertos/aliquota-uniao|uf|municipio` devolvem 404 para 2027 em diante.
- `cst 000` + `cClassTrib 000001` (tributação integral) e NBS `115022000` (o do exemplo de TI) validam com `tpDoc 91`. A classificação certa de cada serviço vem do cadastro do serviço (F2.3), que já grava `cst`, `cClassTrib` e NBS.
- **Base de cálculo**: LC 214, art. 12, § 2º, V, exclui da base o ISS incidente na operação (e PIS/Cofins) de 2026 a 2032. A calculadora tem `POST /calculadora/nfse/base-calculo` (`anoFatoGerador`, `valorServico`, `iss`, `descontoIncondicional`...): `valorServico 10000, iss 300` devolve `baseCalculo 9700` em 2027; `iss` é recusado em 2033 e `pis`/`cofins` a partir de 2027 (400). Se o ISS do Simples (parcela do DAS) deve ser excluído da base quando o Prestador opta pelo regime regular de IBS/CBS é **NÃO CONFIRMADO** (pendência 5). A seção 5 mostra os dois casos.

### 3.4 Crédito de IBS/CBS sobre as aquisições do Prestador de TI

Por dentro, não há (art. 47, § 9º, I). Por fora, há, nas regras gerais (art. 47, caput e § 2º, I: valor do IBS/CBS destacado em documento fiscal eletrônico idôneo e **extinto** na forma do art. 27). Nenhuma das duas calculadoras calcula crédito de aquisição (o Simples não tem o conceito; o regime regular só trata de crédito presumido e do destaque do documento). Para um Prestador de TI (poucos insumos com IBS/CBS: software, nuvem, equipamentos, aluguel) o valor tende a ser pequeno, mas **não há número oficial**. Proposta: o simulador pede ao usuário, como campo opcional, o total mensal de IBS/CBS destacado nas compras creditáveis, e apenas soma. Sem o campo, mostra "crédito das compras: não considerado".

## 4. Crédito do Tomador B2B (pergunta 3)

Tomador: empresa no **regime regular** de IBS/CBS (a que dá direito a crédito).

| Cenário | Crédito do Tomador | Dispositivo |
|---|---|---|
| Por dentro (Prestador no Simples, IBS/CBS no DAS) | Valor **equivalente ao cobrado por meio do Simples**: as parcelas de CBS e IBS da alíquota efetiva, informadas no documento fiscal. Não é o IBS/CBS integral das alíquotas do regime regular | LC 214, art. 47, § 9º, II; LC 123, art. 23, § 1º-A e § 2º (redação LC 227; § 2º: a alíquota aplicável "deverá ser informada no documento fiscal" e corresponde aos percentuais de IBS e CBS dos Anexos para a faixa do mês); § 3º (mês de início de atividade: a menor alíquota dos Anexos) |
| Por fora (Prestador no regime regular) | **Integral**: IBS e CBS destacados na NFS-e, apropriados quando o débito é extinto (art. 27), com comprovação por documento fiscal eletrônico | LC 214, art. 47, caput, § 1º e § 2º, I |

Custo efetivo para o Tomador = valor da nota + IBS/CBS cobrado por fora (se houver) − crédito. Por dentro, o preço é o próprio valor da nota (o IBS/CBS está dentro dele) e o crédito é só a parcela do Simples; por fora, o crédito é igual ao tributo cobrado, então o custo efetivo é o valor da nota.

Pontos em aberto: o crédito por dentro é "o cobrado por meio do regime" (valor exato do DAS) ou o valor destacado na nota (com a alíquota arredondada a 2 casas)? Pendência 3. O crédito exige que o Tomador seja contribuinte do regime regular e use o bem ou serviço fora de uso e consumo pessoal (art. 47, caput; art. 57).

## 5. 2026 × 2027 (pergunta 4)

- **2026**: IBS 0,1% (art. 343) e CBS 0,9% (art. 346) em teste; o recolhimento é compensado com PIS/Cofins (art. 348, I e II) e fica **dispensado** para quem cumpre as obrigações acessórias (art. 348, § 1º). **As alíquotas de teste "não serão aplicadas em relação às operações dos contribuintes optantes pelo Simples Nacional"** (art. 348, III, "c"). A opção pelo regime regular de IBS/CBS é de 2027 em diante (Res. 190 com efeitos a partir de 1º/1/2027; enquadramento da calculadora com vigência 2027-01-01).
- **Calculadora do Simples em 2026**: 422 VSN-015 (verificado). **Calculadora regular em 2026**: devolve CBS 0,9% e IBS 0,1% (verificado), mas o resultado não se aplica a Prestador optante do Simples.
- **Como o simulador deve apresentar 2026**: coluna "2026 (hoje)": DAS pela tabela de 2026 (mesma alíquota efetiva do Anexo III com 720 mil: 11,05%), IBS/CBS = R$ 0,00 para o Prestador, crédito de IBS/CBS do Tomador = R$ 0,00, custo efetivo = valor da nota. Sem chamada à calculadora. Texto: "Em 2026 o Simples não paga IBS/CBS". Se o usuário quiser ver o teste, uma linha informativa pode chamar o regime regular com data de 2026 para um Tomador/fornecedor no regime regular, rotulada "não se aplica ao Simples".
- **2027 e 2028**: Simples por dentro (parcelas de IBS/CBS no DAS, tabelas dos Anexos XVIII a XXII) × por fora (alíquotas da seção 3.2).
- **2029 em diante**: não é pedido pelo MVP do simulador (a F6.2 pede 2026 × 2027). Se entrar, as alíquotas de transição **não estão confirmadas** (a repartição do DAS muda; as de IBS/CBS por fora dependem de resoluções do Senado).

## 6. Proposta para a F6.2 (pergunta 5)

### 6.1 Entradas

`prestadorId`, `servicoId` (NBS, cClassTrib, cst, cAtivSN, `tribISSQN`/`tpRetISSQN`), `receitaMensal` (centavos ou Decimal em texto), `rbt12`, `folha12` (ou `fatorR` booleano) e município/UF do Prestador (já cadastrados). Opcionais: `ibsCbsComprasCreditaveis` (texto, soma mensal), `aliquotasReferencia` (ver abaixo). A alíquota efetiva e as parcelas vêm de `apps/api/src/simples/` (ADR 0001, exceção explícita).

### 6.2 Alíquotas de referência (única fonte configurável fora da calculadora)

O produto não pode inventar CBS/IBS de 2027. Proposta: um arquivo de configuração `aliquotas-referencia.ts` (ou variáveis) com `{ ano, cbs, ibsEstadual, ibsMunicipal, fonte, status: 'fixada' | 'calculo-tcu' }`, iniciando com 2027: CBS = referência − 0,1 pp (referência 11,3 do TCU, status `calculo-tcu` até haver resolução), IBS 0,05 + 0,05 (art. 344, status `fixada`). A resposta carrega `fonte` e `status` e a tela os mostra ("alíquota ainda não fixada pelo Senado"). Sem configuração para o ano, o cenário "por fora" devolve "indisponível" em vez de um número.

### 6.3 Cenários e chamadas

| # | Cenário | Chamada | Campos usados |
|---|---|---|---|
| A | 2026, Simples atual | nenhuma (tabela de 2026 em `aliquota-efetiva.ts`) | alíquota efetiva |
| B | 2027, Simples por dentro | `POST :8082/api/calculadora/observabilidade/simples-nacional/nao-assistido` com `data` 2027-xx-xx, `tpDoc "91"`, `opSimpNac "3"`, `regApIBSCBSSN "1"`, `regApTribSN "1"`, `aliquotasEfetivas` da F3.2, um item (`cAtivSN`, `cClassTrib`, `nbs`, `baseCalculo`, `tribISSQN "1"`, `tpRetISSQN "1"`) | `objetos[0].estadoItem` (exigir `CALCULADO`), `tribCalc.vCBSSN`, `vIBSSN`, `totalItem`; `resolucaoAliquotas.itens[0].anexoAplicado` |
| C | 2027, IBS/CBS por fora | `POST :8081/api/calculadora/regime-geral` (payload da seção 3.3) com `aliquotasNominais` do 6.2 e `baseCalculo` (ver abaixo) | `objetos[0].tribCalc.IBSCBS.gIBSCBS.vCBS`, `vIBS`; ou `total.tribCalc.IBSCBSTot.gCBS.vCBS` e `gIBS.vIBS`; `calculoSimulado` |
| C' | (opcional) base com ISS excluído | `POST :8081/api/calculadora/nfse/base-calculo` com `anoFatoGerador 2027`, `valorServico`, `iss`; usar `baseCalculo` no item de C | `baseCalculo` |

Em C, a chamada ao Simples com `regApIBSCBSSN "3"` é opcional (confirma `REGIME_SOMENTE_RECEITA`); não há campo para usar.

Para 2028 vale o mesmo, trocando a data; as parcelas de IBS/CBS das tabelas são as mesmas de 2027 (período 2027-2028).

### 6.4 Fórmulas permitidas fora da calculadora (só agregação)

Com `R` = receita, `DAS` = `R × alíquotaEfetiva` (ADR 0001), `parcelasSN` = `R × (pCBS + pIBS exatos da alíquota efetiva)` (ADR 0001):

| Grandeza | Por dentro (B) | Por fora (C) |
|---|---|---|
| Tributo destacado | `vCBSSN + vIBSSN` (calculadora) | `vCBS + vIBS` (calculadora regular) |
| DAS | `DAS` | `DAS − parcelasSN` (Res. 190, art. 22-A; pendência 4) |
| Tributo do Prestador | `DAS` | `DAS − parcelasSN + (vCBS + vIBS) − créditoCompras` (o IBS/CBS por fora é repassado ao Tomador no preço) |
| Preço para o Tomador | `R` | `R + vCBS + vIBS` |
| Crédito do Tomador | `vCBSSN + vIBSSN` | `vCBS + vIBS` |
| Custo efetivo do Tomador | `R − crédito` | `R + vCBS + vIBS − crédito` |

Nenhuma alíquota, nenhuma base de IBS/CBS e nenhuma conversão de alíquota é feita fora das calculadoras. Valores em `Decimal`/centavos; soma e diferença apenas.

### 6.5 Exemplo numérico completo (R$ 10.000,00/mês, RBT12 R$ 720.000,00, Anexo III com Fator R)

Data 2027-03-15, `cAtivSN 09`, `fatorR true`. Alíquota efetiva do Anexo III 2027, 3ª faixa (13,5% nominal, parcela a deduzir R$ 17.640,00, CBS 16,41%, IBS 0,19% da repartição): `(720000 × 13,5% − 17640) / 720000 = 11,05%`; `pCBS = 1,813305`, `pIBS = 0,020995` (pontos percentuais; conferem com a seção 7.3 do `aliquota-efetiva-simples.md`). ISS dentro do teto de 5% (parcela de ISS 3,59125%), então os pares com e sem redistribuição coincidem. Arquivos das chamadas em `/private/tmp/claude-501/s/429126041237/scratchpad/f61/` (`ex-simples-por-dentro.req.json`/`.resp.json`, `ex-regular-por-fora.req.json`/`.resp.json`).

**B, por dentro (calculadora do Simples, resposta real)**: `CALCULADO`, Anexo III `COM_REDISTRIBUICAO`; `pCBSSN 1.81` → `vCBSSN 181.00`; `pIBSSN 0.02` → `vIBSSN 2.00`; `totalItem 183.00`; `totais.vRBSNtot 10000.00`.

**C, por fora (calculadora regular, resposta real; alíquotas ilustrativas: CBS 11,2% = referência do TCU 11,3% menos 0,1 pp, IBS 0,05% + 0,05%; header `x-warning-dados-simulados: 6`)**: `vBC 10000.00`; `vCBS 1120.00`; `vIBSUF 5.00`; `vIBSMun 5.00`; `vIBS 10.00`; total 1.130,00.
Se a base excluir o ISS do Simples (hipótese, pendência 5; ISS = 10000 × 3,59125% = R$ 359,12, base 9.640,88): `vCBS 1079.78`; `vIBS 9.64`; total 1.089,42.

| R$ | A: 2026 | B: 2027 por dentro | C: 2027 por fora (base R$ 10.000,00) | C com ISS fora da base (hipótese) |
|---|---|---|---|---|
| DAS | 1.105,00 | 1.105,00 | 1.105,00 − 183,43 = 921,57 | 921,57 |
| IBS/CBS destacado | 0,00 | 183,00 (calculadora; exato 183,43) | 1.130,00 | 1.089,42 |
| Tributo do Prestador (próprio, sem créditos de compras) | 1.105,00 | 1.105,00 | 921,57 (+ 1.130,00 repassado ao Tomador) | 921,57 (+ 1.089,42) |
| Preço para o Tomador | 10.000,00 | 10.000,00 | 11.130,00 | 11.089,42 |
| Crédito do Tomador | 0,00 | 183,00 | 1.130,00 | 1.089,42 |
| Custo efetivo do Tomador | 10.000,00 | 9.817,00 | 10.000,00 | 10.000,00 |

Leitura: por fora o Prestador deixa de pagar no DAS as parcelas de IBS/CBS (R$ 183,43 neste exemplo), mas o Tomador perde o crédito reduzido (R$ 183,00) e passa a ter custo efetivo de R$ 10.000,00 contra R$ 9.817,00 por dentro; é o ponto de decisão para um cliente B2B (o Tomador do regime regular preferiria o Prestador por fora só se o preço cair, ou se valorizar o crédito integral no fluxo). O DAS "por fora" depende da forma de dedução (pendência 4) e do arredondamento (pendência 3): com 183,00 em vez de 183,43, daria 922,00. Os valores de caixa (11.130,00 e 1.130,00) dependem da alíquota ilustrativa; o custo efetivo do Tomador (10.000,00) não.

### 6.6 Contrato da resposta

Por cenário: `id`, `ano`, `descricao`, `tributoDestacado`, `das`, `tributoDoPrestador`, `precoTomador`, `creditoTomador`, `custoEfetivoTomador` (todos como texto), `aliquotas` usadas (`origem`: `calculadora-simples` | `config-referencia` com `fonte`/`status`), `avisos` (`calculoSimulado`, `aliquotaNaoFixada`, `janelaDeOpcao`, `dadosSimuladosHeader`) e `indisponivel` com motivo quando a calculadora recusar (VSN-015, 422 de alíquotas). A versão das calculadoras (`GET /versao/status`) pode ir no meta da resposta.

Testes sugeridos: calculadora falsa devolvendo as respostas desta seção (B: 181,00/2,00; C: 1120,00/10,00) e conferindo cada linha da tabela; 2026 sem chamadas; recusa `NAO_CALCULADO` em B tratada como erro; teste de integração com as locais usando os payloads da seção 3.3 e `ex-simples-por-dentro.req.json`.

## 7. Pendências (texto pronto para `PENDENCIAS.md`)

- [ ] **1. Conferir a Res. CGSN 190/2026 (arts. 22-A, 40-C, 40-D) no DOU.** Por que: li numa cópia de terceiro, resumida por modelo de leitura; os prazos de opção (setembro/março, cancelamento até 30/11 e 31/5) e a regra de dedução do DAS vêm dela. Como: abrir o DOU de 10/8/2026 ou normas.receita.fazenda.gov.br.
- [ ] **2. Alíquotas de CBS/IBS de 2027 e anos seguintes.** Por que: a CBS de referência 2027 está em 11,3468% pelo TCU (reportagens de 3/11 e 7/12/2026), mas a resolução do Senado ainda não saiu (prazo de 15/12/2026; sem ela, valem os cálculos do TCU depois de 22/12, art. 349, § 2º); a calculadora regular exige essas alíquotas no payload e não as traz. IBS 2029 a 2033 não está fixado. Como: acompanhar a resolução do Senado no DOU; atualizar `aliquotas-referencia` da F6.2; decidir se o simulador mostra "por fora" com a alíquota do TCU enquanto isso (recomendado, com o rótulo "ainda não fixada").
- [ ] **3. Arredondamento do IBS/CBS por dentro e valor do crédito do Tomador.** Por que: a calculadora arredonda a alíquota para 2 casas antes de aplicar (nota: 181,00 + 2,00 = 183,00) enquanto o DAS usa todas as casas (183,43); não sei se o crédito do Tomador é o valor destacado na NFS-e ou o "cobrado por meio do regime" (LC 123, art. 23, § 1º-A). Como: perguntar ao contador ou ao Fale Conosco do Simples/NFS-e; conferir o primeiro DAS e a primeira NFS-e de 2027 de um Prestador real.
- [ ] **4. Como se deduz o IBS/CBS do DAS na opção pelo regime regular.** Por que: o art. 22-A diz "parcelas correspondentes à CBS e ao IBS previstas para a faixa", sem dizer se, havendo redistribuição do ISS (5ª faixa), deduz o par com ou sem redistribuição (repete a pendência 9 do `aliquota-efetiva-simples.md`). No exemplo (3ª faixa) não há diferença. Como: pedir um exemplo ao contador ou à Receita; testar no PGDAS-RTC quando sair.
- [ ] **5. Base de cálculo do IBS/CBS por fora para optante do Simples: exclui o ISS?** Por que: LC 214, art. 12, § 2º, V exclui da base o ISS "incidente na operação" de 2026 a 2032; não consegui confirmar se vale quando o ISS é pago no DAS do optante que escolheu o regime regular só para IBS/CBS. Muda a base de R$ 10.000,00 para R$ 9.640,88 no exemplo (o custo efetivo do Tomador não muda). Como: consultar o contador/Receita ou o leiaute da DPS (NT 009) para ver como `vBC` do `IBSCBS` é preenchido por optante com `regApIBSCBSSN 3`.
- [ ] **6. Crédito das compras do Prestador de TI.** Por que: nenhuma calculadora calcula; só se sabe que por fora há crédito (art. 47) e por dentro não (art. 47, § 9º, I). Como: o usuário informar o IBS/CBS destacado nas compras creditáveis do mês (campo opcional do simulador) ou o contador estimar.
- [ ] **7. Decidir quem arca com o IBS/CBS por fora.** Por que: o simulador assume que o Prestador soma o tributo ao preço (o Tomador paga `valor + tributo`). Se o Prestador mantiver o preço final e "absorver" o tributo, o cálculo muda (preço bruto passa a incluir o tributo). Como: o usuário escolher o modo de preço (recomendação: "preço + tributo" como padrão, com a alternativa "preço final fixo" numa fase seguinte).
- [ ] **8. Janela de opção pelo regime regular.** Por que: a janela para 1º/1/2027 fechou em 30/9/2026 (cancelável até 30/11); a próxima é de 1º a 31/3/2027, com efeitos em 1º/7/2027, e a opção vale por semestre e é irretratável. Como: mostrar o aviso no simulador e confirmar a data com o contador do Prestador.
