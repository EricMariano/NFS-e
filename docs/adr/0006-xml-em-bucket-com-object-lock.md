# XML das notas em bucket com Object Lock

O XML de cada NFS-e emitida fica num bucket compatível com S3, com versionamento e Object Lock em modo compliance por 6 anos (os 5 da obrigação mais margem), replicado para outra região ou provedor. O Postgres guarda só a chave do objeto e o SHA-256, conferido em toda leitura. O emissor tem permissão de gravar, não de apagar; o frontend recebe URLs pré-assinadas de curta duração.

## Consequences

- Localmente o S3 é o Versity Gateway, que implementa Object Lock e versionamento; as imagens comunitárias do MinIO saíram do Docker Hub.
- Compliance é irreversível: desenvolvimento e produção restrita usam buckets separados em modo governance.
- Ordem de gravação: objeto primeiro, linha no banco depois; objeto órfão é inofensivo, linha sem objeto não pode existir.
