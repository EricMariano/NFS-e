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

## Tributação

**Alíquota efetiva do Simples**:
Percentual que a empresa do Simples paga num mês, derivado da receita bruta dos últimos 12 meses e do anexo; tem uma parcela para CBS e outra para IBS.
_Avoid_: Alíquota do DAS, taxa

**Alíquota nominal**:
Alíquota de referência de CBS ou IBS no regime regular, antes de reduções.
_Avoid_: Alíquota cheia, alíquota padrão

**Fator R**:
Razão entre folha de salários e receita bruta dos últimos 12 meses; a partir de 28%, serviços do Anexo V passam a ser tributados pelo Anexo III.

## Ambientes

**Produção restrita**:
Ambiente de testes da Sefin Nacional; as notas emitidas nele não têm valor fiscal.
_Avoid_: Homologação, sandbox
