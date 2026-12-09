# Pendências do usuário

Coisas que só você pode fazer: decisões, acessos, certificados e conferências com contador. O plano das tasks está em `docs/plano/fases.md`. Cada item diz por que é necessário e como fazer. Marque `[x]` quando concluir.

## Acessos e infraestrutura

- [ ] **Criar o repositório remoto no GitHub e fazer o push**
  O repositório não tem remoto, então o CI (task F0.6) não roda.
  Como: crie um repositório privado, depois `git remote add origin <url>` e `git push -u origin main`.

## Emissão na produção restrita

- [ ] **Ter um certificado A1 (e-CNPJ) para testar na produção restrita**
  A emissão real (F7.3) exige um certificado ICP-Brasil do CNPJ que vai emitir. Os testes automáticos usam certificados falsos e não precisam dele.
  Como: use o A1 da sua empresa (arquivo `.pfx` + senha). Guarde fora do repositório; o `.gitignore` já bloqueia `*.pfx` e `*.p12`.

- [ ] **Confirmar que o CNPJ tem acesso à produção restrita do Emissor Nacional**
  Sem isso a Sefin rejeita a DPS mesmo com o certificado certo.
  Como: entre no Emissor Nacional (https://www.nfse.gov.br/EmissorNacional) com o certificado e veja se o município do seu CNPJ aderiu à NFS-e Nacional.

## Tributário (conferir com contador)

- [ ] **Validar NBS, cTribNac e cClassTrib dos serviços de TI**
  O sistema exige que o usuário confirme a classificação de cada serviço; os valores do exemplo (NBS 1.1502.20.00, cClassTrib 000001, atividade 09) precisam do aval de um contador antes de uso real.
