# Fila com BullMQ e Redis, alimentada por outbox transacional

Jobs (emissão, nota recorrente mensal) usam BullMQ sobre Redis, só no lado TypeScript. Para não perder nem duplicar trabalho entre o Postgres e o Redis, a API grava a nota e uma linha de `outbox` na mesma transação; um publicador lê o outbox e enfileira o job com o identificador da DPS como `jobId`. O Redis roda com `appendonly yes` e `maxmemory-policy noeviction`.

## Considered Options

- pg-boss / Graphile Worker (fila no Postgres): descartado para não disputar conexões e escrita com o banco principal.
- RabbitMQ: agendamento só com plugin e menos ergonômico em Node.
- Temporal: garantia mais forte, mas pesado de operar para o tamanho atual. Rever se os fluxos de emissão crescerem em etapas.
