# Micro-SaaS de notas fiscais: segmentos e estratégia

9/12/2026 · Eric

## Resumo

O produto deve começar por PJs de TI no Simples Nacional, que só precisam de NFS-e e têm uma decisão tributária real a tomar em 2027. Depois entram MEIs de serviço, docerias e lojas, com a emissão disparada automaticamente pelo pagamento.

Três fatos mudam o desenho original, que mirava "MEIs de TI":

- Desenvolvedores e consultores de TI não podem ser MEI.
- Para o MEI, o imposto não muda em 2027; a mudança é a obrigação de emitir nota em toda venda.
- Roupas, doces e e-commerce vendem mercadoria, o que exige NF-e, NFC-e ou NFF, uma infraestrutura diferente da NFS-e Nacional.

## O público de TI é ME no Simples, não MEI

Desenvolvimento de software, programação e consultoria em TI ficam fora da lista de ocupações permitidas ao MEI ([Contabilidade.com](https://contabilidade.com/blog/desenvolvedor-pode-ser-mei-em-2026-veja-como-abrir-cnpj-escolher-o-cnae-ideal-e-pagar-menos-impostos/)). Na área, só quatro CNAEs são aceitos, todos de comércio ou manutenção de equipamentos ([Contabilizei](https://www.contabilizei.com.br/contabilidade-online/profissional-de-ti-pode-ser-mei/)).

Devs e consultores, portanto, são ME no Simples Nacional, no Anexo III ou V conforme o Fator R. É esse público que tem a dúvida de 2027: continuar no Simples com IBS/CBS embutidos no DAS ou recolher IBS/CBS por fora para dar crédito ao cliente B2B. O simulador de cenários funciona para ele.

**Consultores de TI** são um subgrupo à parte. Trabalham com contratos mensais ou por hora, quase sempre para empresas, e muitas vezes atendem clientes no exterior. A nota recorrente, o crédito para o cliente B2B e a nota de exportação de serviço pesam mais para eles do que para o dev que vende projetos fechados.

**Profissionais de TI que abriram MEI com CNAE inadequado** formam outro público. Eles correm o risco de desenquadramento e precisam migrar para ME. O produto pode oferecer um diagnóstico do CNAE, a simulação Anexo III × V pelo Fator R e o encaminhamento a um contador parceiro, sem fazer o trabalho contábil.

## MEI: a dor de 2027 é a nota em toda venda

O MEI fica dispensado de destacar IBS e CBS e não pode optar pelo regime regular ([Valor Final](https://valorfinal.com.br/guia/reforma-tributaria-mei)). Com o DAS fixo, um simulador de alíquota pouco ajuda esse público.

A partir de 1º de janeiro de 2027, o MEI tem que emitir documento fiscal em todas as vendas, inclusive para pessoa física ([Seu Dinheiro](https://www.seudinheiro.com/2026/seu-negocio/como-a-reforma-tributaria-vai-afetar-o-mei-cbcb/)). Uma doceira com 30 encomendas por dia pelo WhatsApp passa a emitir 30 notas por dia.

O limite anual sobe de R$ 81 mil para R$ 110 mil em 2027, segundo o [Ministério do Empreendedorismo](https://www.gov.br/memp/pt-br/teto-do-mei), e para R$ 140 mil em 2028 pelo texto aprovado na Câmara ([Fenacon](https://fenacon.org.br/noticias/camara-aprova-aumento-do-limite-de-faturamento-do-mei-e-perdao-de-dividas/)). Acompanhar o faturamento contra esse limite é uma feature útil.

- [ ] Confirmar sanção e regulamentação do novo limite antes de usá-lo no produto

## Mercadoria exige outra infraestrutura de nota

Lojas de roupa, docerias e e-commerces vendem mercadoria. Isso exige NF-e ou NFC-e, que passam pela SEFAZ de cada estado e pedem inscrição estadual, NCM, CFOP e CSOSN. É uma infraestrutura bem diferente da NFS-e Nacional.

Para o MEI que vende produto, a regulamentação prevê o uso preferencial da Nota Fiscal Fácil (NFF), que é gratuita ([Seu Dinheiro](https://www.seudinheiro.com/2026/seu-negocio/como-a-reforma-tributaria-vai-afetar-o-mei-cbcb/)). Com o emissor nacional de NFS-e também gratuito, o produto vai concorrer com ferramentas do governo. Por isso ele precisa ganhar em conveniência, não no ato de emitir.

A calculadora oficial do Simples Nacional já cobre NFS-e, NF-e e NFC-e, então o cálculo não é o gargalo ([análise dos repositórios](https://www.robertodiasduarte.com.br/?p=117421)). A integração com as SEFAZes deve ser terceirizada a um gateway (Focus NFe, Nuvem Fiscal, PlugNotas) em vez de feita à mão.

## Ideia central: a nota sai sozinha quando o pagamento entra

O produto não é um emissor de notas. É um fluxo em que o cliente só recebe o pagamento e a nota acontece:

1. **Gatilho:** um Pix caiu, um pedido foi pago na Nuvemshop ou no Mercado Livre, ou chegou o dia do contrato mensal.
2. **Regras:** o sistema escolhe o documento certo (NFS-e, NFC-e, NF-e ou NFF) e calcula os tributos com a calculadora oficial.
3. **Entrega:** a nota é emitida e o PDF vai para o comprador pelo WhatsApp.

O webhook de Pix depende do banco ou PSP de cada cliente (Mercado Pago, Inter, Asaas, Efí). Começar com um ou dois PSPs já cobre boa parte do público.

**Onboarding multimodal com LLM.** A doceira manda a foto do cardápio, ou a loja manda a planilha de produtos. O modelo extrai os itens e sugere NCM ou NBS e a classificação tributária. O usuário confirma uma vez e, daí em diante, a emissão é determinística, sem LLM no caminho.

## Segmentos

Cada segmento tem um regime, um documento fiscal e uma feature que o convence a pagar.

| Segmento | Regime típico | Documento | Dor principal | Feature-gancho |
| --- | --- | --- | --- | --- |
| Dev de software | ME no Simples | NFS-e | Fator R, cliente B2B querendo crédito | Simulador Simples × IBS/CBS por fora |
| Consultor de TI | ME no Simples | NFS-e | Contratos recorrentes, clientes B2B e no exterior | Nota mensal automática, nota de exportação de serviço |
| TI em MEI com CNAE inadequado | MEI (migrando para ME) | NFS-e | Risco de desenquadramento | Diagnóstico do CNAE, simulação Anexo III × V, contador parceiro |
| MEI de serviço | MEI | NFS-e | Nota em toda venda a partir de 2027 | Nota pelo WhatsApp, alerta de limite |
| Doceria independente | MEI ou ME | NFF ou NFC-e; NF-e para PJ | Muitas vendas pequenas por dia | Nota automática quando o Pix cai |
| Loja de roupa pequena | ME no Simples | NFC-e, NF-e | Catálogo grande, trocas e devoluções | Cadastro por planilha ou foto, nota de devolução |
| E-commerce | ME no Simples | NF-e | Volume, integração | Conector com a plataforma, nota quando o pagamento é aprovado |

## Ordem de entrada

A sequência vai do segmento mais simples de integrar e com ticket mais alto para o mais concorrido.

1. **PJ de TI (devs e consultores).** Só NFS-e, uma integração nacional, ticket mais alto e simulador com valor real. É o mercado mais rápido de validar.
2. **Migração MEI → ME para profissionais de TI.** Usa a mesma stack e o mesmo simulador; serve de porta de entrada para o segmento 1.
3. **MEI de serviço.** Mesma stack de NFS-e, com foco em emissão pelo WhatsApp e alerta de limite no lugar da simulação.
4. **Docerias e lojas.** NF-e e NFC-e via gateway; o diferencial é o gatilho por Pix, não a emissão.
5. **E-commerce.** Bling, Tiny e similares já dominam; entrar só com um diferencial claro.

## Fontes

- [Profissional de TI pode ser MEI? (Contabilizei)](https://www.contabilizei.com.br/contabilidade-online/profissional-de-ti-pode-ser-mei/)
- [Desenvolvedor pode ser MEI em 2026? (Contabilidade.com)](https://contabilidade.com/blog/desenvolvedor-pode-ser-mei-em-2026-veja-como-abrir-cnpj-escolher-o-cnae-ideal-e-pagar-menos-impostos/)
- [Reforma tributária para MEI (Valor Final)](https://valorfinal.com.br/guia/reforma-tributaria-mei)
- [Como a reforma tributária vai afetar o MEI (Seu Dinheiro)](https://www.seudinheiro.com/2026/seu-negocio/como-a-reforma-tributaria-vai-afetar-o-mei-cbcb/)
- [Teto do MEI (Ministério do Empreendedorismo)](https://www.gov.br/memp/pt-br/teto-do-mei)
- [Câmara aprova aumento do limite do MEI (Fenacon)](https://fenacon.org.br/noticias/camara-aprova-aumento-do-limite-de-faturamento-do-mei-e-perdao-de-dividas/)
- [Leitura dos repositórios da calculadora RTC (Roberto Dias Duarte)](https://www.robertodiasduarte.com.br/?p=117421)
- [Calculadora RTC Simples Nacional (GitHub da Receita Federal)](https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional)

Os dados vêm de buscas feitas em 9/12/2026. Vale reabrir as páginas antes de decisões de produto.
