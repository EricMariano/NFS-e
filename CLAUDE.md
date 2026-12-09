# Micro-SaaS de NFS-e com simulador de IBS/CBS

Visão de produto, segmentos e ordem de entrada: `docs/produto.md`. Leia antes de propor features.
Decisões de arquitetura: `docs/adr/`. Vocabulário do domínio: `GLOSSARY.md`.

## Escopo do MVP (segmento 1: PJ de TI no Simples Nacional)

Dentro:
- Cadastro do prestador: CNPJ, regime (Simples), anexo, upload do certificado A1.
- Cálculo da alíquota efetiva do Simples a partir da RBT12 e da folha, com conferência contra o extrato do DAS (ADR 0001).
- Cadastro de serviços com NBS e cClassTrib escolhidos e confirmados pelo usuário.
- Cadastro de tomadores (clientes PJ, incluindo exterior).
- Emissão de NFS-e Nacional direto na Sefin (DPS → Sefin Nacional), começando pela produção restrita (ADR 0002).
- Geração do DANFSe (PDF) a partir do XML da NFS-e.
- Nota recorrente mensal para contratos fixos.
- Simulador: Simples "por dentro" × IBS/CBS "por fora", e 2026 × 2027.

Fora (fases seguintes): NF-e/NFC-e/NFF, webhook de Pix, canal WhatsApp, classificador com LLM, grafo de conhecimento, migração MEI → ME.

## Arquitetura

```
apps/web               React + Vite (SPA). Sem Next.js (ADR 0005).
apps/api               NestJS: API HTTP e worker BullMQ (processos separados).
services/emissor       Java 25 + Spring Boot: monta, assina e transmite a DPS (ADR 0003).
services/calculadoras  Imagens das calculadoras da Receita, fixadas por commit.
services/danfse        Imagem do gerador de DANFSe da Receita, fixada por commit.
compose.yaml           Postgres, Redis, S3 local (Versity Gateway) e os serviços acima.
```

- Apps só conversam por HTTP. Nenhum import entre pastas de apps (ADR 0005).
- Fila: BullMQ + Redis, alimentada por outbox transacional no Postgres (ADR 0004).
- XML das notas: bucket S3 com Object Lock; o Postgres guarda chave e SHA-256 (ADR 0006).
- Sidecars da Receita, chamados por HTTP:
  - `calculadora-rtc-regime-regular` (Java 25) — porta 8080 no container, 8081 no host — https://github.com/ReceitaFederal/calculadora-rtc-regime-regular
  - `calculadora-rtc-simples-nacional` (Java 25) — porta 8082 — https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional
  - `calculadora-rtc-gerador-danfse` (Go) — porta 8080 no container, 8083 no host — https://github.com/ReceitaFederal/calculadora-rtc-gerador-danfse
- As duas calculadoras leem o mesmo banco SQLite, gerado pelos scripts Flyway do repositório do regime regular. Os commits das duas são fixados em par em `services/calculadoras/Dockerfile`.
- NFS-e na calculadora do Simples: só pelo endpoint `POST /api/calculadora/observabilidade/simples-nacional/nao-assistido`, com `tpDoc` 91, `opSimpNac`/`regApIBSCBSSN`/`regApTribSN`, um único item e `aliquotasEfetivas` informadas. MEI (`opSimpNac` 2) está fora do escopo da calculadora (VSN-019).
- Emissão: DPS em XML assinada com o certificado A1 do prestador e enviada à Sefin Nacional com mTLS. Siga o manual de API do Emissor Público Nacional e o leiaute vigente (NT 009/2026) em https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica

## Regras do projeto

- Nenhum LLM calcula tributo. Todo valor de CBS, IBS e base de cálculo vem da calculadora oficial. Única exceção: a alíquota efetiva do Simples, calculada por código determinístico e testado (ADR 0001).
- Certificado A1 e senha: sempre criptografados em repouso, nunca em log, nunca no repositório. Só o emissor decifra.
- Desenvolvimento e testes usam só a produção restrita. Emitir em produção exige ação explícita do usuário.
- Emissão idempotente pelo identificador da DPS; reprocessar nunca gera nota duplicada.
- Valores monetários em inteiros (centavos) ou Decimal, nunca float.
- Guardar o XML de cada nota emitida (obrigação de 5 anos).
- Fixar a versão das calculadoras e checar `GET /versao/status` no CI para detectar tabelas desatualizadas. Use `dbAtualizada` nas duas; `aplicacaoAtualizada` só vale no regime regular (no Simples ela compara com a versão online do regime regular e sempre dá `false`).
