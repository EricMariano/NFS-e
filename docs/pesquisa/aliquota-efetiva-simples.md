# Alíquota efetiva do Simples Nacional: tabelas, fórmulas e uso na calculadora oficial

Levantado em 9/12/2026 para a F3.1 do plano. É a especificação da F3.2 (`apps/api/src/simples/`, ADR 0001). Onde a fonte primária não confirma uma regra, ela aparece marcada **NÃO CONFIRMADO** e entra na seção 10 como pendência.

## 0. Resumo para quem vai implementar a F3.2

1. A calculadora do Simples **não calcula** a alíquota efetiva: o ROADMAP do repositório diz que isso fica no PGDAS-D. Ela só recebe `aliquotasEfetivas` (pCBSSN, pIBSSN por anexo, em pontos percentuais, texto) e as usa. Calcular essas alíquotas é a exceção da ADR 0001.
2. Em 2026 o Simples não paga CBS nem IBS (LC 214/2025, art. 348, III, "c"); a calculadora local recusa NFS-e com data de 2026 (VSN-015). As tabelas de 2026 servem só ao simulador "por dentro" de 2026. **De 1/1/2027 em diante** as tabelas são as dos Anexos XVIII a XXII da LC 214/2025 (seção 2.2).
3. Mudanças de 2027 que quebram o cálculo de 2026: o RBT12 e a folha passam a ser os **12 meses antecedentes ao mês anterior** ao período de apuração (exclui o mês imediatamente anterior); a receita é "auferida" na emissão do documento fiscal; os dois primeiros meses de atividade usam a 1ª faixa.
4. Fórmula (frações; a calculadora quer pontos percentuais): `aliqEfetiva = (RBT12 × aliqNominal − PD) / RBT12`; `pCBS = aliqEfetiva × reparticaoCBS`; `pIBS = aliqEfetiva × reparticaoIBS`. Nos Anexos III e IV, na 5ª faixa, com ISS acima do teto, vale a redistribuição (seção 5). Nenhum arredondamento intermediário: o PGDAS-D usa todas as casas e a calculadora aceita até 34 (seção 3.5).
5. Quem produz o par `semRedistribuicaoISS` é a mesma tabela sem o excedente do ISS; nas faixas em que o teto não pega, os dois pares são iguais (seção 5.3).
6. O exemplo `exemplos/nfse-simples-dev-anexo-iii.json` **não vem de uma única RBT12**: I, II, IV e V reproduzem com RBT12 = 720.000,00 (2027), o III "com redistribuição" com RBT12 = 1.425.600,00, e os pares "sem redistribuição" não saem das tabelas (seção 7.3).

## 1. Fontes

