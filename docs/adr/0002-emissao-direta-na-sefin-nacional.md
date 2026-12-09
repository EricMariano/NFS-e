# Emissão direta na Sefin Nacional, sem gateway

A NFS-e é emitida pelo próprio produto: a DPS é montada, assinada com o certificado A1 do prestador e enviada à Sefin Nacional com mTLS. Não contratamos gateway (Focus NFe, Nuvem Fiscal, PlugNotas) nesta fase, para não ter custo por nota nem dependência de terceiro no fluxo principal.

## Consequences

O produto guarda o certificado A1 de cada cliente, o que torna a custódia desse certificado o maior risco de segurança do sistema (ver ADR 0003). Quando NF-e e NFC-e entrarem, a decisão de gateway deve ser revista para esses documentos.
