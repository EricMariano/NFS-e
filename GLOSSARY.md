# Notas fiscais de serviço

Emissão de NFS-e e cálculo de IBS/CBS para pequenas empresas de serviço no Simples Nacional.

## Partes

**Prestador**:
A empresa cliente do produto, que presta o serviço e emite a nota.
_Avoid_: Emitente, usuário, cliente

**Tomador**:
Quem contrata o serviço e recebe a nota; pode estar no exterior.
_Avoid_: Cliente, destinatário, comprador

## Documentos

**DPS**:
Declaração de Prestação de Serviço: o XML que o prestador assina e envia; a Sefin Nacional a converte em NFS-e.
_Avoid_: Rascunho, pré-nota

**NFS-e**:
Nota fiscal de serviço eletrônica gerada pela Sefin Nacional a partir de uma DPS aceita.
_Avoid_: Nota, NF

**DANFSe**:
Representação em PDF de uma NFS-e; não tem valor jurídico próprio, o XML tem.
_Avoid_: PDF da nota, boleto

**Nota mensal (recorrência)**:
Contrato de um Prestador com um Tomador, com valor fixo e dia do mês, do qual o sistema emite uma nota por competência; há no máximo uma nota por recorrência e competência.
_Avoid_: Assinatura, nota automática

**Competência**:
Mês (AAAA-MM) a que a receita, a alíquota efetiva ou a nota se refere; define qual RBT12 e qual regra de alíquota valem.
_Avoid_: Período, data da nota

**Prévia de IBS/CBS**:
Cálculo de IBS e CBS feito na calculadora oficial antes ou durante a emissão, só para mostrar ao usuário; o valor que vale é o da NFS-e devolvida pela Sefin.
_Avoid_: Estimativa, simulação

**Outbox**:
Tabela do Postgres em que a API grava, na mesma transação da nota, o pedido de emissão; um publicador a lê e enfileira o job no BullMQ (ADR 0004).
_Avoid_: Fila (a fila é o BullMQ)

**Conferência da NFS-e (adoção)**:
Quando a Sefin diz que o Id da DPS já existe (E0014), o emissor consulta a nota, compara com a DPS montada (CNPJ do Prestador, documento do Tomador, valor, competência, cTribNac) e só a adota como sua se bater.
_Avoid_: Reaproveitamento, reprocessamento

**DPS_NUMERO_JA_USADO**:
Código devolvido pelo emissor (status `CONFLITO_NUMERACAO`) quando a nota achada pelo Id da DPS diverge da DPS montada: o número foi usado por outra operação, em geral por outro emissor na mesma série. A nota não é adotada nem gravada no bucket.

**Id da DPS**:
Identificador da DPS formado por município, CNPJ do Prestador, série e número; a emissão é idempotente por ele.
_Avoid_: Número da nota

## Tributação

**Alíquota efetiva do Simples**:
Percentual que a empresa do Simples paga num mês, derivado da receita bruta dos últimos 12 meses e do anexo; tem uma parcela para CBS e outra para IBS.
_Avoid_: Alíquota do DAS, taxa

**Alíquota nominal**:
Alíquota de referência de CBS ou IBS no regime regular, antes de reduções.
_Avoid_: Alíquota cheia, alíquota padrão

**RBT12**:
Receita bruta total dos 12 meses anteriores à competência; define a faixa do anexo e entra na alíquota efetiva.
_Avoid_: Faturamento anual

**Por dentro / por fora**:
Por dentro: IBS e CBS embutidos no DAS do Simples. Por fora: o Prestador opta pelo regime regular de IBS/CBS, recolhe os dois à parte e o Tomador B2B aproveita o crédito; o simulador compara os dois cenários.
_Avoid_: Com imposto / sem imposto

**`regApIBSCBSSN`**:
Campo da calculadora do Simples que diz como o IBS e a CBS são apurados: 1 = pelo Simples (por dentro); 3 = pelo regime regular (por fora, a calculadora do Simples não calcula nada); 2 = excesso de sublimite. Vem junto de `regApTribSN`, que diz onde ficam os tributos federais e o ISS.

**`pTotTribSN`**:
Percentual aproximado de tributos que a DPS do Simples exige; o sistema usa a alíquota efetiva do anexo da competência, com 2 casas (a confirmar com o contador, ver `PENDENCIAS.md`).

**Alíquota de referência**:
Alíquota de CBS ou IBS fixada por resolução do Senado, base da cobrança por fora a partir de 2027; enquanto não é fixada, o simulador usa o cálculo do TCU e rotula o valor como "ainda não fixada".
_Avoid_: Alíquota cheia

**Fator R**:
Razão entre folha de salários e receita bruta dos últimos 12 meses; a partir de 28%, serviços do Anexo V passam a ser tributados pelo Anexo III.

## Ambientes

**Produção restrita**:
Ambiente de testes da Sefin Nacional; as notas emitidas nele não têm valor fiscal.
_Avoid_: Homologação, sandbox

## Operação

**correlationId**:
Identificador de uma ação do usuário, repassado de ponta a ponta (web → API → worker → emissor) no header `X-Correlation-Id` e presente em todo log JSON; serve para achar todos os logs de uma nota.
_Avoid_: Request id, trace

**Certificado revogado**:
Certificado A1 que o emissor apagou depois de substituído por outro no mesmo Prestador (ou de o Prestador ser removido); deixa de existir no emissor e não pode mais assinar DPS.
_Avoid_: Certificado vencido (vencido é o que passou da validade)
