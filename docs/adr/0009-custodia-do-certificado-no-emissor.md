# Custódia do certificado A1 no emissor, cifrado com AES-256-GCM

O emissor guarda o certificado A1 (PKCS#12) de cada Prestador e a senha dele no schema `emissor` do Postgres, que tem Flyway próprio. Os dois campos são cifrados com AES-256-GCM antes de gravar, cada um com nonce aleatório de 96 bits, e a linha guarda a versão da chave usada. A chave mestra de 32 bytes vem de `EMISSOR_CHAVE_MESTRA` (Base64); sem ela o serviço não sobe. O AAD de cada campo é `id|versão da chave|campo`, então um blob copiado para outra linha não decifra. Só o emissor tem a chave mestra e só ele decifra; a API recebe de volta apenas metadados (id, CNPJ, titular, série, validade).

`POST /certificados` (multipart: `arquivo`, `senha`, `cnpj`) abre o PKCS#12, extrai o CNPJ do SAN `otherName` ICP-Brasil (OID 2.16.76.1.3.3), com o CN como alternativa, e recusa CNPJ diferente do esperado, certificado vencido ou ainda não válido, senha incorreta e arquivo sem chave privada. `GET /certificados/{id}` devolve só metadados. As duas rotas exigem o header `X-Emissor-Token` igual a `EMISSOR_TOKEN` (comparação em tempo constante); sem o token configurado o serviço não sobe. Erros têm mensagem fixa por código: senha, conteúdo do arquivo e mensagens de exceção do JDK nunca entram em resposta nem em log.

## Considered Options

- Cofre externo (KMS, Vault, HSM): melhor isolamento da chave, mas custo e dependência antes de validar o produto. A chave mestra em variável de ambiente é o ponto fraco assumido; migrar para KMS com envelope encryption mantém o formato da tabela (a coluna de versão da chave existe para isso).
- Guardar a senha fora do banco e pedi-la a cada emissão: inviável para nota recorrente automática.
- Cifrar na API: a API passaria a ver o certificado, contra o ADR 0003.

## Consequences

- Quem tiver o banco e `EMISSOR_CHAVE_MESTRA` obtém todos os certificados: a chave não vai para o repositório, nem para a mesma máquina do backup do banco.
- Rotação: gravar a nova chave com outra `EMISSOR_CHAVE_VERSAO` exige recifrar as linhas antigas; hoje o emissor tem uma chave só e não implementa a rotação.
- O emissor abre o certificado em memória (`CertificadoService.abrir`) para assinar e para o mTLS; chave e senha existem decifradas só durante a chamada.
- O token único entre API e emissor autentica o serviço, não o Prestador; a API continua responsável por checar a conta dona do certificado.
- Testes de integração rodam num schema exclusivo por execução, no Postgres do compose.

## Revisão de 2026-12-09 (F7.2)

- O limite de upload do certificado caiu de 256 KB para 64 KB: um PKCS#12 de A1 tem poucos KB, e 64 KB ainda cobre cadeias longas. O teto vale no emissor (`spring.servlet.multipart.max-file-size: 64KB`, `max-request-size: 100KB`) e na API, que recusa antes com 413 e não repassa o arquivo; o nginx da web limita o corpo a 256 KB.
- Ao substituir o certificado de um Prestador, a API manda o emissor apagar o anterior (revogação), para não ficar certificado antigo guardado sem uso.