| Sigla | Fonte | Observação |
|---|---|---|
| LC 123 | [LC 123/2006, texto compilado (Planalto)](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm) | Art. 3º, 13-A, 18 (§§ 1º a 5º-M, 16, 17, 24), 19, 20; Anexos I a V (vigência 01/01/2018, LC 155/2016). Lido em 9/12/2026. |
| LC 214 | [LC 214/2025, texto compilado (Planalto)](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm) | Art. 41, 348, 517 (altera a LC 123 a partir de 1/1/2027), 518 (a partir de 1/1/2033), 519 (Anexos I a V da LC 123 passam a ser os Anexos XVIII a XXII), 544 (vigências). O compilado traz as duas redações (original e LC 227) lado a lado; valem as marcadas "Redação dada pela LC 227". |
| LC 227 | [LC 227/2026 (Planalto)](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp227.htm) | Corrige tabelas e o § 1º-B do art. 18 (teto do ISS passa a redistribuir também ao IBS); art. 169 (efeitos em 2027). |
| Res. 190 | [Resolução CGSN 190/2026 (DOU 10/8/2026), cópia](https://www.normaslegais.com.br/legislacao/Resolucao-cgsn-190-2026.htm) | Altera a Res. CGSN 140/2018 com efeitos a partir de 1/1/2027 (art. 9º): arts. 21, 22, 24, 26, 45-A. Lida numa cópia de terceiro; a cópia omitiu os Anexos e o § 7º do art. 26. |
| Res. 196 | [Resolução CGSN 196/2026 (DOU 24/11/2026), cópia](https://atlaspublico.com.br/regulacao/dou/resolucao-cgsn-n-196-de-16-de-novembro-de-2026-938589) | Reescreve o art. 21, III e traz os Anexos I a V da Res. 140 (art. 3º). Cópia de terceiro; confere com a LC 214 (seção 2.5). |
| P&R | [Perguntas e Respostas do Simples Nacional (Receita Federal), versão de 9/10/2026](https://www8.receita.fazenda.gov.br/simplesnacional/arquivos/manual/perguntaosn.pdf) | Itens 5.3, 5.4, 5.11. Diz que ainda será complementado após as alterações da Res. 140. |
| PGDAS-D | [Manual do PGDAS-D e Defis (versão de 13/11/2026), válido para 2018 a 2026](https://www8.receita.fazenda.gov.br/simplesnacional/arquivos/manual/manual_pgdas-d_2018_v4.pdf) | Itens 8.1, 8.2; exemplos. O manual de 2027 (PGDAS-RTC) ainda não foi publicado. |
| Calc. | [calculadora-rtc-simples-nacional, commit a926d5a](https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional/tree/a926d5a76095ac0295a6612a9a54db7ffead2396) | `ROADMAP.md`, `EscolhaParAliquotasService`, `SimplesNacionalNaoAssistidoControllerTest`. |

## 2. Tabelas

Percentuais em pontos percentuais (15,43% = 15,43). A faixa é a da RBT12; o limite superior pertence à faixa ("de 180.000,01 a 360.000,00" é a 2ª).

### 2.1 Vigentes em 2026 (LC 123/2006, redação da LC 155/2016)

#### Anexo I (comércio)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 4,00% | - |
| 2ª | 180.000,01 a 360.000,00 | 7,30% | 5.940,00 |
| 3ª | 360.000,01 a 720.000,00 | 9,50% | 13.860,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 10,70% | 22.500,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 14,30% | 87.300,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 19,00% | 378.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | Cofins | PIS/Pasep | CPP | ICMS |
|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 12,74% | 2,76% | 41,50% | 34,00% |
| 2ª | 5,50% | 3,50% | 12,74% | 2,76% | 41,50% | 34,00% |
| 3ª | 5,50% | 3,50% | 12,74% | 2,76% | 42,00% | 33,50% |
| 4ª | 5,50% | 3,50% | 12,74% | 2,76% | 42,00% | 33,50% |
| 5ª | 5,50% | 3,50% | 12,74% | 2,76% | 42,00% | 33,50% |
| 6ª | 13,50% | 10,00% | 28,27% | 6,13% | 42,10% | - |

#### Anexo II (indústria)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 4,50% | - |
| 2ª | 180.000,01 a 360.000,00 | 7,80% | 5.940,00 |
| 3ª | 360.000,01 a 720.000,00 | 10,00% | 13.860,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 11,20% | 22.500,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 14,70% | 85.500,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 30,00% | 720.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | Cofins | PIS/Pasep | CPP | IPI | ICMS |
|---|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 11,51% | 2,49% | 37,50% | 7,50% | 32,00% |
| 2ª | 5,50% | 3,50% | 11,51% | 2,49% | 37,50% | 7,50% | 32,00% |
| 3ª | 5,50% | 3,50% | 11,51% | 2,49% | 37,50% | 7,50% | 32,00% |
| 4ª | 5,50% | 3,50% | 11,51% | 2,49% | 37,50% | 7,50% | 32,00% |
| 5ª | 5,50% | 3,50% | 11,51% | 2,49% | 37,50% | 7,50% | 32,00% |
| 6ª | 8,50% | 7,50% | 20,96% | 4,54% | 23,50% | 35,00% | - |

#### Anexo III (serviços; inclui os do Anexo V quando o Fator R for igual ou superior a 28%)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 6,00% | - |
| 2ª | 180.000,01 a 360.000,00 | 11,20% | 9.360,00 |
| 3ª | 360.000,01 a 720.000,00 | 13,50% | 17.640,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 16,00% | 35.640,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 21,00% | 125.640,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 33,00% | 648.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | Cofins | PIS/Pasep | CPP | ISS |
|---|---|---|---|---|---|---|
| 1ª | 4,00% | 3,50% | 12,82% | 2,78% | 43,40% | 33,50% |
| 2ª | 4,00% | 3,50% | 14,05% | 3,05% | 43,40% | 32,00% |
| 3ª | 4,00% | 3,50% | 13,64% | 2,96% | 43,40% | 32,50% |
| 4ª | 4,00% | 3,50% | 13,64% | 2,96% | 43,40% | 32,50% |
| 5ª | 4,00% | 3,50% | 12,82% | 2,78% | 43,40% | 33,50% |
| 6ª | 35,00% | 15,00% | 16,03% | 3,47% | 30,50% | - |

Teto do ISS: 5,00%. Na 5ª faixa, com alíquota efetiva acima de 14,92537%, o ISS fica fixo em 5,00% e cada outro tributo vale (alíquota efetiva - 5,00%) x peso: IRPJ 6,02%, CSLL 5,26%, Cofins 19,28%, PIS/Pasep 4,18%, CPP 65,26%.

#### Anexo IV (serviços do § 5º-C do art. 18, CPP fora do DAS)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 4,50% | - |
| 2ª | 180.000,01 a 360.000,00 | 9,00% | 8.100,00 |
| 3ª | 360.000,01 a 720.000,00 | 10,20% | 12.420,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 14,00% | 39.780,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 22,00% | 183.780,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 33,00% | 828.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | Cofins | PIS/Pasep | ISS |
|---|---|---|---|---|---|
| 1ª | 18,80% | 15,20% | 17,67% | 3,83% | 44,50% |
| 2ª | 19,80% | 15,20% | 20,55% | 4,45% | 40,00% |
| 3ª | 20,80% | 15,20% | 19,73% | 4,27% | 40,00% |
| 4ª | 17,80% | 19,20% | 18,90% | 4,10% | 40,00% |
| 5ª | 18,80% | 19,20% | 18,08% | 3,92% | 40,00% |
| 6ª | 53,50% | 21,50% | 20,55% | 4,45% | - |

Teto do ISS: 5,00%. Na 5ª faixa, com alíquota efetiva acima de 12,5%, o ISS fica fixo em 5,00% e cada outro tributo vale (alíquota efetiva - 5,00%) x peso: IRPJ 31,33%, CSLL 32,00%, Cofins 30,13%, PIS/Pasep 6,54%.

#### Anexo V (serviços intelectuais quando o Fator R for inferior a 28%)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 15,50% | - |
| 2ª | 180.000,01 a 360.000,00 | 18,00% | 4.500,00 |
| 3ª | 360.000,01 a 720.000,00 | 19,50% | 9.900,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 20,50% | 17.100,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 23,00% | 62.100,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 30,50% | 540.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | Cofins | PIS/Pasep | CPP | ISS |
|---|---|---|---|---|---|---|
| 1ª | 25,00% | 15,00% | 14,10% | 3,05% | 28,85% | 14,00% |
| 2ª | 23,00% | 15,00% | 14,10% | 3,05% | 27,85% | 17,00% |
| 3ª | 24,00% | 15,00% | 14,92% | 3,23% | 23,85% | 19,00% |
| 4ª | 21,00% | 15,00% | 15,74% | 3,41% | 23,85% | 21,00% |
| 5ª | 23,00% | 12,50% | 14,10% | 3,05% | 23,85% | 23,50% |
| 6ª | 35,00% | 15,50% | 16,44% | 3,56% | 29,50% | - |

### 2.2 A partir de 2027: anos-calendário 2027 e 2028 (LC 214/2025, Anexos XVIII a XXII, com a redação da LC 227/2026)

#### Anexo I (comércio)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 4,00% | - |
| 2ª | 180.000,01 a 360.000,00 | 7,30% | 5.940,00 |
| 3ª | 360.000,01 a 720.000,00 | 9,50% | 13.860,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 10,70% | 22.500,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 14,30% | 87.300,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 18,90% | 378.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | CBS | CPP | ICMS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 15,33% | 41,50% | 34,00% | 0,17% |
| 2ª | 5,50% | 3,50% | 15,33% | 41,50% | 34,00% | 0,17% |
| 3ª | 5,50% | 3,50% | 15,33% | 42,00% | 33,50% | 0,17% |
| 4ª | 5,50% | 3,50% | 15,33% | 42,00% | 33,50% | 0,17% |
| 5ª | 5,50% | 3,50% | 15,33% | 42,00% | 33,50% | 0,17% |
| 6ª | 13,58% | 10,06% | 34,02% | 42,34% | - | - |

#### Anexo II (indústria)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 4,50% | - |
| 2ª | 180.000,01 a 360.000,00 | 7,80% | 5.940,00 |
| 3ª | 360.000,01 a 720.000,00 | 10,00% | 13.860,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 11,20% | 22.500,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 14,70% | 85.500,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 29,90% | 720.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | CBS | CPP | IPI | ICMS | IBS |
|---|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 13,85% | 37,50% | 7,50% | 32,00% | 0,15% |
| 2ª | 5,50% | 3,50% | 13,85% | 37,50% | 7,50% | 32,00% | 0,15% |
| 3ª | 5,50% | 3,50% | 13,85% | 37,50% | 7,50% | 32,00% | 0,15% |
| 4ª | 5,50% | 3,50% | 13,85% | 37,50% | 7,50% | 32,00% | 0,15% |
| 5ª | 5,50% | 3,50% | 13,85% | 37,50% | 7,50% | 32,00% | 0,15% |
| 6ª | 8,53% | 7,53% | 25,22% | 23,59% | 35,13% | - | - |

#### Anexo III (serviços; inclui os do Anexo V quando o Fator R for igual ou superior a 28%)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 6,00% | - |
| 2ª | 180.000,01 a 360.000,00 | 11,20% | 9.360,00 |
| 3ª | 360.000,01 a 720.000,00 | 13,50% | 17.640,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 16,00% | 35.640,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 21,00% | 125.640,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 32,90% | 648.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 4,00% | 3,50% | 15,43% | 43,40% | 33,50% | 0,17% |
| 2ª | 4,00% | 3,50% | 16,91% | 43,40% | 32,00% | 0,19% |
| 3ª | 4,00% | 3,50% | 16,41% | 43,40% | 32,50% | 0,19% |
| 4ª | 4,00% | 3,50% | 16,41% | 43,40% | 32,50% | 0,19% |
| 5ª | 4,00% | 3,50% | 15,43% | 43,40% | 33,50% | 0,17% |
| 6ª | 35,09% | 15,04% | 19,29% | 30,58% | - | - |

Teto do ISS: 5,00%. Na 5ª faixa, com alíquota efetiva acima de 14,92537%, o ISS fica fixo em 5,00% e cada outro tributo vale (alíquota efetiva - 5,00%) x peso: IRPJ 6,02%, CSLL 5,26%, CBS 23,20%, CPP 65,26%, IBS 0,26%.

#### Anexo IV (serviços do § 5º-C do art. 18, CPP fora do DAS)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 4,50% | - |
| 2ª | 180.000,01 a 360.000,00 | 9,00% | 8.100,00 |
| 3ª | 360.000,01 a 720.000,00 | 10,20% | 12.420,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 14,00% | 39.780,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 22,00% | 183.780,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 32,90% | 828.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | CBS | ISS | IBS |
|---|---|---|---|---|---|
| 1ª | 18,80% | 15,20% | 21,26% | 44,50% | 0,24% |
| 2ª | 19,80% | 15,20% | 24,73% | 40,00% | 0,27% |
| 3ª | 20,80% | 15,20% | 23,74% | 40,00% | 0,26% |
| 4ª | 17,80% | 19,20% | 22,75% | 40,00% | 0,25% |
| 5ª | 18,80% | 19,20% | 21,76% | 40,00% | 0,24% |
| 6ª | 53,71% | 21,59% | 24,70% | - | - |

Teto do ISS: 5,00%. Na 5ª faixa, com alíquota efetiva acima de 12,5%, o ISS fica fixo em 5,00% e cada outro tributo vale (alíquota efetiva - 5,00%) x peso: IRPJ 31,33%, CSLL 32,00%, CBS 36,27%, IBS 0,40%.

#### Anexo V (serviços intelectuais quando o Fator R for inferior a 28%)

| Faixa | RBT12 (R$) | Alíquota nominal | Parcela a deduzir (R$) |
|---|---|---|---|
| 1ª | Até 180.000,00 | 15,50% | - |
| 2ª | 180.000,01 a 360.000,00 | 18,00% | 4.500,00 |
| 3ª | 360.000,01 a 720.000,00 | 19,50% | 9.900,00 |
| 4ª | 720.000,01 a 1.800.000,00 | 20,50% | 17.100,00 |
| 5ª | 1.800.000,01 a 3.600.000,00 | 23,00% | 62.100,00 |
| 6ª | 3.600.000,01 a 4.800.000,00 | 30,40% | 540.000,00 |

Repartição:

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 25,00% | 15,00% | 16,96% | 28,85% | 14,00% | 0,19% |
| 2ª | 23,00% | 15,00% | 16,96% | 27,85% | 17,00% | 0,19% |
| 3ª | 24,00% | 15,00% | 17,95% | 23,85% | 19,00% | 0,20% |
| 4ª | 21,00% | 15,00% | 18,94% | 23,85% | 21,00% | 0,21% |
| 5ª | 23,00% | 12,50% | 16,96% | 23,85% | 23,50% | 0,19% |
| 6ª | 35,10% | 15,54% | 19,78% | 29,58% | - | - |

### 2.3 Transição 2029 a 2032 e regime final de 2033 em diante

A alíquota nominal e a parcela a deduzir de 2029 em diante são as de 2.2, exceto a 6ª faixa (ver 2.4). Só muda a repartição.

<details><summary>Repartição 2029, 2030, 2031, 2032 e 2033+ (clique para abrir)</summary>

**Anexo I (comércio), ano-calendário 2029**

| Faixa | IRPJ | CSLL | CBS | CPP | ICMS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 15,50% | 41,50% | 30,60% | 3,40% |
| 2ª | 5,50% | 3,50% | 15,50% | 41,50% | 30,60% | 3,40% |
| 3ª | 5,50% | 3,50% | 15,50% | 42,00% | 30,15% | 3,35% |
| 4ª | 5,50% | 3,50% | 15,50% | 42,00% | 30,15% | 3,35% |
| 5ª | 5,50% | 3,50% | 15,50% | 42,00% | 30,15% | 3,35% |
| 6ª | 13,50% | 10,00% | 34,40% | 42,10% | - | - |

**Anexo I (comércio), ano-calendário 2030**

| Faixa | IRPJ | CSLL | CBS | CPP | ICMS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 15,50% | 41,50% | 27,20% | 6,80% |
| 2ª | 5,50% | 3,50% | 15,50% | 41,50% | 27,20% | 6,80% |
| 3ª | 5,50% | 3,50% | 15,50% | 42,00% | 26,80% | 6,70% |
| 4ª | 5,50% | 3,50% | 15,50% | 42,00% | 26,80% | 6,70% |
| 5ª | 5,50% | 3,50% | 15,50% | 42,00% | 26,80% | 6,70% |
| 6ª | 13,50% | 10,00% | 34,40% | 42,10% | - | - |

**Anexo I (comércio), ano-calendário 2031**

| Faixa | IRPJ | CSLL | CBS | CPP | ICMS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 15,50% | 41,50% | 23,80% | 10,20% |
| 2ª | 5,50% | 3,50% | 15,50% | 41,50% | 23,80% | 10,20% |
| 3ª | 5,50% | 3,50% | 15,50% | 42,00% | 23,45% | 10,05% |
| 4ª | 5,50% | 3,50% | 15,50% | 42,00% | 23,45% | 10,05% |
| 5ª | 5,50% | 3,50% | 15,50% | 42,00% | 23,45% | 10,05% |
| 6ª | 13,50% | 10,00% | 34,40% | 42,10% | - | - |

**Anexo I (comércio), ano-calendário 2032**

| Faixa | IRPJ | CSLL | CBS | CPP | ICMS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 15,50% | 41,50% | 20,40% | 13,60% |
| 2ª | 5,50% | 3,50% | 15,50% | 41,50% | 20,40% | 13,60% |
| 3ª | 5,50% | 3,50% | 15,50% | 42,00% | 20,10% | 13,40% |
| 4ª | 5,50% | 3,50% | 15,50% | 42,00% | 20,10% | 13,40% |
| 5ª | 5,50% | 3,50% | 15,50% | 42,00% | 20,10% | 13,40% |
| 6ª | 13,50% | 10,00% | 34,40% | 42,10% | - | - |

**Anexo I (comércio), a partir de 2033**

| Faixa | IRPJ | CSLL | CBS | CPP | IBS |
|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 15,50% | 41,50% | 34,00% |
| 2ª | 5,50% | 3,50% | 15,50% | 41,50% | 34,00% |
| 3ª | 5,50% | 3,50% | 15,50% | 42,00% | 33,50% |
| 4ª | 5,50% | 3,50% | 15,50% | 42,00% | 33,50% |
| 5ª | 5,50% | 3,50% | 15,50% | 42,00% | 33,50% |
| 6ª | 13,50% | 10,00% | 34,40% | 42,10% | - |

**Anexo II (indústria), ano-calendário 2029**

| Faixa | IRPJ | CSLL | CBS | CPP | IPI | ICMS | IBS |
|---|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 28,80% | 3,20% |
| 2ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 28,80% | 3,20% |
| 3ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 28,80% | 3,20% |
| 4ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 28,80% | 3,20% |
| 5ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 28,80% | 3,20% |
| 6ª | 8,50% | 7,50% | 25,50% | 23,50% | 35,00% | - | - |

**Anexo II (indústria), ano-calendário 2030**

| Faixa | IRPJ | CSLL | CBS | CPP | IPI | ICMS | IBS |
|---|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 25,60% | 6,40% |
| 2ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 25,60% | 6,40% |
| 3ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 25,60% | 6,40% |
| 4ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 25,60% | 6,40% |
| 5ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 25,60% | 6,40% |
| 6ª | 8,50% | 7,50% | 25,50% | 23,50% | 35,00% | - | - |

**Anexo II (indústria), ano-calendário 2031**

| Faixa | IRPJ | CSLL | CBS | CPP | IPI | ICMS | IBS |
|---|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 22,40% | 9,60% |
| 2ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 22,40% | 9,60% |
| 3ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 22,40% | 9,60% |
| 4ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 22,40% | 9,60% |
| 5ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 22,40% | 9,60% |
| 6ª | 8,50% | 7,50% | 25,50% | 23,50% | 35,00% | - | - |

**Anexo II (indústria), ano-calendário 2032**

| Faixa | IRPJ | CSLL | CBS | CPP | IPI | ICMS | IBS |
|---|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 19,20% | 12,80% |
| 2ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 19,20% | 12,80% |
| 3ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 19,20% | 12,80% |
| 4ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 19,20% | 12,80% |
| 5ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 19,20% | 12,80% |
| 6ª | 8,50% | 7,50% | 25,50% | 23,50% | 35,00% | - | - |

**Anexo II (indústria), a partir de 2033**

| Faixa | IRPJ | CSLL | CBS | CPP | IPI | IBS |
|---|---|---|---|---|---|---|
| 1ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 32,00% |
| 2ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 32,00% |
| 3ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 32,00% |
| 4ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 32,00% |
| 5ª | 5,50% | 3,50% | 14,00% | 37,50% | 7,50% | 32,00% |
| 6ª | 8,50% | 7,50% | 25,50% | 23,50% | 35,00% | - |

**Anexo III (serviços; inclui os do Anexo V quando o Fator R for igual ou superior a 28%), ano-calendário 2029**

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 4,00% | 3,50% | 15,60% | 43,40% | 30,15% | 3,35% |
| 2ª | 4,00% | 3,50% | 17,10% | 43,40% | 28,80% | 3,20% |
| 3ª | 4,00% | 3,50% | 16,60% | 43,40% | 29,25% | 3,25% |
| 4ª | 4,00% | 3,50% | 16,60% | 43,40% | 29,25% | 3,25% |
| 5ª | 4,00% | 3,50% | 15,60% | 43,40% | 30,15% | 3,35% |
| 6ª | 35,00% | 15,00% | 19,50% | 30,50% | - | - |

Teto do ISS: 4,50%. Na 5ª faixa, com alíquota efetiva acima de 14,92537%, o ISS fica fixo em 4,50% e cada outro tributo vale (alíquota efetiva - 4,50%) x peso: IRPJ 5,73%, CSLL 5,01%, CBS 22,33%, CPP 62,13%, IBS 4,80%.

**Anexo III (serviços; inclui os do Anexo V quando o Fator R for igual ou superior a 28%), ano-calendário 2030**

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 4,00% | 3,50% | 15,60% | 43,40% | 26,80% | 6,70% |
| 2ª | 4,00% | 3,50% | 17,10% | 43,40% | 25,60% | 6,40% |
| 3ª | 4,00% | 3,50% | 16,60% | 43,40% | 26,00% | 6,50% |
| 4ª | 4,00% | 3,50% | 16,60% | 43,40% | 26,00% | 6,50% |
| 5ª | 4,00% | 3,50% | 15,60% | 43,40% | 26,80% | 6,70% |
| 6ª | 35,00% | 15,00% | 19,50% | 30,50% | - | - |

Teto do ISS: 4,00%. Na 5ª faixa, com alíquota efetiva acima de 14,92537%, o ISS fica fixo em 4,00% e cada outro tributo vale (alíquota efetiva - 4,00%) x peso: IRPJ 5,46%, CSLL 4,78%, CBS 21,31%, CPP 59,29%, IBS 9,15%.

**Anexo III (serviços; inclui os do Anexo V quando o Fator R for igual ou superior a 28%), ano-calendário 2031**

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 4,00% | 3,50% | 15,60% | 43,40% | 23,45% | 10,05% |
| 2ª | 4,00% | 3,50% | 17,10% | 43,40% | 22,40% | 9,60% |
| 3ª | 4,00% | 3,50% | 16,60% | 43,40% | 22,75% | 9,75% |
| 4ª | 4,00% | 3,50% | 16,60% | 43,40% | 22,75% | 9,75% |
| 5ª | 4,00% | 3,50% | 15,60% | 43,40% | 23,45% | 10,05% |
| 6ª | 35,00% | 15,00% | 19,50% | 30,50% | - | - |

Teto do ISS: 3,50%. Na 5ª faixa, com alíquota efetiva acima de 14,92537%, o ISS fica fixo em 3,50% e cada outro tributo vale (alíquota efetiva - 3,50%) x peso: IRPJ 5,23%, CSLL 4,57%, CBS 20,38%, CPP 56,69%, IBS 13,13%.

**Anexo III (serviços; inclui os do Anexo V quando o Fator R for igual ou superior a 28%), ano-calendário 2032**

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 4,00% | 3,50% | 15,60% | 43,40% | 20,10% | 13,40% |
| 2ª | 4,00% | 3,50% | 17,10% | 43,40% | 19,20% | 12,80% |
| 3ª | 4,00% | 3,50% | 16,60% | 43,40% | 19,50% | 13,00% |
| 4ª | 4,00% | 3,50% | 16,60% | 43,40% | 19,50% | 13,00% |
| 5ª | 4,00% | 3,50% | 15,60% | 43,40% | 20,10% | 13,40% |
| 6ª | 35,00% | 15,00% | 19,50% | 30,50% | - | - |

Teto do ISS: 3,00%. Na 5ª faixa, com alíquota efetiva acima de 14,92537%, o ISS fica fixo em 3,00% e cada outro tributo vale (alíquota efetiva - 3,00%) x peso: IRPJ 5,01%, CSLL 4,38%, CBS 19,52%, CPP 54,32%, IBS 16,77%.

**Anexo III (serviços; inclui os do Anexo V quando o Fator R for igual ou superior a 28%), a partir de 2033**

| Faixa | IRPJ | CSLL | CBS | CPP | IBS |
|---|---|---|---|---|---|
| 1ª | 4,00% | 3,50% | 15,60% | 43,40% | 33,50% |
| 2ª | 4,00% | 3,50% | 17,10% | 43,40% | 32,00% |
| 3ª | 4,00% | 3,50% | 16,60% | 43,40% | 32,50% |
| 4ª | 4,00% | 3,50% | 16,60% | 43,40% | 32,50% |
| 5ª | 4,00% | 3,50% | 15,60% | 43,40% | 33,50% |
| 6ª | 35,00% | 15,00% | 19,50% | 30,50% | - |

**Anexo IV (serviços do § 5º-C do art. 18, CPP fora do DAS), ano-calendário 2029**

| Faixa | IRPJ | CSLL | CBS | ISS | IBS |
|---|---|---|---|---|---|
| 1ª | 18,80% | 15,20% | 21,50% | 40,05% | 4,45% |
| 2ª | 19,80% | 15,20% | 25,00% | 36,00% | 4,00% |
| 3ª | 20,80% | 15,20% | 24,00% | 36,00% | 4,00% |
| 4ª | 17,80% | 19,20% | 23,00% | 36,00% | 4,00% |
| 5ª | 18,80% | 19,20% | 22,00% | 36,00% | 4,00% |
| 6ª | 53,50% | 21,50% | 25,00% | - | - |

Teto do ISS: 4,50%. Na 5ª faixa, com alíquota efetiva acima de 12,5%, o ISS fica fixo em 4,50% e cada outro tributo vale (alíquota efetiva - 4,50%) x peso: IRPJ 29,38%, CSLL 30,00%, CBS 34,38%, IBS 6,25%.

**Anexo IV (serviços do § 5º-C do art. 18, CPP fora do DAS), ano-calendário 2030**

| Faixa | IRPJ | CSLL | CBS | ISS | IBS |
|---|---|---|---|---|---|
| 1ª | 18,80% | 15,20% | 21,50% | 35,60% | 8,90% |
| 2ª | 19,80% | 15,20% | 25,00% | 32,00% | 8,00% |
| 3ª | 20,80% | 15,20% | 24,00% | 32,00% | 8,00% |
| 4ª | 17,80% | 19,20% | 23,00% | 32,00% | 8,00% |
| 5ª | 18,80% | 19,20% | 22,00% | 32,00% | 8,00% |
| 6ª | 53,50% | 21,50% | 25,00% | - | - |

Teto do ISS: 4,00%. Na 5ª faixa, com alíquota efetiva acima de 12,5%, o ISS fica fixo em 4,00% e cada outro tributo vale (alíquota efetiva - 4,00%) x peso: IRPJ 27,65%, CSLL 28,24%, CBS 32,35%, IBS 11,76%.

**Anexo IV (serviços do § 5º-C do art. 18, CPP fora do DAS), ano-calendário 2031**

| Faixa | IRPJ | CSLL | CBS | ISS | IBS |
|---|---|---|---|---|---|
| 1ª | 18,80% | 15,20% | 21,50% | 31,15% | 13,35% |
| 2ª | 19,80% | 15,20% | 25,00% | 28,00% | 12,00% |
| 3ª | 20,80% | 15,20% | 24,00% | 28,00% | 12,00% |
| 4ª | 17,80% | 19,20% | 23,00% | 28,00% | 12,00% |
| 5ª | 18,80% | 19,20% | 22,00% | 28,00% | 12,00% |
| 6ª | 53,50% | 21,50% | 25,00% | - | - |

Teto do ISS: 3,50%. Na 5ª faixa, com alíquota efetiva acima de 12,5%, o ISS fica fixo em 3,50% e cada outro tributo vale (alíquota efetiva - 3,50%) x peso: IRPJ 26,11%, CSLL 26,67%, CBS 30,56%, IBS 16,67%.

**Anexo IV (serviços do § 5º-C do art. 18, CPP fora do DAS), ano-calendário 2032**

| Faixa | IRPJ | CSLL | CBS | ISS | IBS |
|---|---|---|---|---|---|
| 1ª | 18,80% | 15,20% | 21,50% | 26,70% | 17,80% |
| 2ª | 19,80% | 15,20% | 25,00% | 24,00% | 16,00% |
| 3ª | 20,80% | 15,20% | 24,00% | 24,00% | 16,00% |
| 4ª | 17,80% | 19,20% | 23,00% | 24,00% | 16,00% |
| 5ª | 18,80% | 19,20% | 22,00% | 24,00% | 16,00% |
| 6ª | 53,50% | 21,50% | 25,00% | - | - |

Teto do ISS: 3,00%. Na 5ª faixa, com alíquota efetiva acima de 12,5%, o ISS fica fixo em 3,00% e cada outro tributo vale (alíquota efetiva - 3,00%) x peso: IRPJ 24,74%, CSLL 25,26%, CBS 28,95%, IBS 21,05%.

**Anexo IV (serviços do § 5º-C do art. 18, CPP fora do DAS), a partir de 2033**

| Faixa | IRPJ | CSLL | CBS | IBS |
|---|---|---|---|---|
| 1ª | 18,80% | 15,20% | 21,50% | 44,50% |
| 2ª | 19,80% | 15,20% | 25,00% | 40,00% |
| 3ª | 20,80% | 15,20% | 24,00% | 40,00% |
| 4ª | 17,80% | 19,20% | 23,00% | 40,00% |
| 5ª | 18,80% | 19,20% | 22,00% | 40,00% |
| 6ª | 53,50% | 21,50% | 25,00% | - |

**Anexo V (serviços intelectuais quando o Fator R for inferior a 28%), ano-calendário 2029**

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 25,00% | 15,00% | 17,15% | 28,85% | 12,60% | 1,40% |
| 2ª | 23,00% | 15,00% | 17,15% | 27,85% | 15,30% | 1,70% |
| 3ª | 24,00% | 15,00% | 18,15% | 23,85% | 17,10% | 1,90% |
| 4ª | 21,00% | 15,00% | 19,15% | 23,85% | 18,90% | 2,10% |
| 5ª | 23,00% | 12,50% | 17,15% | 23,85% | 21,15% | 2,35% |
| 6ª | 35,00% | 15,50% | 20,00% | 29,50% | - | - |

**Anexo V (serviços intelectuais quando o Fator R for inferior a 28%), ano-calendário 2030**

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 25,00% | 15,00% | 17,15% | 28,85% | 11,20% | 2,80% |
| 2ª | 23,00% | 15,00% | 17,15% | 27,85% | 13,60% | 3,40% |
| 3ª | 24,00% | 15,00% | 18,15% | 23,85% | 15,20% | 3,80% |
| 4ª | 21,00% | 15,00% | 19,15% | 23,85% | 16,80% | 4,20% |
| 5ª | 23,00% | 12,50% | 17,15% | 23,85% | 18,80% | 4,70% |
| 6ª | 35,00% | 15,50% | 20,00% | 29,50% | - | - |

**Anexo V (serviços intelectuais quando o Fator R for inferior a 28%), ano-calendário 2031**

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 25,00% | 15,00% | 17,15% | 28,85% | 9,80% | 4,20% |
| 2ª | 23,00% | 15,00% | 17,15% | 27,85% | 11,90% | 5,10% |
| 3ª | 24,00% | 15,00% | 18,15% | 23,85% | 13,30% | 5,70% |
| 4ª | 21,00% | 15,00% | 19,15% | 23,85% | 14,70% | 6,30% |
| 5ª | 23,00% | 12,50% | 17,15% | 23,85% | 16,45% | 7,05% |
| 6ª | 35,00% | 15,50% | 20,00% | 29,50% | - | - |

**Anexo V (serviços intelectuais quando o Fator R for inferior a 28%), ano-calendário 2032**

| Faixa | IRPJ | CSLL | CBS | CPP | ISS | IBS |
|---|---|---|---|---|---|---|
| 1ª | 25,00% | 15,00% | 17,15% | 28,85% | 8,40% | 5,60% |
| 2ª | 23,00% | 15,00% | 17,15% | 27,85% | 10,20% | 6,80% |
| 3ª | 24,00% | 15,00% | 18,15% | 23,85% | 11,40% | 7,60% |
| 4ª | 21,00% | 15,00% | 19,15% | 23,85% | 12,60% | 8,40% |
| 5ª | 23,00% | 12,50% | 17,15% | 23,85% | 14,10% | 9,40% |
| 6ª | 35,00% | 15,50% | 20,00% | 29,50% | - | - |

**Anexo V (serviços intelectuais quando o Fator R for inferior a 28%), a partir de 2033**

| Faixa | IRPJ | CSLL | CBS | CPP | IBS |
|---|---|---|---|---|---|
| 1ª | 25,00% | 15,00% | 17,15% | 28,85% | 14,00% |
| 2ª | 23,00% | 15,00% | 17,15% | 27,85% | 17,00% |
| 3ª | 24,00% | 15,00% | 18,15% | 23,85% | 19,00% |
| 4ª | 21,00% | 15,00% | 19,15% | 23,85% | 21,00% |
| 5ª | 23,00% | 12,50% | 17,15% | 23,85% | 23,50% |
| 6ª | 35,00% | 15,50% | 20,00% | 29,50% | - |

</details>

### 2.4 Regra da 6ª faixa (RBT12 de R$ 3.600.000,01 a R$ 4.800.000,00)

- Os tributos federais (e a CBS) usam a alíquota efetiva da própria 6ª faixa e a repartição da 6ª faixa (que não tem ICMS, ISS nem IBS). Fonte: tabelas acima, LC 123 art. 18, § 1º-A e § 1º-B.
- O ICMS, o ISS e o IBS, quando a RBT12 passa da 5ª faixa, têm percentual efetivo = `[(RBT12 × nominal da 5ª − PD da 5ª) / RBT12] × repartição do tributo na 5ª faixa`. Fonte: Res. CGSN 190/2026, nova redação do art. 21, IV, e os textos de cada Anexo na Res. CGSN 196/2026 ("quando o valor do RBT12 for superior ao limite da 5ª faixa..."). Exemplo numérico de 2026 no [Manual do PGDAS-D](https://www8.receita.fazenda.gov.br/simplesnacional/arquivos/manual/manual_pgdas-d_2018_v4.pdf), item 12 (Anexo III, RBT12 4.500.000: ISS bruto 6,09968%, teto 5%).
- O teto de ISS e a redistribuição do excedente continuam valendo nessa faixa. **NÃO CONFIRMADO** (pendência 6): que os pesos do excedente na 6ª faixa sejam os da 5ª faixa em 2027. É o que o exemplo de 2026 do manual faz (pesos da 5ª faixa), mas não há exemplo de 2027.
- Nominal da 6ª faixa muda em 2027-2028 (18,90; 29,90; 32,90; 32,90; 30,40 nos Anexos I a V) e volta a 19,00; 30,00; 33,00; 33,00; 30,50 a partir de 2029 (mesmas tabelas).

### 2.5 Conferência das tabelas

- As tabelas de 2026 foram extraídas do texto compilado do Planalto; em cada Anexo a repartição soma 100%.
- As de 2027 em diante foram extraídas da LC 214 (Anexos XVIII a XXII, com a redação da LC 227 onde o compilado traz duas versões) e comparadas, célula a célula (180 linhas de repartição e as alíquotas e parcelas de 2027-2028), com os Anexos I a V da Res. CGSN 196/2026: **nenhuma diferença**. A versão original da LC 214 tinha a repartição do Anexo III (3ª e 4ª faixas, 2027-2028) com CBS 16,42%, o que somava 100,01%; a LC 227 corrigiu para 16,41%. Use 16,41%.
- Os Anexos da Res. 190/2026 não foram lidos (a cópia consultada os omite); a Res. 196 os reescreveu de qualquer modo.

## 3. Fórmula da alíquota efetiva e das parcelas

### 3.1 Alíquota efetiva

LC 123, art. 18, § 1º-A (redação da LC 155/2016, mantida; ver também P&R 5.3 e Manual do PGDAS-D 8.1):

```
aliqEfetiva = (RBT12 × aliqNominal − PD) / RBT12
```

- `RBT12`: receita bruta acumulada nos 12 meses anteriores ao período de apuração (até 2026) ou **antecedentes ao mês anterior** ao período de apuração (a partir de 2027; LC 214 art. 517 e Res. 190 art. 21, II, "a"). Mercado interno e externo são considerados separadamente para a faixa (P&R 5.24); o MVP trata só a receita interna.
- Exemplo de 2027 no P&R 5.3.2: PA julho/2027, RBT12 = soma de junho/2026 a maio/2027 (o texto do P&R diz "junho/2025", evidente erro de digitação, pois seriam 24 meses).
- `aliqNominal` e `PD` são os da faixa em que a RBT12 cai.
- RBT12 = 0: usar 1 (Manual do PGDAS-D 8.1, vale até 2026; fora do início de atividade o resultado é o mesmo da 1ª faixa). **NÃO CONFIRMADO** para 2027 (pendência 11).
- RBT12 acima de R$ 4.800.000,00: fora do limite da EPP (LC 123 art. 3º, II; Res. 190 art. 22, § 5º, I). A F3.2 deve devolver erro, não uma alíquota.

### 3.2 Parcelas de CBS e IBS

LC 123, art. 18, § 1º-B (redação LC 155 e LC 227): `percentualEfetivoDoTributo = aliqEfetiva × reparticao%`. Para CBS e IBS:

```
pCBS = aliqEfetiva × reparticaoCBS      (colunas "CBS" da tabela da faixa)
pIBS = aliqEfetiva × reparticaoIBS      (coluna "IBS")
```

Na unidade da calculadora (pontos percentuais): `pCBS_pp = aliqEfetiva_pp × reparticaoCBS_pp / 100`.
- Anexos I e II: um só par, sem ISS (sem teto, sem redistribuição).
- Anexos III, IV e V: par "com redistribuição" (campo `pCBSSN`/`pIBSSN` do anexo) e par "sem" (`semRedistribuicaoISS`), seção 5. O Anexo V não tem teto de ISS em nenhuma tabela (o ISS máximo da 5ª faixa dá 5,0%), então os dois pares são iguais e o exemplo oficial omite `semRedistribuicaoISS` no V.
- Em 2033 em diante a coluna IBS absorve o ICMS e o ISS (as tabelas 2033+ trazem só CBS e IBS; sem teto de ISS).
- A LC 123, art. 18, § 1º-B, II manda levar a diferença centesimal entre a soma dos percentuais e a alíquota efetiva ao tributo de maior repartição. Como as tabelas somam 100%, o cálculo exato não deixa diferença; a regra só importa se o produto arredondar parcelas (não recomendado, seção 3.5). Em 2033 em diante, no Anexo IV, o IBS é o maior (40% a 44,5%).

### 3.3 Sublimite e `impedimentoSublimite`

- O sublimite, para ISS, ICMS e IBS, é R$ 3.600.000,00 de receita bruta **anual** (LC 123, art. 13-A, redação da LC 214 art. 517; Res. 190, art. 2º, §§ 3º a 8º, e art. 24). Passar dele impede recolher IBS, ICMS e ISS pelo Simples, a partir do mês seguinte ao excesso, com efeito no ano-calendário seguinte se o excesso for de até 20% (LC 123 art. 20, § 1º e § 1º-A; art. 3º, §§ 11 e 13, redação LC 214). Não confundir com a RBT12 da 6ª faixa: o sublimite olha a receita acumulada no ano-calendário (RBA).
- Impedido: o IBS e o ISS saem do Simples; a CBS continua. Na calculadora isso é `impedimentoSublimite: true` (regime `SN_SUBLIMITE`, NFS-e `opSimpNac 3` + `regApIBSCBSSN 2`), com `pIBSSN` ausente e os anexos III a V usando o par `semRedistribuicaoISS` (código `EscolhaParAliquotasService`, regra 4). Aviso da calculadora: `regApIBSCBSSN 2` com `regApTribSN 1` é incoerente.
- Detalhe do excesso no próprio ano (parcela acima do sublimite) está no Manual do PGDAS-D, item 12, e na Res. 190 art. 24. **Fora do MVP**: a F3.2 deve receber `impedimentoSublimite` como entrada (informada pelo usuário ou derivada na F3.3) e, no MVP, tratar RBT12 até R$ 3.600.000,00.

### 3.4 Quando o Prestador optou pelo regime regular de IBS e CBS

Opção semestral (LC 123 art. 13, §§ 9º a 11, redação LC 214/227; Res. 190 arts. 40-C e 40-D). Nesse caso as parcelas de CBS e IBS **saem** do DAS (Res. 190, art. 22-A) e a calculadora só recebe a receita (`SOMENTE_RECEITA`, NFS-e `regApIBSCBSSN 3`); o produto não precisa calcular `aliquotasEfetivas`. Para o simulador "por fora": como deduzir a parcela quando há redistribuição do ISS é **NÃO CONFIRMADO** (pendência 9).

### 3.5 Arredondamento e casas decimais

| Onde | Regra | Fonte |
|---|---|---|
| Alíquota efetiva e percentuais por tributo | Sem arredondar: "o cálculo do valor devido no PGDAS-D considera todas as casas decimais"; o manual mostra até a 5ª casa só "para fins didáticos". A TAB publicada pela Receita traz 28 casas. | Manual do PGDAS-D, item 12; `AliquotasEfetivasInput` da calculadora |
| `aliquotasEfetivas` na calculadora | Texto, até 3 dígitos inteiros e 34 casas, sem sinal nem expoente; a calculadora usa todas as casas. | `AliquotasEfetivasInput.java` |
| Alíquota na NFS-e | A calculadora arredonda a alíquota para 2 casas (HALF_EVEN) antes de aplicar à base: 2,2154 vira 2,22 e 0,0257 vira 0,03; sobre R$ 10.000,00 dá CBS 222,00 e IBS 3,00 (verificado no sidecar local). | `ArredondamentoUtils.MODO`, teste `nfse_aliquotaDe2Casas`, chamada ao sidecar |
| Valor do DAS | 2 casas; 5 ou mais no primeiro algarismo descartado arredonda para cima (HALF_UP); resultado zero de montante positivo vira R$ 0,01. Atenção: a calculadora usa HALF_EVEN; a diferença só aparece em empates exatos. | Res. 190, art. 45-A |
| Fator R | Duas casas **sem arredondar** (0,2774 vira 0,27). Equivale a comparar `razão >= 0,28`. Regra do manual de 2018 a 2026. | Manual do PGDAS-D, 8.2.1 |

**Recomendação para a F3.2**: `decimal.js` com precisão de 40 dígitos, nenhuma quantização no cálculo e `toFixed(4)` só na apresentação e na conferência com o extrato do DAS (o extrato mostra a alíquota com 4 casas; **NÃO CONFIRMADO** para 2027, pendência 3). Ao enviar para a calculadora, mandar o texto com todas as casas.

## 4. Fator R

Definições (todas primárias):

- Fórmula: `r = FS12 / RBT12`. Até 2026: FS12 = folha dos 12 meses anteriores ao período de apuração; RBT12 = receita bruta dos 12 meses anteriores (LC 123, art. 18, § 5º-K e § 24; Res. CGSN 140, art. 26; P&R 5.11, item 1). **A partir de 2027**: os dois são dos 12 meses antecedentes ao mês anterior ao período de apuração (LC 214 art. 517, que reescreve os §§ 5º-K e 24; Res. 190 art. 26, I e II; P&R 5.11, item 2).
- RBT12 do Fator R inclui as receitas de mercado interno **e** externo (P&R 5.11 nota 1; Res. 190 art. 26 § 5º, V).
- O que entra na folha (FS12): remunerações a pessoas físicas decorrentes do trabalho (empregados, avulsos, pró-labore, pagamentos a autônomos informados no eSocial/GFIP), o 13º salário na competência da incidência da contribuição previdenciária, mais o montante **efetivamente recolhido** de contribuição patronal previdenciária (inclusive a recolhida dentro do Simples) e de FGTS. Não entram: aluguéis, distribuição de lucros, estagiários, valores pagos ao MEI. A folha é medida por caixa (pago), a receita por competência. Fontes: LC 123 art. 18, § 24; Res. 190 art. 26, § 1º; P&R 5.11; Manual do PGDAS-D 8.2.
- Limite: `r >= 0,28` tributa pelo Anexo III; `r < 0,28` pelo Anexo V (LC 123, art. 18, §§ 5º-J e 5º-M).
- Atividades sujeitas ao Fator R (Anexo III ou V): as do § 5º-I do art. 18 (e as dos incisos XVI, XVIII, XIX, XX e XXI do § 5º-B e do § 5º-D conforme o § 5º-M), entre elas: "elaboração de programas de computadores, inclusive jogos eletrônicos, desde que desenvolvidos em estabelecimento da optante", licenciamento ou cessão de direito de uso de programas, páginas eletrônicas feitas em estabelecimento da optante, consultoria, auditoria, engenharia, entre outras (P&R 5.2, lista "serviços sujeitos ao fator r", base Res. 140 art. 25, § 1º, V). Na calculadora é o `cAtivSN` **09** ("Serviços sujeitos ao Fator R": Anexo V sem Fator R, III com Fator R, modo `OPCIONAL`).
- Casos de borda (Manual do PGDAS-D 8.2.1, regra de 2018 a 2026): `FS12 = 0` com RBT12 = 0 ou > 0 dá `r = 0,01` (Anexo V); `FS12 > 0` e `RBT12 = 0` dá `r = 0,28` (Anexo III). **NÃO CONFIRMADO** para 2027 (pendência 2).
- Início de atividade em 2027 (Res. 190 art. 26, § 6º e § 4º): nos 2 primeiros meses o fator r é 0,28 (Anexo III, e a 1ª faixa); do 3º ao 13º mês aplicam-se à folha os mesmos critérios de proporcionalização da receita. Sem o texto do § 7º, a leitura natural é `r = Σ folha / Σ receita` nos mesmos meses (os fatores de proporcionalização se cancelam). **NÃO CONFIRMADO** (pendência 2).
- O resultado vira o booleano `fatorR` do `aliquotasEfetivas` da calculadora: `true` = r >= 0,28. Ele só é exigido quando a atividade é a 09 (erro VSN-040 se faltar).

Como o Fator R afeta o cálculo: a F3.2 calcula **os dois anexos** (III e V) e informa `fatorR`; a calculadora escolhe o anexo pelo `cAtivSN` e pelo booleano (resolução devolvida em `resolucaoAliquotas.itens[].anexoAplicado`). Com o exemplo local: `fatorR true` dá Anexo III (2,2154 / 0,0257), `fatorR false` dá Anexo V (3,2534 / 0,0363).

## 5. ISS: teto de 5% e redistribuição

### 5.1 Regra legal

LC 123, art. 18, § 1º-B, I (redação LC 155/2016; em 2027 a LC 227 acrescentou "e IBS"): o percentual efetivo máximo do ISS é 5%; a diferença vai, de forma proporcional, aos tributos federais **e ao IBS** da mesma faixa. Res. CGSN 196/2026 reescreve o art. 21, III da Res. 140 dizendo que o limite é "o fixado nos Anexos": 5% em 2027 e 2028; 4,5% em 2029; 4% em 2030; 3,5% em 2031; 3% em 2032 (seção 2.3). Em 2033 em diante não há ISS.

Só tem efeito onde `aliqEfetiva × reparticaoISS > teto`:
- **Anexo III, 5ª faixa**: acima de 14,92537% (= 5 / 0,335) de alíquota efetiva (nas faixas 1 a 4 o ISS máximo fica abaixo de 5%: ex.: 4ª faixa, 32,5% × 14,02% = 4,56%).
- **Anexo IV, 5ª faixa**: acima de 12,5% (= 5 / 0,40).
- Anexo V: nunca (o ISS máximo, 23,5% × 21,275%, dá 5,0%).
- 6ª faixa: ver 2.4.

### 5.2 Fórmula "com redistribuição" (a que está nas tabelas)

Na 5ª faixa, com alíquota efetiva `e` (pp) acima do limite, para cada tributo `t` diferente do ISS: `percentual(t) = (e − teto) × peso(t)`, e `ISS = teto`. Os pesos são `reparticao(t) / (100 − reparticaoISS)`: para o Anexo III de 2027-2028 são IRPJ 6,02; CSLL 5,26; CBS 23,20; CPP 65,26; IBS 0,26. Equivale a somar à parcela normal a fatia do excedente: `eff × c + (eff × s − teto) × c / (1 − s)` (conferido algebricamente). Os pesos de cada ano estão no JSON (`tetoISS.pesosExcedente`).

Exemplo (Anexo III, 2027, RBT12 = 3.000.000,00): `e = 21 − 125.640 / 3.000.000 × 100 = 16,812%`; ISS bruto `5,632%` > 5%; `pCBS = (16,812 − 5) × 0,2320 = 2,740384`; `pIBS = 11,812 × 0,0026 = 0,030711`.

### 5.3 O que `semRedistribuicaoISS` significa na calculadora

Código lido: `EscolhaParAliquotasService` (commit a926d5a). O par **sem** redistribuição é usado quando, naquela operação, o ISS não entra no cálculo do Simples, porque então não há excedente de ISS a redistribuir. Casos, na ordem de avaliação: impedimento pelo sublimite; `regApIBSCBSSN 2` ou `regApTribSN 2/3` (ISS fora do Simples); atividade sem ISS no Simples (indicador do catálogo); `tribISSQN` 2, 3 ou 4 (imunidade, exportação, não incidência); `tpBM 1` (isenção municipal); `tpRetISSQN` 2 ou 3 (ISS retido). Nos demais casos usa-se o par com redistribuição (`PADRAO`). Anexos I e II têm par único. O Javadoc de `AliquotasAnexoSimples` diz que, se o par sem vier nulo, vale o par com ("o nulo da carga queria dizer que o ISS não passou do teto e os dois pares coincidem"), com aviso.

Consequência para a F3.2: **sem = `aliqEfetiva × reparticao` sem o excedente do ISS; com = a mesma coisa mais a fatia do excedente**. Onde o teto não pega (todas as faixas, menos a 5ª dos Anexos III e IV, e a 6ª), os dois pares são iguais; a F3.2 pode emitir `semRedistribuicaoISS` sempre, para III e IV, mesmo igual ao par com.

Base legal do uso do par sem (Solução de Consulta Cosit 298/2019 e respostas do Fale Conosco, citadas no código da calculadora) **não foi lida**: NÃO CONFIRMADO (pendência 4). O sidecar local confirma o efeito: com `tpRetISSQN` 2 ou 3 a resolução devolve `ISS_RETIDO` e o par sem.

## 6. Início de atividade (RBT12 proporcional)

**Até 2026** (LC 123 art. 18, § 2º; P&R 5.4.1): 1º mês, RBT12 proporcional = receita do próprio mês × 12; do 2º ao 12º mês depois, média aritmética da receita dos meses anteriores × 12; do 13º mês em diante, regra geral.

**A partir de 2027** (Res. 190, art. 22, § 2º e § 4º; P&R 5.4.2; "empresa em início de atividade" e "data de início" = data de inscrição no CNPJ, Res. 190 art. 2º, IV e V):

- 1º e 2º mês de atividade: **não há RBT12**; aplica-se a alíquota da 1ª faixa dos Anexos I a V (PD zero, então `aliqEfetiva = aliqNominal` da 1ª faixa) e fator r = 0,28.
- 3º ao 13º mês: `RBT12 = (soma da receita dos meses antecedentes ao mês anterior ao PA) / (NMIA − 2) × 12`, com NMIA = número de meses de atividade no PA (P&R 5.4.2).
- 14º mês em diante: regra geral (12 meses antecedentes ao mês anterior).
- Vale no ano-calendário da opção e quando o início foi no ano imediatamente anterior (P&R 5.4.2, item 1 e 2).

Exemplo do P&R (empresa aberta em 2/3/2027; receitas março 8.000, abril 7.000, maio 9.000, junho 5.000): PA 05/2027 (3º mês) = 8.000 / (3 − 2) × 12 = 96.000,00; PA 06/2027 (4º mês) = 15.000 / (4 − 2) × 12 = 90.000,00. Esses dois valores são casos de teste da F3.2.

Observação: a receita "auferida" a partir de 2027 é a do **faturamento**, definido como a emissão do documento fiscal (Res. CGSN 196, art. 2º, que reescreve os §§ 8º, 9º e 9º-A do art. 2º da Res. 140). A F3.3 pode, portanto, somar as NFS-e emitidas no mês.

## 7. Como a calculadora oficial usa os números

### 7.1 Contrato

`POST /api/calculadora/observabilidade/simples-nacional/nao-assistido` recebe `aliquotasEfetivas` (campos do `calculadora-simples.types.ts`): `fatorR`, `impedimentoSublimite`, `anexoI..V` com `pCBSSN`, `pIBSSN` e, em III a V, `semRedistribuicaoISS`. As alíquotas são pontos percentuais, texto, "a mesma linha que o PGDAS publica na Tabela de Alíquotas Efetivas do Simples Nacional" (Javadoc de `AliquotasEfetivasInput`). Só é exigido o anexo que algum item usa.

### 7.2 Arquitetura do Simples na Receita (ROADMAP do repositório)

PGDAS-D calcula a alíquota efetiva, envia à TAB Mestre, o MDD distribui à calculadora e ao CGIBS; na Release 16 haverá consulta autenticada no Receita Integra. O ROADMAP diz expressamente que a calculadora "não executa o cálculo da alíquota efetiva". Por isso a ADR 0001 calcula localmente e confere com o extrato do DAS.

### 7.3 De onde vêm os valores do exemplo (reconstrução)

O teste de integração chama a linha de "fixture do assistido para 5YPK4YVG em 202703". Não há cálculo no repositório que gere esses números: eles são dados de teste. Reconstruí a origem com as tabelas de 2027-2028 (seção 2.2), alíquota efetiva `(R × nominal − PD) / R`, `pCBS = eff × CBS`, `pIBS = eff × IBS`, arredondando a 4 casas:

| Anexo | Valor no exemplo (pCBSSN / pIBSSN) | Reconstrução | Resultado |
|---|---|---|---|
| I | 1.1612 / 0.0129 | RBT12 = 720.000,00 (3ª faixa, eff 7,575%) | 1,1612475 / 0,0128775: confere |
| II | 1.1184 / 0.0121 | RBT12 = 720.000,00 (eff 8,075%) | 1,1183875 / 0,0121125: confere |
| III (com) | 2.2154 / 0.0257 | RBT12 = 1.425.600,00 (4ª faixa, eff 13,5%) | 2,21535 / 0,02565: confere (HALF_UP). Com RBT12 = 720.000 o III daria 1,8133 / 0,0210. |
| IV (com) | 2.0119 / 0.022 | RBT12 = 720.000,00 (eff 8,475%) | 2,011965 / 0,022035: IBS confere; CBS difere 1 unidade da 4ª casa (arredondaria para 2,0120; o exemplo traz 2,0119) |
| V (com) | 3.2534 / 0.0363 | RBT12 = 720.000,00 (eff 18,125%) | 3,2534375 / 0,03625: confere |
| III (sem) | 1.99 / 0.0231 | Nenhuma RBT12 reproduz CBS e IBS ao mesmo tempo com par sem ≠ par com (nesses valores o teto de ISS não atua) | **Não reproduzível** |
| IV (sem) | 1.85 / 0.0202 | idem | **Não reproduzível** |

Conclusões: (a) o exemplo mistura RBT12 diferentes por anexo e os pares "sem" não derivam das tabelas, então é um dado sintético de teste, não um caso de conferência; (b) usar na F3.2 só os casos que reproduzem (I, II, V com RBT12 = 720.000,00; III-com com RBT12 = 1.425.600,00; IV-com com tolerância de 0,0001); (c) pendência 5.

### 7.4 Rodar o exemplo no sidecar local

`POST` do exemplo (data 2027-03-15, `fatorR true`): Anexo III, `COM_REDISTRIBUICAO`, `PADRAO`, `pCBSSN 2.22`, `pIBSSN 0.03` na nota, `vCBSSN 222.00`, `vIBSSN 3.00`, total 225.00. Com `fatorR false`: Anexo V, `pCBSSN 3.2534` vira 3,25 (`vCBSSN 325.00`) e `pIBSSN 0.0363` vira 0,04 (`vIBSSN 4.00`). Data de 2026 devolve 422 VSN-015. `GET /versao/status`: `dbAtualizada true` (V0074 de 26/11/2026), `aplicacaoAtualizada false` (esperado no Simples, ver CLAUDE.md).

## 8. Endpoints de dados abertos do sidecar do Simples (`http://localhost:8082/api`)

OpenAPI em `/api/api-docs`. Caminhos: `POST /calculadora/observabilidade/simples-nacional` (obsoleto), `POST .../nao-assistido`, `GET /versao`, `GET /versao/status`, `GET /calculadora/simples-nacional/atividades?data=`, `GET /calculadora/simples-nacional/atividades/{codigo}?data=`, `GET /calculadora/observabilidade/simples-nacional/erros`. **Não há endpoint com as tabelas de faixas, alíquotas nominais, parcelas a deduzir ou repartição**: o que a F3.2 precisa tem que vir deste documento. O único dado útil é o catálogo de atividades (`atividades?data=2027-03-15`), que dá, por `cAtivSN`, `anexoSemFatorR`, `anexoComFatorR` e `modoFatorR`:

| cAtivSN | Anexo sem Fator R | Anexo com Fator R | Modo | Observação |
|---|---|---|---|---|
| 01, 02 | I | | NAO_APLICAVEL | comércio (55/65) |
| 03, 04 | II | | NAO_APLICAVEL | indústria ZFM (55/65) |
| 05, 06 | III | | NAO_APLICAVEL | transporte, comunicação |
| 07 | III | | NAO_APLICAVEL | serviços com ISS (NFS-e 91) |
| 08 | III | | NAO_APLICAVEL | contábeis com ISS fixo |
| **09** | **V** | **III** | OPCIONAL | **sujeitos ao Fator R** (TI) |
| 10, 11, 12 | III | | NAO_APLICAVEL | |
| 13, 14 | IV | | NAO_APLICAVEL | construção civil 7.02/7.05 e demais do § 5º-C |
| 90 | | | NAO_APLICAVEL | não tributável |

## 9. Casos de teste sugeridos para a F3.2

Valores calculados à mão com as tabelas de 2027-2028 (seção 2.2) e conferidos por script em `Decimal` de 40 dígitos; pp = pontos percentuais.

**Faixas e limites exatos (Anexo III, 2027)**

| RBT12 | Faixa | eff (pp) | pCBS (pp) | pIBS (pp) |
|---|---|---|---|---|
| 180.000,00 | 1ª | 6,000000 | 0,925800 | 0,010200 |
| 180.000,01 | 2ª | 6,000000 (11,2 − 9.360 / R) | 1,014600 | 0,011400 |
| 1.800.000,00 | 4ª | 14,020000 | 2,300682 | 0,026638 |
| 1.800.000,01 | 5ª | 14,020000 | 2,163286 | 0,023834 (ISS 4,6967%, abaixo do teto) |
| 3.600.000,00 | 5ª | 17,510000 | 2,902320 (com) / 2,701793 (sem) | 0,032526 (com) / 0,029767 (sem) |

Anexo I: 360.000,00 (2ª faixa) eff 5,65%, pCBS 0,866145, pIBS 0,009605; 3.000.000,00 (5ª) eff 11,39%, pCBS 1,746087, pIBS 0,019363. Anexo V: 360.000,01 (3ª) eff 16,75%, pCBS 3,006625, pIBS 0,033500; 2.000.000,00 (5ª) eff 19,895%, pCBS 3,374192, pIBS 0,037801.

**RBT12 = 720.000,00 (3ª faixa) nos cinco anexos** (casos do exemplo oficial): I eff 7,575, pCBS 1,161248, pIBS 0,012878; II eff 8,075, 1,118388, 0,012113; III eff 11,05, 1,813305, 0,020995; IV eff 8,475, 2,011965, 0,022035; V eff 18,125, 3,253438, 0,036250. Com RBT12 = 1.425.600,00 o III dá eff 13,5, pCBS 2,215350, pIBS 0,025650.

**Teto de ISS** (5ª faixa): Anexo III RBT12 = 3.000.000,00: eff 16,812; ISS bruto 5,632% > 5%; com: pCBS 2,740384, pIBS 0,030711; sem: 2,594092 / 0,028580. Anexo IV RBT12 = 3.000.000,00: eff 15,874; ISS bruto 6,3496%; com: 3,944000 / 0,043496; sem: 3,454182 / 0,038098. Limiar: Anexo III, eff exatamente 14,92537 não aciona; Anexo IV, 12,5.

**6ª faixa** (inferido, ver 2.4; marcar o teste como "a confirmar"): Anexo III RBT12 = 4.000.000,00: eff6 16,70; eff5 17,859; ISS bruto 5,982765; com: pCBS 3,449431, pIBS 0,032915; sem: 3,221430 / 0,030360. Anexo I RBT12 = 4.800.000,00: eff6 11,025; pCBS 3,750705; pIBS 0,021218 (IBS pela fórmula da 5ª faixa).

**Fator R**: 0,28 exato (FS12 = 28.000, RBT12 = 100.000) é Anexo III; 0,2799 é Anexo V; 0,2774 vira 0,27 e é Anexo V (regra de truncar a 2 casas; mesmo efeito); FS12 = 0 com RBT12 > 0 é 0,01 (V); FS12 > 0 com RBT12 = 0 é 0,28 (III) (regras de 2018 a 2026; ver pendência 2). Meses de 2027 na janela: RBT12 e FS12 excluem o mês imediatamente anterior ao PA (PA 03/2027 usa fev/2026 a jan/2027).

**Início de atividade (2027)**: PA 03/2027 e 04/2027 (1º e 2º mês): eff = nominal da 1ª faixa (Anexo III 6,00%, pCBS 0,925800) e fator r = 0,28; PA 05/2027 com receita de março 8.000: RBT12 = 96.000,00 (1ª faixa); PA 06/2027 com março 8.000 e abril 7.000: RBT12 = 90.000,00; PA em 14º mês: regra geral.

**Anos**: competência em 2026 não gera `aliquotasEfetivas` de CBS/IBS (a calculadora recusa); em 2028 usa 2027-2028; em 2029 a repartição muda (Anexo I, 1ª faixa: CBS 15,50, IBS 3,40, ICMS 30,60) e o teto de ISS cai para 4,5%.

## 10. Pendências (texto pronto para `PENDENCIAS.md`)

- [ ] **1. Conferir o texto oficial das Resoluções CGSN 190 e 196/2026 no DOU.** Por que: li as duas em cópias de terceiros (normaslegais.com.br e atlaspublico.com.br); a cópia da 190 não traz os Anexos nem o § 7º do art. 26. As tabelas da Res. 196 batem 100% com as da LC 214 (Planalto), então o risco de números é baixo. Como: abrir o DOU de 10/8/2026 (Res. 190) e 24/11/2026 (Res. 196) ou o portal normas.receita.fazenda.gov.br e checar arts. 21, 22, 26 e os Anexos.
- [ ] **2. Fator R em 2027: regras de borda e de início de atividade.** Por que: o texto do art. 26, § 7º da Res. 190 (fator r depois do 2º mês) não foi lido; os casos "FS12 = 0 e RBT12 = 0 dá 0,01" e "FS12 > 0 e RBT12 = 0 dá 0,28" e o truncamento a 2 casas vêm do manual de 2018 a 2026, e não há manual de 2027. Como: ler o § 7º no DOU; testar no PGDAS-RTC/PGDAS-D no primeiro período de 2027; ou perguntar ao contador.
- [ ] **3. Casas decimais da alíquota efetiva em 2027 e o que o extrato do DAS mostra.** Por que: o manual de 2018 a 2026 diz que o PGDAS-D usa todas as casas; o P&R de 9/10/2026 e o manual novo (PGDAS-RTC) ainda serão publicados. A conferência da F3.3 depende de saber quantas casas o extrato mostra (e se para CBS e IBS separados). Como: pegar o extrato do primeiro DAS de 2027 de um Prestador real e comparar; conferir o novo manual quando sair.
- [ ] **4. Base legal e comportamento do par "sem redistribuição" do ISS.** Por que: a Solução de Consulta Cosit 298/2019 e as respostas do Fale Conosco, citadas no código da calculadora, não foram lidas; não confirmei como o PGDAS-D de 2027 trata ISS retido (se exclui só o ISS ou também redistribui o excedente a CBS e IBS). Isso define se o par sem deve ser sempre `aliqEfetiva × repartição`. Como: ler a SC Cosit 298/2019 e pedir ao contador uma simulação no PGDAS-D com ISS retido numa receita de 5ª faixa do Anexo III.
- [ ] **5. Origem dos valores do exemplo oficial.** Por que: o exemplo do repositório da Receita mistura RBT12 diferentes por anexo e traz pares "sem redistribuição" que não saem das tabelas (seção 7.3). Isso não impede a F3.2, mas quem ler o exemplo como caso de conferência vai achar que a tabela está errada. Como: (opcional) abrir issue em github.com/ReceitaFederal/calculadora-rtc-simples-nacional perguntando como a fixture de 5YPK4YVG em 202703 foi gerada.
- [ ] **6. 6ª faixa e sublimite em 2027.** Por que: a fórmula do IBS/ICMS/ISS na 6ª faixa está no art. 21, IV da Res. 190 e nos Anexos da Res. 196; que os pesos do excedente de ISS sejam os da 5ª faixa em 2027 é inferência a partir do exemplo de 2026; o excesso de sublimite dentro do ano (parcelas, regra de 20%) não foi modelado. Decisão do usuário: no MVP, limitar o cálculo a RBT12 até R$ 3.600.000,00 e receber `impedimentoSublimite` como informação do usuário (recomendado), ou implementar a 6ª faixa. Como: decidir; se implementar, validar com o contador um caso de 2027 acima de R$ 3,6 milhões.
- [ ] **7. Início de atividade: dados que o produto precisa.** Por que: a regra de 2027 depende da data de inscrição no CNPJ (início de atividade) e de o Prestador estar no 1º ao 13º mês; o Prestador ainda não guarda a data de abertura. Como: confirmar que o cadastro do Prestador (F2) tem `dataAberturaCnpj` e a data de opção pelo Simples; se faltar, incluir na F3.3.
- [ ] **8. Atividade do Prestador de TI: qual `cAtivSN` e se está no Fator R.** Por que: só "elaboração de programas ... desenvolvidos em estabelecimento da optante" e serviços análogos entram no Fator R (cAtivSN 09); outros serviços de TI podem cair no Anexo III direto (07) ou no IV. A escolha errada muda a alíquota. Como: o contador do Prestador confirmar a atividade e o CNAE; o produto já pede `cAtivSN` por serviço.
- [ ] **9. Regime regular de IBS e CBS (opção semestral) e o desconto no DAS.** Por que: com a opção, as parcelas de CBS e IBS saem do DAS (Res. 190 art. 22-A). Para o simulador "por fora" falta saber como se deduz quando há redistribuição de ISS (deduz o par com ou o sem). Como: ler o art. 22-A com os Anexos e pedir um exemplo ao contador ou à Receita (Fale Conosco do Simples).
- [ ] **10. Erro de digitação no P&R 5.3.2.** Por que: o P&R de 9/10/2026 diz "junho/2025 a maio/2027" para o RBT12 de julho/2027; o correto pelo art. 21 da Res. 190 é junho/2026 a maio/2027. Só afeta quem lê o P&R. Como: nada a fazer, apenas não copiar o exemplo; avisar a Receita se quiser.
- [ ] **11. RBT12 = 0 e RBT12 acima de R$ 4,8 milhões em 2027.** Por que: "se RBT12 = 0, considerar 1" vem do manual até 2026; para RBT12 acima do limite da EPP não há alíquota (a F3.2 devolve erro). Como: conferir no PGDAS-RTC quando sair; decidir com o usuário a mensagem de erro.

## 11. Tabelas em JSON, para a F3.2 copiar

Estrutura descrita em `_formato`. Período de 2027 e 2028 é `"2027-2028"`; 2029 a 2032 têm um período cada; 2033 em diante é `"2033+"`. Os percentuais estão em pontos percentuais, como texto, para uso direto com `Decimal`. Gerado por script a partir da LC 123 (2026) e da LC 214 com a LC 227 (2027 em diante), e conferido contra a Res. CGSN 196/2026.

```json
{
  "_formato": {
    "unidades": "percentuais em pontos percentuais, como texto (\"15.43\" = 15,43%); parcela a deduzir em reais, como texto",
    "limitesRBT12": ["180000.00","360000.00","720000.00","1800000.00","3600000.00","4800000.00"],
    "aliquotas": "6 pares [aliquotaNominal, parcelaDeduzir], um por faixa (1ª a 6ª); faixa k vale se RBT12 <= limitesRBT12[k-1] e > limitesRBT12[k-2]",
    "partilha": "colunas = tributos; faixas = 6 linhas (1ª a 6ª) na ordem das colunas; null = tributo fora da repartição naquela faixa",
    "tetoISS": "só Anexos III e IV: teto do ISS (pontos percentuais) e pesosExcedente por tributo (pontos percentuais), usados na 5ª faixa quando alíquotaEfetiva > limiteAliquotaEfetiva"
  },
  "fonte": {
    "tabelas2026": "LC 123/2006, Anexos I a V (redação da LC 155/2016, vigência 01/01/2018), texto compilado do Planalto",
    "tabelas2027": "LC 214/2025 Anexos XVIII a XXII (art. 519), com a redação da LC 227/2026; conferidas contra a Resolução CGSN 196/2026 art. 3",
    "unidades": "percentuais como texto decimal em pontos percentuais (ex.: \"15.43\" = 15,43%); valores em reais como texto"
  },
  "anoParaPeriodo": {
    "2026": "2026",
    "2027": "2027-2028",
    "2028": "2027-2028",
    "2029": "2029",
    "2030": "2030",
    "2031": "2031",
    "2032": "2032",
    "2033 em diante": "2033+"
  },
  "tabelas2026": {
    "I": {
      "aliquotas": [["4.00","0"],["7.30","5940.00"],["9.50","13860.00"],["10.70","22500.00"],["14.30","87300.00"],["19.00","378000.00"]],
      "partilha": {
        "colunas": ["IRPJ","CSLL","Cofins","PIS/Pasep","CPP","ICMS"],
        "faixas": [["5.50","3.50","12.74","2.76","41.50","34.00"],["5.50","3.50","12.74","2.76","41.50","34.00"],["5.50","3.50","12.74","2.76","42.00","33.50"],["5.50","3.50","12.74","2.76","42.00","33.50"],["5.50","3.50","12.74","2.76","42.00","33.50"],["13.50","10.00","28.27","6.13","42.10",null]]
      }
    },
    "II": {
      "aliquotas": [["4.50","0"],["7.80","5940.00"],["10.00","13860.00"],["11.20","22500.00"],["14.70","85500.00"],["30.00","720000.00"]],
      "partilha": {
        "colunas": ["IRPJ","CSLL","Cofins","PIS/Pasep","CPP","IPI","ICMS"],
        "faixas": [["5.50","3.50","11.51","2.49","37.50","7.50","32.00"],["5.50","3.50","11.51","2.49","37.50","7.50","32.00"],["5.50","3.50","11.51","2.49","37.50","7.50","32.00"],["5.50","3.50","11.51","2.49","37.50","7.50","32.00"],["5.50","3.50","11.51","2.49","37.50","7.50","32.00"],["8.50","7.50","20.96","4.54","23.50","35.00",null]]
      }
    },
    "III": {
      "aliquotas": [["6.00","0"],["11.20","9360.00"],["13.50","17640.00"],["16.00","35640.00"],["21.00","125640.00"],["33.00","648000.00"]],
      "partilha": {
        "colunas": ["IRPJ","CSLL","Cofins","PIS/Pasep","CPP","ISS"],
        "faixas": [["4.00","3.50","12.82","2.78","43.40","33.50"],["4.00","3.50","14.05","3.05","43.40","32.00"],["4.00","3.50","13.64","2.96","43.40","32.50"],["4.00","3.50","13.64","2.96","43.40","32.50"],["4.00","3.50","12.82","2.78","43.40","33.50"],["35.00","15.00","16.03","3.47","30.50",null]]
      },
      "tetoISS": {
        "tetoPercentual": "5",
        "faixa": 5,
        "limiteAliquotaEfetiva": "14.92537",
        "pesosExcedente": {"IRPJ":"6.02","CSLL":"5.26","Cofins":"19.28","PIS/Pasep":"4.18","CPP":"65.26"}
      }
    },
    "IV": {
      "aliquotas": [["4.50","0"],["9.00","8100.00"],["10.20","12420.00"],["14.00","39780.00"],["22.00","183780.00"],["33.00","828000.00"]],
      "partilha": {
        "colunas": ["IRPJ","CSLL","Cofins","PIS/Pasep","ISS"],
        "faixas": [["18.80","15.20","17.67","3.83","44.50"],["19.80","15.20","20.55","4.45","40.00"],["20.80","15.20","19.73","4.27","40.00"],["17.80","19.20","18.90","4.10","40.00"],["18.80","19.20","18.08","3.92","40.00"],["53.50","21.50","20.55","4.45",null]]
      },
      "tetoISS": {
        "tetoPercentual": "5",
        "faixa": 5,
        "limiteAliquotaEfetiva": "12.5",
        "pesosExcedente": {"IRPJ":"31.33","CSLL":"32.00","Cofins":"30.13","PIS/Pasep":"6.54"}
      }
    },
    "V": {
      "aliquotas": [["15.50","0"],["18.00","4500.00"],["19.50","9900.00"],["20.50","17100.00"],["23.00","62100.00"],["30.50","540000.00"]],
      "partilha": {
        "colunas": ["IRPJ","CSLL","Cofins","PIS/Pasep","CPP","ISS"],
        "faixas": [["25.00","15.00","14.10","3.05","28.85","14.00"],["23.00","15.00","14.10","3.05","27.85","17.00"],["24.00","15.00","14.92","3.23","23.85","19.00"],["21.00","15.00","15.74","3.41","23.85","21.00"],["23.00","12.50","14.10","3.05","23.85","23.50"],["35.00","15.50","16.44","3.56","29.50",null]]
      }
    }
  },
  "tabelas2027emDiante": {
    "I": {
      "aliquotas": {
        "2027-2028": [["4.00","0"],["7.30","5940.00"],["9.50","13860.00"],["10.70","22500.00"],["14.30","87300.00"],["18.90","378000.00"]],
        "2029+": [["4.00","0"],["7.30","5940.00"],["9.50","13860.00"],["10.70","22500.00"],["14.30","87300.00"],["19.00","378000.00"]]
      },
      "partilha": {
        "2027-2028": {"colunas":["IRPJ","CSLL","CBS","CPP","ICMS","IBS"],"faixas":[["5.50","3.50","15.33","41.50","34.00","0.17"],["5.50","3.50","15.33","41.50","34.00","0.17"],["5.50","3.50","15.33","42.00","33.50","0.17"],["5.50","3.50","15.33","42.00","33.50","0.17"],["5.50","3.50","15.33","42.00","33.50","0.17"],["13.58","10.06","34.02","42.34",null,null]]},
        "2029": {"colunas":["IRPJ","CSLL","CBS","CPP","ICMS","IBS"],"faixas":[["5.50","3.50","15.50","41.50","30.60","3.40"],["5.50","3.50","15.50","41.50","30.60","3.40"],["5.50","3.50","15.50","42.00","30.15","3.35"],["5.50","3.50","15.50","42.00","30.15","3.35"],["5.50","3.50","15.50","42.00","30.15","3.35"],["13.50","10.00","34.40","42.10",null,null]]},
        "2030": {"colunas":["IRPJ","CSLL","CBS","CPP","ICMS","IBS"],"faixas":[["5.50","3.50","15.50","41.50","27.20","6.80"],["5.50","3.50","15.50","41.50","27.20","6.80"],["5.50","3.50","15.50","42.00","26.80","6.70"],["5.50","3.50","15.50","42.00","26.80","6.70"],["5.50","3.50","15.50","42.00","26.80","6.70"],["13.50","10.00","34.40","42.10",null,null]]},
        "2031": {"colunas":["IRPJ","CSLL","CBS","CPP","ICMS","IBS"],"faixas":[["5.50","3.50","15.50","41.50","23.80","10.20"],["5.50","3.50","15.50","41.50","23.80","10.20"],["5.50","3.50","15.50","42.00","23.45","10.05"],["5.50","3.50","15.50","42.00","23.45","10.05"],["5.50","3.50","15.50","42.00","23.45","10.05"],["13.50","10.00","34.40","42.10",null,null]]},
        "2032": {"colunas":["IRPJ","CSLL","CBS","CPP","ICMS","IBS"],"faixas":[["5.50","3.50","15.50","41.50","20.40","13.60"],["5.50","3.50","15.50","41.50","20.40","13.60"],["5.50","3.50","15.50","42.00","20.10","13.40"],["5.50","3.50","15.50","42.00","20.10","13.40"],["5.50","3.50","15.50","42.00","20.10","13.40"],["13.50","10.00","34.40","42.10",null,null]]},
        "2033+": {"colunas":["IRPJ","CSLL","CBS","CPP","IBS"],"faixas":[["5.50","3.50","15.50","41.50","34.00"],["5.50","3.50","15.50","41.50","34.00"],["5.50","3.50","15.50","42.00","33.50"],["5.50","3.50","15.50","42.00","33.50"],["5.50","3.50","15.50","42.00","33.50"],["13.50","10.00","34.40","42.10",null]]}
      }
    },
    "II": {
      "aliquotas": {
        "2027-2028": [["4.50","0"],["7.80","5940.00"],["10.00","13860.00"],["11.20","22500.00"],["14.70","85500.00"],["29.90","720000.00"]],
        "2029+": [["4.50","0"],["7.80","5940.00"],["10.00","13860.00"],["11.20","22500.00"],["14.70","85500.00"],["30.00","720000.00"]]
      },
      "partilha": {
        "2027-2028": {"colunas":["IRPJ","CSLL","CBS","CPP","IPI","ICMS","IBS"],"faixas":[["5.50","3.50","13.85","37.50","7.50","32.00","0.15"],["5.50","3.50","13.85","37.50","7.50","32.00","0.15"],["5.50","3.50","13.85","37.50","7.50","32.00","0.15"],["5.50","3.50","13.85","37.50","7.50","32.00","0.15"],["5.50","3.50","13.85","37.50","7.50","32.00","0.15"],["8.53","7.53","25.22","23.59","35.13",null,null]]},
        "2029": {"colunas":["IRPJ","CSLL","CBS","CPP","IPI","ICMS","IBS"],"faixas":[["5.50","3.50","14.00","37.50","7.50","28.80","3.20"],["5.50","3.50","14.00","37.50","7.50","28.80","3.20"],["5.50","3.50","14.00","37.50","7.50","28.80","3.20"],["5.50","3.50","14.00","37.50","7.50","28.80","3.20"],["5.50","3.50","14.00","37.50","7.50","28.80","3.20"],["8.50","7.50","25.50","23.50","35.00",null,null]]},
        "2030": {"colunas":["IRPJ","CSLL","CBS","CPP","IPI","ICMS","IBS"],"faixas":[["5.50","3.50","14.00","37.50","7.50","25.60","6.40"],["5.50","3.50","14.00","37.50","7.50","25.60","6.40"],["5.50","3.50","14.00","37.50","7.50","25.60","6.40"],["5.50","3.50","14.00","37.50","7.50","25.60","6.40"],["5.50","3.50","14.00","37.50","7.50","25.60","6.40"],["8.50","7.50","25.50","23.50","35.00",null,null]]},
        "2031": {"colunas":["IRPJ","CSLL","CBS","CPP","IPI","ICMS","IBS"],"faixas":[["5.50","3.50","14.00","37.50","7.50","22.40","9.60"],["5.50","3.50","14.00","37.50","7.50","22.40","9.60"],["5.50","3.50","14.00","37.50","7.50","22.40","9.60"],["5.50","3.50","14.00","37.50","7.50","22.40","9.60"],["5.50","3.50","14.00","37.50","7.50","22.40","9.60"],["8.50","7.50","25.50","23.50","35.00",null,null]]},
        "2032": {"colunas":["IRPJ","CSLL","CBS","CPP","IPI","ICMS","IBS"],"faixas":[["5.50","3.50","14.00","37.50","7.50","19.20","12.80"],["5.50","3.50","14.00","37.50","7.50","19.20","12.80"],["5.50","3.50","14.00","37.50","7.50","19.20","12.80"],["5.50","3.50","14.00","37.50","7.50","19.20","12.80"],["5.50","3.50","14.00","37.50","7.50","19.20","12.80"],["8.50","7.50","25.50","23.50","35.00",null,null]]},
        "2033+": {"colunas":["IRPJ","CSLL","CBS","CPP","IPI","IBS"],"faixas":[["5.50","3.50","14.00","37.50","7.50","32.00"],["5.50","3.50","14.00","37.50","7.50","32.00"],["5.50","3.50","14.00","37.50","7.50","32.00"],["5.50","3.50","14.00","37.50","7.50","32.00"],["5.50","3.50","14.00","37.50","7.50","32.00"],["8.50","7.50","25.50","23.50","35.00",null]]}
      }
    },
    "III": {
      "aliquotas": {
        "2027-2028": [["6.00","0"],["11.20","9360.00"],["13.50","17640.00"],["16.00","35640.00"],["21.00","125640.00"],["32.90","648000.00"]],
        "2029+": [["6.00","0"],["11.20","9360.00"],["13.50","17640.00"],["16.00","35640.00"],["21.00","125640.00"],["33.00","648000.00"]]
      },
      "partilha": {
        "2027-2028": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["4.00","3.50","15.43","43.40","33.50","0.17"],["4.00","3.50","16.91","43.40","32.00","0.19"],["4.00","3.50","16.41","43.40","32.50","0.19"],["4.00","3.50","16.41","43.40","32.50","0.19"],["4.00","3.50","15.43","43.40","33.50","0.17"],["35.09","15.04","19.29","30.58",null,null]]},
        "2029": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["4.00","3.50","15.60","43.40","30.15","3.35"],["4.00","3.50","17.10","43.40","28.80","3.20"],["4.00","3.50","16.60","43.40","29.25","3.25"],["4.00","3.50","16.60","43.40","29.25","3.25"],["4.00","3.50","15.60","43.40","30.15","3.35"],["35.00","15.00","19.50","30.50",null,null]]},
        "2030": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["4.00","3.50","15.60","43.40","26.80","6.70"],["4.00","3.50","17.10","43.40","25.60","6.40"],["4.00","3.50","16.60","43.40","26.00","6.50"],["4.00","3.50","16.60","43.40","26.00","6.50"],["4.00","3.50","15.60","43.40","26.80","6.70"],["35.00","15.00","19.50","30.50",null,null]]},
        "2031": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["4.00","3.50","15.60","43.40","23.45","10.05"],["4.00","3.50","17.10","43.40","22.40","9.60"],["4.00","3.50","16.60","43.40","22.75","9.75"],["4.00","3.50","16.60","43.40","22.75","9.75"],["4.00","3.50","15.60","43.40","23.45","10.05"],["35.00","15.00","19.50","30.50",null,null]]},
        "2032": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["4.00","3.50","15.60","43.40","20.10","13.40"],["4.00","3.50","17.10","43.40","19.20","12.80"],["4.00","3.50","16.60","43.40","19.50","13.00"],["4.00","3.50","16.60","43.40","19.50","13.00"],["4.00","3.50","15.60","43.40","20.10","13.40"],["35.00","15.00","19.50","30.50",null,null]]},
        "2033+": {"colunas":["IRPJ","CSLL","CBS","CPP","IBS"],"faixas":[["4.00","3.50","15.60","43.40","33.50"],["4.00","3.50","17.10","43.40","32.00"],["4.00","3.50","16.60","43.40","32.50"],["4.00","3.50","16.60","43.40","32.50"],["4.00","3.50","15.60","43.40","33.50"],["35.00","15.00","19.50","30.50",null]]}
      },
      "tetoISS": {
        "2027-2028": {"tetoPercentual":"5","faixa":5,"limiteAliquotaEfetiva":"14.92537","pesosExcedente":{"IRPJ":"6.02","CSLL":"5.26","CBS":"23.20","CPP":"65.26","IBS":"0.26"}},
        "2029": {"tetoPercentual":"4.5","faixa":5,"limiteAliquotaEfetiva":"14.92537","pesosExcedente":{"IRPJ":"5.73","CSLL":"5.01","CBS":"22.33","CPP":"62.13","IBS":"4.8"}},
        "2030": {"tetoPercentual":"4","faixa":5,"limiteAliquotaEfetiva":"14.92537","pesosExcedente":{"IRPJ":"5.46","CSLL":"4.78","CBS":"21.31","CPP":"59.29","IBS":"9.15"}},
        "2031": {"tetoPercentual":"3.5","faixa":5,"limiteAliquotaEfetiva":"14.92537","pesosExcedente":{"IRPJ":"5.23","CSLL":"4.57","CBS":"20.38","CPP":"56.69","IBS":"13.13"}},
        "2032": {"tetoPercentual":"3","faixa":5,"limiteAliquotaEfetiva":"14.92537","pesosExcedente":{"IRPJ":"5.01","CSLL":"4.38","CBS":"19.52","CPP":"54.32","IBS":"16.77"}}
      }
    },
    "IV": {
      "aliquotas": {
        "2027-2028": [["4.50","0"],["9.00","8100.00"],["10.20","12420.00"],["14.00","39780.00"],["22.00","183780.00"],["32.90","828000.00"]],
        "2029+": [["4.50","0"],["9.00","8100.00"],["10.20","12420.00"],["14.00","39780.00"],["22.00","183780.00"],["33.00","828000.00"]]
      },
      "partilha": {
        "2027-2028": {"colunas":["IRPJ","CSLL","CBS","ISS","IBS"],"faixas":[["18.80","15.20","21.26","44.50","0.24"],["19.80","15.20","24.73","40.00","0.27"],["20.80","15.20","23.74","40.00","0.26"],["17.80","19.20","22.75","40.00","0.25"],["18.80","19.20","21.76","40.00","0.24"],["53.71","21.59","24.70",null,null]]},
        "2029": {"colunas":["IRPJ","CSLL","CBS","ISS","IBS"],"faixas":[["18.80","15.20","21.50","40.05","4.45"],["19.80","15.20","25.00","36.00","4.00"],["20.80","15.20","24.00","36.00","4.00"],["17.80","19.20","23.00","36.00","4.00"],["18.80","19.20","22.00","36.00","4.00"],["53.50","21.50","25.00",null,null]]},
        "2030": {"colunas":["IRPJ","CSLL","CBS","ISS","IBS"],"faixas":[["18.80","15.20","21.50","35.60","8.90"],["19.80","15.20","25.00","32.00","8.00"],["20.80","15.20","24.00","32.00","8.00"],["17.80","19.20","23.00","32.00","8.00"],["18.80","19.20","22.00","32.00","8.00"],["53.50","21.50","25.00",null,null]]},
        "2031": {"colunas":["IRPJ","CSLL","CBS","ISS","IBS"],"faixas":[["18.80","15.20","21.50","31.15","13.35"],["19.80","15.20","25.00","28.00","12.00"],["20.80","15.20","24.00","28.00","12.00"],["17.80","19.20","23.00","28.00","12.00"],["18.80","19.20","22.00","28.00","12.00"],["53.50","21.50","25.00",null,null]]},
        "2032": {"colunas":["IRPJ","CSLL","CBS","ISS","IBS"],"faixas":[["18.80","15.20","21.50","26.70","17.80"],["19.80","15.20","25.00","24.00","16.00"],["20.80","15.20","24.00","24.00","16.00"],["17.80","19.20","23.00","24.00","16.00"],["18.80","19.20","22.00","24.00","16.00"],["53.50","21.50","25.00",null,null]]},
        "2033+": {"colunas":["IRPJ","CSLL","CBS","IBS"],"faixas":[["18.80","15.20","21.50","44.50"],["19.80","15.20","25.00","40.00"],["20.80","15.20","24.00","40.00"],["17.80","19.20","23.00","40.00"],["18.80","19.20","22.00","40.00"],["53.50","21.50","25.00",null]]}
      },
      "tetoISS": {
        "2027-2028": {"tetoPercentual":"5","faixa":5,"limiteAliquotaEfetiva":"12.5","pesosExcedente":{"IRPJ":"31.33","CSLL":"32.00","CBS":"36.27","IBS":"0.40"}},
        "2029": {"tetoPercentual":"4.5","faixa":5,"limiteAliquotaEfetiva":"12.5","pesosExcedente":{"IRPJ":"29.38","CSLL":"30","CBS":"34.38","IBS":"6.25"}},
        "2030": {"tetoPercentual":"4","faixa":5,"limiteAliquotaEfetiva":"12.5","pesosExcedente":{"IRPJ":"27.65","CSLL":"28.24","CBS":"32.35","IBS":"11.76"}},
        "2031": {"tetoPercentual":"3.5","faixa":5,"limiteAliquotaEfetiva":"12.5","pesosExcedente":{"IRPJ":"26.11","CSLL":"26.67","CBS":"30.56","IBS":"16.67"}},
        "2032": {"tetoPercentual":"3","faixa":5,"limiteAliquotaEfetiva":"12.5","pesosExcedente":{"IRPJ":"24.74","CSLL":"25.26","CBS":"28.95","IBS":"21.05"}}
      }
    },
    "V": {
      "aliquotas": {
        "2027-2028": [["15.50","0"],["18.00","4500.00"],["19.50","9900.00"],["20.50","17100.00"],["23.00","62100.00"],["30.40","540000.00"]],
        "2029+": [["15.50","0"],["18.00","4500.00"],["19.50","9900.00"],["20.50","17100.00"],["23.00","62100.00"],["30.50","540000.00"]]
      },
      "partilha": {
        "2027-2028": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["25.00","15.00","16.96","28.85","14.00","0.19"],["23.00","15.00","16.96","27.85","17.00","0.19"],["24.00","15.00","17.95","23.85","19.00","0.20"],["21.00","15.00","18.94","23.85","21.00","0.21"],["23.00","12.50","16.96","23.85","23.50","0.19"],["35.10","15.54","19.78","29.58",null,null]]},
        "2029": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["25.00","15.00","17.15","28.85","12.60","1.40"],["23.00","15.00","17.15","27.85","15.30","1.70"],["24.00","15.00","18.15","23.85","17.10","1.90"],["21.00","15.00","19.15","23.85","18.90","2.10"],["23.00","12.50","17.15","23.85","21.15","2.35"],["35.00","15.50","20.00","29.50",null,null]]},
        "2030": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["25.00","15.00","17.15","28.85","11.20","2.80"],["23.00","15.00","17.15","27.85","13.60","3.40"],["24.00","15.00","18.15","23.85","15.20","3.80"],["21.00","15.00","19.15","23.85","16.80","4.20"],["23.00","12.50","17.15","23.85","18.80","4.70"],["35.00","15.50","20.00","29.50",null,null]]},
        "2031": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["25.00","15.00","17.15","28.85","9.80","4.20"],["23.00","15.00","17.15","27.85","11.90","5.10"],["24.00","15.00","18.15","23.85","13.30","5.70"],["21.00","15.00","19.15","23.85","14.70","6.30"],["23.00","12.50","17.15","23.85","16.45","7.05"],["35.00","15.50","20.00","29.50",null,null]]},
        "2032": {"colunas":["IRPJ","CSLL","CBS","CPP","ISS","IBS"],"faixas":[["25.00","15.00","17.15","28.85","8.40","5.60"],["23.00","15.00","17.15","27.85","10.20","6.80"],["24.00","15.00","18.15","23.85","11.40","7.60"],["21.00","15.00","19.15","23.85","12.60","8.40"],["23.00","12.50","17.15","23.85","14.10","9.40"],["35.00","15.50","20.00","29.50",null,null]]},
        "2033+": {"colunas":["IRPJ","CSLL","CBS","CPP","IBS"],"faixas":[["25.00","15.00","17.15","28.85","14.00"],["23.00","15.00","17.15","27.85","17.00"],["24.00","15.00","18.15","23.85","19.00"],["21.00","15.00","19.15","23.85","21.00"],["23.00","12.50","17.15","23.85","23.50"],["35.00","15.50","20.00","29.50",null]]}
      }
    }
  }
}
```
