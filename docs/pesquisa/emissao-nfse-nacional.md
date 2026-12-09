# Emissão de NFS-e na Sefin Nacional (DPS → NFS-e)

Pesquisa da task F1.1, feita em 9/12/2026. Referência única para F1.3 (montagem da DPS), F1.4 (assinatura), F1.5 (cliente mTLS) e F1.6 (emissão idempotente). Escopo: Prestador optante do Simples Nacional (ME/EPP, `opSimpNac` 3) prestando serviço de TI a Tomador PJ nacional e a Tomador no exterior.

Convenção de confiança usada abaixo:
- **[PRIMÁRIA]**: confirmado em documento oficial do gov.br/nfse (link na seção Fontes).
- **[SECUNDÁRIA]**: só aparece em projetos de terceiros (GitHub, fóruns). Tratar como hipótese e validar no primeiro envio à produção restrita.
- **[NÃO CONFIRMADO]**: não achei fonte. Vira pendência.

## 1. Resumo para quem vai implementar

1. Versão vigente do leiaute: **1.02** (XSD de 8/12/2026, idêntico byte a byte nos pacotes "Documentação Atual v1.02" e "Produção Restrita 20261208"). XSDs em `services/emissor/src/main/resources/xsd/1.02/`; ponto de entrada `DPS_v1.02.xsd`, namespace `http://www.sped.fazenda.gov.br/nfse`.
2. Envio: `POST /nfse` na Sefin Nacional, síncrono, mTLS. Corpo JSON com o XML da DPS assinado, em GZip + Base64. Devolve a NFS-e (XML) ou lista de erros.
3. A DPS é assinada (XMLDSig enveloped) sobre o elemento `infDPS`, referenciado pelo atributo `Id` de 45 posições (`DPS` + 42 dígitos).
4. **A DPS não leva valores de IBS/CBS.** Leva só a classificação (`CST`, `cClassTrib`, e `cIndOp` quando há tributação). A Sefin integra com a calculadora oficial, gera os valores e os grava na NFS-e (`infNFSe/IBSCBS`). Ver seção 7.
5. Duas divergências a acompanhar (seção 10): os campos do Simples para IBS/CBS descritos na NT 009 (`regApIBSCBSSN`, `cAtvSN`, `vReceitaBrutaSN`, `gTribSN`) **não existem no XSD 1.02**; e o formato exato do JSON e o algoritmo de assinatura só estão em fonte primária antiga (manual de 2025) ou secundária.

## 2. Ambientes e endereços

Fonte: [APIs - Prod. Restrita e Produção](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/apis-prod-restrita-e-producao) [PRIMÁRIA]. Os Swagger exigem certificado de cliente (mTLS): sem ele todos respondem 403, então não consegui ler o contrato OpenAPI.

| Sistema | Produção restrita | Produção |
|---|---|---|
| Sefin Nacional (documentação Swagger) | `https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional/docs/index` | Ambiente 1 (v1.01): `https://sefin.nfse.gov.br/SefinNacional/docs/index`. Ambiente 2 (v1.02): `https://sefin.nfse.gov.br/v2/docs/index` |
| ADN (contribuintes) | `https://adn.producaorestrita.nfse.gov.br/contribuintes/docs/index.html` | `https://adn.nfse.gov.br/contribuintes/docs/index.html` (v1.01) e `https://adn.nfse.gov.br/v2/docs/index.html` (v1.02) |
| ADN parâmetros municipais | `https://adn.producaorestrita.nfse.gov.br/parametrizacao/docs/index.html` | `https://adn.nfse.gov.br/parametrizacao/docs/index.html` |

Pontos a saber:

- **URL base da API de produção restrita: não confirmada.** A página oficial só lista a URL da documentação (`.../API/SefinNacional/docs/index`). A base da API é provavelmente `https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional`, mas projetos de terceiros usam `https://sefin.producaorestrita.nfse.gov.br/SefinNacional` [SECUNDÁRIA]. Sondei sem certificado: os dois prefixos respondem 403 (protegidos por mTLS), enquanto a raiz sem prefixo dá 404, então não dá para escolher só por sondagem. **F1.5: a base deve ser configuração (`EMISSOR_SEFIN_URL`), sem default hardcoded, e o primeiro teste real decide.** Pendência para o usuário (seção 11).
- Em 8/12/2026 funcionam em paralelo dois ambientes de produção (v1.01 e v1.02). A produção restrita está na v1.02 (Release 3 da NT 009 implantado em 7/12/2026), conforme [Atualizações e Implantações](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/atualizacoes-e-implantacoes). Usamos 1.02. Para produção, a URL `https://sefin.nfse.gov.br/v2` é a do leiaute 1.02; não usar sem a trava `EMISSOR_AMBIENTE=producao` + `EMISSOR_CONFIRMA_PRODUCAO=sim`.
- `tpAmb` na DPS: `1` = Produção, `2` = Homologação (produção restrita). A Sefin rejeita se divergir do ambiente que recebeu (E0006).
- O DANFSe do ADN (API v1.0) foi desativado em 3/8/2026 (Atualizações e Implantações). Não afeta o emissor; o DANFSe vem do sidecar (F4.4).

## 3. Endpoints da Sefin Nacional

Fonte: [Manual de Contribuintes – Emissor Público API v1.0](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/manual-contribuintes-emissor-publico-api-snnfse-v1.0-20250317.pdf) e [Manual de Municípios – Emissor Público API v1.2](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita/prod-res-manual-municipios-emissor-publico-api-snnfse-v1-2-20261123.pdf) [PRIMÁRIA para métodos e caminhos].

| Método e caminho | Uso | Observação |
|---|---|---|
| `POST /nfse` | Envia a DPS; processamento **síncrono**: devolve a NFS-e gerada ou os erros de rejeição | Se a DPS traz `subst` (chave de NFS-e a substituir), gera também o evento de cancelamento por substituição |
| `GET /nfse/{chaveAcesso}` | Consulta a NFS-e pela chave de acesso (50 posições) | |
| `GET /dps/{id}` | Recupera a **chave de acesso** da NFS-e a partir do identificador da DPS | Só funciona se o certificado da conexão for de um ator da nota (Prestador, Tomador ou Intermediário); senão nega |
| `HEAD /dps/{id}` | Informa se a NFS-e foi gerada a partir da DPS | Qualquer certificado válido; não devolve chave |
| `POST /nfse/{chaveAcesso}/eventos` | Pedido de registro de evento (cancelamento etc.) | Fora do MVP; leiaute em `pedRegEvento_v1.02.xsd` |
| `GET /nfse/{chaveAcesso}/eventos[/{tipoEvento}[/{numSeqEvento}]]` | Consulta eventos | Fora do MVP |
| `GET /parametros_municipais/...` (manual v1.0) / `GET /parametrizacao/{codigoMunicipio}/...` (manual v1.2, no ADN) | Parâmetros do convênio, alíquotas, retenções do município | Não obrigatório para emitir |

Para F1.6 (idempotência pelo Id da DPS): consultar com `HEAD /dps/{id}` (existe?) e depois `GET /dps/{id}` (chave) e `GET /nfse/{chave}` (XML). **O formato de `{id}` não está definido nos manuais**: o texto diz "Código IBGE do município emissor (7), tipo de inscrição (1), inscrição federal (14), série (5), número (15)", isto é, os 42 dígitos, sem o literal `DPS`. Não sei se a API aceita com ou sem `DPS` [NÃO CONFIRMADO]. F1.5 deve tentar primeiro os 42 dígitos e, se der 404/400, o Id completo de 45 posições.

### 3.1 Corpo e resposta de `POST /nfse`

O que é [PRIMÁRIA]: as mensagens são JSON; os XML trafegados em requisição e resposta vão **compactados em GZip com representação Base64** ([Manual Integrado do Sistema Nacional NFS-e v1.00.02](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/leiaute-e-esquemas-antigos/manualintegradosnnfse_v1-00-02-producao.pdf), seção 6.1.1.c e 6.1.2). Os erros de recepção citam "falha na decodificação da base 64" (E1225) e "estrutura descompactada mal formada" (E1226).

O que é [SECUNDÁRIA] (vários projetos de terceiros concordam; nenhum manual oficial que consegui ler traz o JSON):

```json
// requisição
{ "dpsXmlGZipB64": "<base64( gzip( bytes UTF-8 do XML assinado ) )>" }

// resposta de sucesso (HTTP 201 segundo terceiros)
{ "tipoAmbiente": 2, "idDps": "DPS...", "chaveAcesso": "<50 posições>",
  "nfseXmlGZipB64": "<base64( gzip( XML da NFS-e ) )>", "alertas": [] }

// resposta de rejeição (HTTP 400 segundo terceiros)
{ "erros": [ { "codigo": "E0014", "descricao": "...", "complemento": "..." } ] }
```

Cuidados para F1.5:
- Só `dpsXmlGZipB64` e `nfseXmlGZipB64` têm nome consistente entre as fontes de terceiros. Os demais nomes e a caixa das letras não estão confirmados: o manual oficial do ADN usa `Erros`/`Alertas` com `Codigo`/`Descricao` em maiúscula inicial. **Desserializar sem diferenciar maiúsculas/minúsculas e ignorar campos desconhecidos.**
- HTTP 201/400/409 vêm de terceiros. Tratar por faixa (2xx = gerada; 4xx com lista de erros = rejeição) e pelo código `Exxxx`, não só pelo status. Duplicidade de DPS é o código E0014 (seção 9).
- Cabeçalhos: `Content-Type: application/json`. Nada mais confirmado.
- Gravar no bucket (ADR 0006) o XML **já descompactado** da NFS-e e guardar o SHA-256 dele.

### 3.2 Formato do XML enviado

[PRIMÁRIA] (Manual Integrado, 6.1.1): UTF-8, uma única declaração `<?xml version="1.0" encoding="UTF-8"?>`; namespace padrão no elemento raiz (`<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02">`); **sem prefixo de namespace** (rejeição E1228); namespace da assinatura declarado no próprio `<Signature xmlns="http://www.w3.org/2000/09/xmldsig#">`. Boas práticas do manual: sem comentários, sem `annotation`, sem quebras de linha/tabs/espaços entre tags, sem espaços nas pontas de campos, sem zeros à esquerda em campos numéricos (exceto onde o leiaute pede, como `CEP` e os códigos de 6 dígitos). Gerar o XML já "compacto" e **assinar depois de serializado**; reformatar depois de assinar invalida a assinatura.

Decimais: ponto como separador, sem separador de milhar, padrão `TSDec15V2`: `0`, `0.dd` ou `[1-9][0-9]{0,14}(\.dd)?` (no máximo 2 casas; `10000` e `10000.00` valem; `0.5` não). Percentuais: `TSDec2V2` (até 99.99), `TSDec3V2`, `TSDec1V2`. Datas: `dCompet` `AAAA-MM-DD`; `dhEmi` `AAAA-MM-DDThh:mm:ss-03:00` (fuso obrigatório, de -11:00 a +12:00).

## 4. Identificador da DPS (`infDPS/@Id`) e chave de acesso

[PRIMÁRIA] Anexo I v1.02 (aba "LEIAUTE DPS_NFS-e 1.02", campo `infDPS/id`) e XSD `TSIdDPS`.

`Id` = literal `DPS` + 42 dígitos, 45 posições, pattern `DPS[0-9]{7}(1[0-9]{14}|2[0-9A-Z]{14})[0-9]{20}`:

| Parte | Posições | Origem |
|---|---|---|
| `DPS` | 3 | literal |
| Código IBGE do município emissor | 7 | `cLocEmi` |
| Tipo de inscrição federal | 1 | `1` = CPF, `2` = CNPJ (do emitente da DPS) |
| Inscrição federal | 14 | CNPJ (pode ser alfanumérico maiúsculo); CPF completado com `000` à esquerda |
| Série da DPS | 5 | `serie`, zeros à esquerda |
| Número da DPS | 15 | `nDPS`, zeros à esquerda |

Exemplo (CNPJ 12345678000195, município 3550308, série 1, número 1; é o `Id` da amostra validada contra o XSD):

```
DPS355030821234567800019500001000000000000001
   |------||-----------||---||-------------|
   3550308 2 12345678000195 00001 000000000000001
```

Nos elementos, `serie` e `nDPS` vão **sem zeros à esquerda** (`<serie>1</serie><nDPS>1</nDPS>`); só no `Id` vão preenchidos. `serie`: `[0-9]{1,4}|[0-8][0-9]{4}`; faixas: 0 a 49999 emissão com aplicativo próprio (nosso caso), 50000 a 69999 emissor móvel, 70000 a 79999 emissor web, 80000 a 89999 transcrição manual. `nDPS`: `[1-9][0-9]{0,14}`.

Unicidade: o conjunto (série, número, município emissor, CNPJ/CPF) não pode repetir em NFS-e já gerada; senão a Sefin rejeita com **E0014**. Isso é a base da idempotência da F1.6: o Id é determinístico, então reenviar a mesma DPS ou gera a mesma nota ou dá E0014 e o emissor consulta por Id.

A regra `Id` vs concatenação dos campos é validada (E0004): o `Id` tem de bater com `cLocEmi`, tipo e número do CNPJ do `prest`, `serie` e `nDPS`.

**Chave de acesso da NFS-e**: 50 posições; o `Id` da NFS-e (`infNFSe/@Id`) tem 53 = `NFS` + chave. Composição (NT 009, item 2.17): código do município (7) + ambiente gerador (1) + tipo de inscrição (1) + inscrição federal (14) + número da NFS-e (13) + AAMM de emissão (4) + série da DPS (5) + código alfanumérico aleatório (4) + DV módulo 11 (1).

## 5. Assinatura XMLDSig

### 5.1 Regras [PRIMÁRIA, mas de documento antigo]

Fonte: Manual Integrado v1.00.02, seção 6.1.4 (pasta "leiaute e esquemas antigos"; é o único documento oficial que descreve o perfil da assinatura; os manuais atuais não repetem). O leiaute 1.02 mantém o grupo `Signature` e o XSD `xmldsig-core-schema.xsd` é o padrão W3C sem restrição de algoritmos. Regras de negócio atuais confirmam a exigência (E0714 a E0717).

- Assinatura obrigatória quando a DPS vai à API (E0717). Elemento `<Signature>` é **filho de `<DPS>`, depois de `<infDPS>`** (XSD `TCDPS`: sequência `infDPS`, `ds:Signature`).
- **Elemento assinado**: `infDPS`, identificado pelo atributo `Id`. `Reference URI="#<Id da infDPS>"`, por exemplo `URI="#DPS355030821234567800019500001000000000000001"`. (O exemplo do manual antigo traz `#ID ID3106...`, evidente erro de digitação; vale `#` + valor exato do `Id`.)
- Padrão: XML Digital Signature, formato Enveloped.
- Canonicalização de `SignedInfo`: `http://www.w3.org/TR/2001/REC-xml-c14n-20010315` (C14N 1.0 inclusivo, sem comentários).
- `SignatureMethod`: `http://www.w3.org/2000/09/xmldsig#rsa-sha1`.
- `Reference/Transforms` (exatamente 2, nesta ordem): `http://www.w3.org/2000/09/xmldsig#enveloped-signature` e `http://www.w3.org/TR/2001/REC-xml-c14n-20010315`.
- `DigestMethod`: `http://www.w3.org/2000/09/xmldsig#sha1`; `DigestValue` em Base64.
- `KeyInfo/X509Data/X509Certificate`: só o certificado do emitente, em Base64 ("EndCertOnly"). **Não incluir** `X509SubjectName`, `X509IssuerSerial`, `X509IssuerName`, `X509SerialNumber`, `X509SKI`; evitar `KeyValue`/`RSAKeyValue`.
- Certificado: ICP-Brasil, A1 ou A3, com CNPJ (OID 2.16.76.1.3.3) ou CPF (2.16.76.1.3.1) no `otherName`; `KeyUsage` com Assinatura Digital e Não Repúdio; versão X.509 v3; não pode ser certificado de AC (E0716).
- Quem assina: o certificado do emitente da DPS (CNPJ base igual ao do emitente vale: matriz assina por filial e vice-versa); alternativas por procuração ou representante legal (regra de E0717/RN 653). Para o MVP: o certificado A1 do próprio Prestador.

Exemplo de estrutura (manual, adaptado ao Id de 45 posições):

```xml
<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02">
  <infDPS Id="DPS355030821234567800019500001000000000000001"> ... </infDPS>
  <Signature xmlns="http://www.w3.org/2000/09/xmldsig#">
    <SignedInfo>
      <CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>
      <SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"/>
      <Reference URI="#DPS355030821234567800019500001000000000000001">
        <Transforms>
          <Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/>
          <Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>
        </Transforms>
        <DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"/>
        <DigestValue>...</DigestValue>
      </Reference>
    </SignedInfo>
    <SignatureValue>...</SignatureValue>
    <KeyInfo><X509Data><X509Certificate>...</X509Certificate></X509Data></KeyInfo>
  </Signature>
</DPS>
```

### 5.2 Dúvida em aberto: SHA-1 ou SHA-256 [NÃO CONFIRMADO para o leiaute 1.02]

O manual oficial que consegui ler (leiaute 1.00, 2025) manda RSA-SHA1/SHA-1. Um guia de terceiros menciona `rsa-sha256`; um projeto que usa a Sefin diz assinar com RSA-SHA1 sobre C14N 1.0 inclusivo e funcionar [SECUNDÁRIA]. Nada na documentação 1.02 de 2026 muda o algoritmo. Decisão para F1.4: **algoritmo configurável**, default SHA-1/RSA-SHA1 (como o manual), com SHA-256 disponível; se a Sefin rejeitar com E0714 na produção restrita, trocar. Registrado como pendência de validação.

Nota para F1.4 (não verificada, ver seção 12): a **validação** de assinatura SHA-1 pode ser bloqueada pela política `secureValidation` do JDK; confirmar no teste antes de escolher entre desligar `org.jcp.xml.dsig.secureValidation` no teste de verificação ou usar Apache Santuario (ADR 0003).

### 5.3 Certificado de transmissão (mTLS)

Distinto do de assinatura, mas na prática é o mesmo A1 do Prestador. [PRIMÁRIA] Anexo I, aba RN_RECEP_DPS: deve ser v3, sem `Basic Constraints` de AC, `ExtendedKeyUsage` com "Autenticação Cliente", cadeia ICP-Brasil, LCR acessível e CNPJ/CPF no `otherName` (OID 2.16.76.1.3.3). Erros: E1200 (inválido), E1203 (expirado), E1205 (cadeia), E1206 (LCR), E1207 (revogado), E1208 (raiz não ICP-Brasil), E1209 (sem CNPJ/CPF). O manual cita TLS 1.0 ou superior com autenticação mútua; usar TLS 1.2 ou 1.3. **Truststore do servidor**: não verifiquei qual cadeia a Sefin apresenta; F1.5 deve confirmar se o truststore do JDK a valida ou se precisa das raízes ICP-Brasil [NÃO CONFIRMADO].

### 5.4 Assinatura no JDK 25 (verificado na F1.4)

Testado no `eclipse-temurin-25` (Java 25.0.5) com a API padrão `javax.xml.crypto.dsig` (sem Apache Santuario; o provedor DOM do JDK, que é o Santuario embutido, atende o perfil do manual).

- **Assinar com RSA-SHA1/SHA-1 funciona**: `XMLSignature.sign` não aplica a política de validação segura. Nenhum ajuste de `jdk.xml.dsig.secureValidationPolicy` é preciso para assinar.
- **Validar com `org.jcp.xml.dsig.secureValidation=true` (padrão do JDK) recusa `rsa-sha1`**: `unmarshalXMLSignature` lança `MarshalException` citando o algoritmo. Com `rsa-sha256` a validação segura passa. Os testes verificam SHA-1 com `secureValidation=false` só no `DOMValidateContext` do teste; em produção o emissor não valida a própria assinatura, quem valida é a Sefin.
- Se um dia o emissor precisar validar SHA-1 em código de produção, desligar a propriedade só naquele contexto de validação, nunca globalmente.
- `SignatureValue` do RSA PKCS#1 v1.5 é determinístico: assinar duas vezes o mesmo XML com a mesma chave dá o mesmo `DigestValue` e o mesmo `SignatureValue` (coberto por teste).
- O assinador não reserializa a DPS: lê o XML num DOM, assina, serializa só o elemento `Signature` (sem prefixo `ds:`, `xmlns` próprio) e o insere antes de `</DPS>` na string original. Isso preserva o XML compacto montado na F1.3.
- Configuração: `emissor.assinatura.algoritmo` (`EMISSOR_ASSINATURA_ALGORITMO`), `rsa-sha1` (padrão) ou `rsa-sha256`. Continua pendente confirmar na produção restrita qual a Sefin aceita (seção 5.2).

## 6. Campos da DPS leiaute 1.02 (nosso caso)

Fonte: XSD `tiposComplexos_v1.02.xsd` e Anexo I v1.02 (Produção Restrita), aba "LEIAUTE DPS_NFS-e 1.02" e "RN DPS_NFS-e 1.02". Ordem dos elementos = ordem do XSD (é `xs:sequence`; fora de ordem falha na validação).

`DPS` (`@versao` = `1.02`, obrigatório) > `infDPS` (`@Id`) > `Signature` (opcional no XSD, obrigatório na API).

Ordem dentro de `infDPS`: `tpAmb`, `dhEmi`, `verAplic`, `serie`, `nDPS`, `dCompet`, `tpEmit`, `cMotivoEmisTI`?, `finNFSe`, `chNFSeRej`?, `cLocEmi`, `subst`?, `prest`, `toma`?, `indDest`, `dest`?, `interm`?, `serv`, `valores`, `IBSCBS`?.

### 6.1 Comuns aos dois cenários (Prestador emitindo, Simples ME/EPP)

| Elemento | Valor / regra |
|---|---|
| `tpAmb` | `2` na produção restrita |
| `dhEmi` | UTC com fuso, ex. `2026-12-09T10:00:00-03:00`; não pode ser posterior ao processamento (E0008) |
| `verAplic` | 1 a 20 caracteres, versão do nosso emissor |
| `serie`, `nDPS` | ver seção 4 |
| `dCompet` | `AAAA-MM-DD`, data da prestação; **menor ou igual** à data de `dhEmi` (E0015) e posterior à inscrição do CNPJ (E0018) |
| `tpEmit` | `1` (Prestador). Valores 2 e 3 (Tomador/Intermediário) só para importação de serviço; fora do MVP |
| `cMotivoEmisTI` | **não informar** quando `tpEmit` = 1 (E0029) |
| `finNFSe` | `0` (NFS-e regular; é o único valor aceito pelo XSD 1.02) |
| `cLocEmi` | código IBGE (7 dígitos) do município do Prestador. Para MEI/ME/EPP deve ser o município do endereço no cadastro CNPJ (E0041). O convênio do município precisa existir e estar ativo (E0037, E0038) |
| `prest/CNPJ` | 14 caracteres `[0-9A-Z]` (CNPJ alfanumérico aceito); DV válido (E0080); tem de existir no cadastro CNPJ (E0082) |
| `prest/IM` | só informar se o contribuinte tiver registro no CNC do município emissor (E0116, E0120) |
| `prest/xNome` e `prest/end` | **não informar** quando `tpEmit` = 1 (E0121, E0128): a Sefin preenche pelo cadastro. `fone` e `email` são opcionais |
| `prest/regTrib/opSimpNac` | `3` (ME/EPP). Tem de bater com o cadastro do Simples na competência (E0160) |
| `prest/regTrib/regApTribSN` | **obrigatório** quando `opSimpNac` = 3 (E0166). `1` = tributos federais e ISSQN apurados pelo Simples (o caso do MVP); 2 = federais pelo Simples e ISSQN pela NFS-e conforme legislação municipal; 3 = ambos fora do Simples |
| `prest/regTrib/regEspTrib` | `0` (Nenhum). Obrigatoriamente 0 quando `regApTribSN` = 1 (E0175) |
| `indDest` | `0` = o destinatário é o próprio Tomador (padrão); `1` exige o grupo `dest` (E0910); com `0`, `dest` não pode vir (E0908) |
| `serv/locPrest` | escolha: `cLocPrestacao` (município IBGE de 7 dígitos) **ou** `cPaisPrestacao` (país ISO2, só se o serviço foi prestado no exterior) |
| `serv/cServ/cTribNac` | 6 dígitos, código nacional da lista da LC 116, ex. `010101` (Análise e desenvolvimento de sistemas). Tem de existir e ser administrado pelo município de incidência (E0310, E0312) |
| `serv/cServ/cTribMun` | opcional, 3 dígitos; `000` não permitido (E0315). Só se o município parametrizar |
| `serv/cServ/cNBS` | 9 dígitos (NBS 2.0, Anexo B). **Obrigatório quando há grupo `IBSCBS`** (E0322) e em exportação (E0318) |
| `serv/cServ/xDescServ` | 1 a 2000 caracteres, não só espaços |
| `valores/vServPrest/vServ` | valor do serviço em R$, `TSDec15V2`. Não informar `vReceb` (E0424) |
| `valores/trib/tribMun/tribISSQN` | `1` = tributável; `3` = exportação de serviço (seção 6.3). `2` imunidade, `4` não incidência |
| `valores/trib/tribMun/tpRetISSQN` | `1` = não retido (retenção só se o município parametrizar; para ME/EPP no Simples com retenção, `pAliq` passa a ser obrigatório, E0621) |
| `valores/trib/tribMun/pAliq` | **não informar** para ME/EPP com `regApTribSN` = 1 sem retenção (E0625). Máximo 5% (E0595) |
| `valores/trib/totTrib` | grupo obrigatório (`1-1`). Para ME/EPP usar **`pTotTribSN`** (percentual aproximado da alíquota do Simples, `TSDec2V2`, ex. `6.00`); `indTotTrib` é proibido para ME/EPP (E0712). Alternativas do XSD: `vTotTrib` (3 valores em R$) ou `pTotTrib` (3 percentuais) |
| `valores/vDescCondIncond`, `vAjusteBC` | opcionais. Ajuste de base (`vAjusteBC`) tem regras próprias para ME/EPP (E0451, E0452, E0455); evitar no MVP |
| `IBSCBS` | último filho de `infDPS`; seção 7 |

O XSD tem `valores/trib` com `minOccurs="0"`, mas as regras de negócio exigem `tribMun` e `totTrib`; enviar sempre.

### 6.2 Cenário A: Tomador PJ nacional

`toma` (opcional no XSD; **obrigatório na prática**, ver abaixo):

- `CNPJ` (14 caracteres, DV válido, existente no cadastro: E0188, E0190). Não pode ser igual ao CNPJ do Prestador (E0202).
- `xNome` obrigatório quando há CNPJ/CPF/NIF (E0233).
- `end/endNac` (`cMun` 7 dígitos, `CEP` 8 dígitos com zeros) mais `xLgr`, `nro`, `xBairro` (`xCpl` opcional). **Obrigatório** com tomador CNPJ e emitente Prestador (E0235), e o `cMun` tem de ser o do endereço no cadastro CNPJ (E0244). O CEP tem de existir e pertencer ao município (E0138/E0653).
- `fone`, `email` opcionais.
- Endereço nacional do Tomador é decisivo para IBS/CBS: o `cIndOp` típico de serviço a adquirente no País (100301) fixa o local de incidência no endereço do Tomador (E0239, E0243).

Amostra validada contra o XSD (sem assinatura), com Prestador de CNPJ fictício:

```xml
<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infDPS Id="DPS355030821234567800019500001000000000000001"><tpAmb>2</tpAmb><dhEmi>2026-12-09T10:00:00-03:00</dhEmi><verAplic>emissor-1.0</verAplic><serie>1</serie><nDPS>1</nDPS><dCompet>2026-12-09</dCompet><tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>3550308</cLocEmi><prest><CNPJ>12345678000195</CNPJ><regTrib><opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN><regEspTrib>0</regEspTrib></regTrib></prest><toma><CNPJ>11222333000181</CNPJ><xNome>Cliente Exemplo Ltda</xNome><end><endNac><cMun>3304557</cMun><CEP>20040020</CEP></endNac><xLgr>Rua Exemplo</xLgr><nro>100</nro><xBairro>Centro</xBairro></end></toma><indDest>0</indDest><serv><locPrest><cLocPrestacao>3550308</cLocPrestacao></locPrest><cServ><cTribNac>010101</cTribNac><cNBS>115022000</cNBS><xDescServ>Desenvolvimento de software sob demanda</xDescServ></cServ></serv><valores><vServPrest><vServ>10000.00</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib><pTotTribSN>6.00</pTotTribSN></totTrib></trib></valores><IBSCBS><indFinal>0</indFinal><cIndOp>100301</cIndOp><valores><trib><CST>000</CST><cClassTrib>000001</cClassTrib></trib></valores></IBSCBS></infDPS></DPS>
```

Valores de `cTribNac`, `cNBS`, `cIndOp`, `CST` e `cClassTrib` são ilustrativos: `010101`/`115022000`/`000001` vêm de `exemplos/nfse-simples-dev-anexo-iii.json` e do XSD; `100301` é o indicador "Demais serviços em operações onerosas, endereço do adquirente" da tabela do Anexo VII v1.03.00. Confirmar com contador (já está em `PENDENCIAS.md`).

### 6.3 Cenário B: Tomador no exterior (exportação de serviço)

`toma`: no lugar de `CNPJ`, uma destas opções (choice do XSD): `NIF` (1 a 40 caracteres) **ou** `cNaoNIF` (`1` dispensado, `2` não exigido; **`0` é rejeitado**, E0226). Com NIF ou cNaoNIF o endereço no exterior é obrigatório (E0242): `end/endExt` com `cPais` (ISO2, diferente de `BR`, E0246), `cEndPost` (1 a 11), `xCidade` (até 60), `xEstProvReg` (até 60), mais `xLgr`, `nro`, `xBairro`. `xNome` obrigatório (E0233). A retenção de ISSQN por Tomador exterior não existe (`tpRetISSQN` = 1; com exportação, E0580).

Demais elementos que mudam:

| Elemento | Valor / regra |
|---|---|
| `serv/locPrest` | `cLocPrestacao` com o município onde o Prestador executou o serviço (Brasil), ou `cPaisPrestacao` se prestado no exterior. Tomador no exterior com serviço executado no Brasil é o cenário 58 da planilha `EXPORTACAO_EMISSÃO_NFS-e` (Tomador ext., intermediário Brasil, local da prestação Brasil, incidência no estabelecimento do prestador) |
| `serv/cServ/cNBS` | obrigatório (E0318) |
| `serv/comExt` | **obrigatório** para exportação (E0330): `mdPrestacao` (0 é rejeitado; `1` = transfronteiriço), `vincPrest` (`0` sem vínculo), `tpMoeda` (3 dígitos, tabela de moedas do Banco Central, ex. `220` = dólar), `mecAFComexP` (`01` = nenhum; `00` é rejeitado), `mecAFComexT` (`01` = nenhum), `movTempBens` (`1` = não; `0` rejeitado; `2` exige `nDUIMP`, `3` exige `nDUE`), `mdic` (`0` ou `1`, enviar ou não ao MDIC). Opcionais: `nFatura`, `vFatura`, `nContCambio` |
| `valores/trib/tribMun/tribISSQN` | `3` (exportação de serviço) **quando for caso de exportação para o ISSQN**; senão `1` (operação tributável no município do estabelecimento do Prestador). A distinção depende de onde ocorre o resultado do serviço (LC 116/2003, art. 2º, I) e é questão tributária; ver pendências |
| `valores/trib/tribMun/cPaisResult` | país ISO2 do resultado do serviço. **Obrigatório** nos cenários 2, 30, 58, 62, 72, 76 (tribISSQN = 3 com serviço no Brasil e incidência no prestador, E0590) e **proibido** nos demais (E0591) |
| `valores/trib/tribMun/pAliq`, `regEspTrib` | `regEspTrib` = 0 obrigatório em exportação (E0172) |
| `IBSCBS` | CST/cClassTrib de exportação (provável CST 410, "imunidade e não incidência"); então **não** se informa `cIndOp` nem `gIBSCBS` (E0859, E0961 quando `ind_gIBSCBS` = 0) |

Amostra validada contra o XSD (sem assinatura). **Os valores `CST` 410 e `cClassTrib` 410004 são ilustrativos e não confirmados**; o código correto de exportação tem de ser conferido na tabela de classificações tributárias e na calculadora:

```xml
<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infDPS Id="DPS355030821234567800019500001000000000000002"><tpAmb>2</tpAmb><dhEmi>2026-12-09T10:00:00-03:00</dhEmi><verAplic>emissor-1.0</verAplic><serie>1</serie><nDPS>2</nDPS><dCompet>2026-12-09</dCompet><tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>3550308</cLocEmi><prest><CNPJ>12345678000195</CNPJ><regTrib><opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN><regEspTrib>0</regEspTrib></regTrib></prest><toma><NIF>123456789</NIF><xNome>Acme Inc</xNome><end><endExt><cPais>US</cPais><cEndPost>94105</cEndPost><xCidade>San Francisco</xCidade><xEstProvReg>California</xEstProvReg></endExt><xLgr>Market Street</xLgr><nro>1</nro><xBairro>Downtown</xBairro></end></toma><indDest>0</indDest><serv><locPrest><cLocPrestacao>3550308</cLocPrestacao></locPrest><cServ><cTribNac>010101</cTribNac><cNBS>115022000</cNBS><xDescServ>Desenvolvimento de software sob demanda</xDescServ></cServ><comExt><mdPrestacao>1</mdPrestacao><vincPrest>0</vincPrest><tpMoeda>220</tpMoeda><mecAFComexP>01</mecAFComexP><mecAFComexT>01</mecAFComexT><movTempBens>1</movTempBens><mdic>0</mdic></comExt></serv><valores><vServPrest><vServ>10000.00</vServ></vServPrest><trib><tribMun><tribISSQN>3</tribISSQN><cPaisResult>US</cPaisResult><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib><pTotTribSN>6.00</pTotTribSN></totTrib></trib></valores><IBSCBS><indFinal>0</indFinal><valores><trib><CST>410</CST><cClassTrib>410004</cClassTrib></trib></valores></IBSCBS></infDPS></DPS>
```

Para tomador no exterior o `vServ` é em **reais**; a moeda da transação vai em `comExt/tpMoeda` e o valor na moeda em `vFatura` (opcional).

## 7. Onde entram IBS e CBS no leiaute 1.02

[PRIMÁRIA] NT 009 v1.02 itens 2.16 e 2.9, Anexo I v1.02 e XSD.

**Na DPS** (`infDPS/IBSCBS`, ocorrência 0-1, último filho de `infDPS`), só declaração e classificação, **sem valores monetários nem alíquotas**:

```
IBSCBS
  indFinal      (0-1)  0 = não é uso/consumo pessoal, 1 = é
  cIndOp        (0-1)  6 dígitos, tabela do Anexo VII; obrigatório se há tributação (E0860), proibido se não há (E0859)
  tpOper        (0-1)  entes governamentais / bens imóveis; não se aplica ao MVP
  gRefNFSe, tpEnteGov, imovel, bensMoveis, condominios (0-n) ... fora do MVP
  valores (1-1)
    trib (1-1)
      CST          (1-1)  3 dígitos
      cClassTrib   (1-1)  6 dígitos; os 3 primeiros iguais ao CST (E0959)
      gIBSCBS      (0-1)  só quando a classificação indica tributação (ind_gIBSCBS = 1): cCredPres?, gTribRegular?, gDif?
```

Obrigatoriedade do grupo: o XSD tem `IBSCBS` opcional. A regra E1515 diz que, se o grupo da DPS for informado, o grupo IBS/CBS da NFS-e é obrigatório (gerado pela Sefin). O NT 009 (item 2.16) explica que `ind_gIBSCBS` vem da tabela CST/cClassTrib e que `cIndOp` e `gIBSCBS` só entram quando esse indicador é 1. Se o `IBSCBS` é obrigatório hoje para todo Prestador do Simples, não está dito nos documentos que li [NÃO CONFIRMADO]; a nossa premissa de produto (declarar IBS/CBS) pede que sempre vá.

**Na NFS-e** (gerada pela Sefin, `NFSe/infNFSe/IBSCBS`): `cLocalidadeIncid`, `xLocalidadeIncid`, `pRedutor`, `valores` (`vBC`, `uf`/`mun`/`fed` com `pIBSUF`, `pRedAliqUF`, `pAliqEfetUF`, `pIBSMun`..., `pCBS`...), `totCIBS` (`vTotNF`, `gIBS` com `vIBSTot`/`vIBSUF`/`vIBSMun`, `gCBS` com `vCBS`, `gTribRegular`, ...) e, em `infNFSe`, `verCalcIBSCBS` (versão da calculadora usada, 25/11/2026). A Sefin consulta a calculadora oficial e compara/gera os valores (regras E1521 a E1579, e E1000 devolve erro vindo da calculadora). Isto mantém a regra "nenhum LLM calcula tributo" e dispensa o emissor de calcular IBS/CBS.

**Consequência para F1.3 e F4.3 (importante):** o DTO do emissor precisa de `CST`, `cClassTrib`, `cIndOp`, `indFinal` e dados do Tomador/serviço, **não** de CBS/IBS calculados. O cálculo do job de emissão (F4.3) continua útil para prévia na tela e para checar a classificação, mas os valores finais vêm da NFS-e devolvida. Isso corrige a premissa da descrição da F1.3 ("tributos IBS/CBS já calculados").

## 8. Simples Nacional: o que o XSD 1.02 tem e o que a NT 009 anuncia

No XSD 1.02 de 8/12/2026 (produção restrita e produção ambiente 2), o grupo `prest/regTrib` tem só `opSimpNac` (1, 2, 3), `regApTribSN` (0-1, 1 a 3) e `regEspTrib`. A NT 009 v1.02 (item 2.4) e o Anexo VI v1.04.02 (layout consolidado da NT 009) descrevem evoluções para o Simples que **ainda não estão no XSD publicado** (busca nos XSD 1.01 e 1.02: zero ocorrências):

- DPS: `opSimpNac` = 4 (Optante Pendente); `prest/regTrib/regApIBSCBSSN` (1 = IBS e CBS pelo Simples, 2 = CBS pelo Simples e IBS pelo regime regular, 3 = ambos pelo regime regular); `serv/cServ/cAtvSN` (código da atividade do Simples: 7, 8, 9 = Fator R Anexo III ou V, 10 a 14, 90).
- NFS-e: `IBSCBS/valores/vReceitaBrutaSN`, `IBSCBS/totCIBS/gTribSN` (`pIBSSN`, `vIBSSN`, `pCBSSN`, `vCBSSN`) e o indicador `tpRBSN` por `cClassTrib`.
- No Anexo VI os códigos de erro dessas regras ainda aparecem como `EXXX`, ou seja, sem implantação.

Efeito: `regApIBSCBSSN` e `cAtivSN` (campos já usados no payload da calculadora do Simples, ver `exemplos/nfse-simples-dev-anexo-iii.json`) **não podem ir na DPS 1.02**, porque a validação por XSD falharia. F1.3 deve validar contra o XSD 1.02 como está e deixar o mapeamento do Simples preparado para o dia em que o XSD for atualizado (conferir a cada release em [Atualizações e Implantações](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/atualizacoes-e-implantacoes)). Pendente de decisão: se a Sefin aceitar DPS de ME/EPP só com `regApTribSN` e o grupo `IBSCBS` de classificação, o MVP emite hoje; senão aguarda o XSD novo.

Duas regras do Simples que afetam quem pode emitir pela Sefin Nacional (Anexo I, RN):
- Prestador ME/EPP precisa que o município emissor tenha convênio existente e ativo (E0037, E0038). Quanto ao município estar "parametrizado para usar o Emissor Nacional" (E0039), há exceção para ME/EPP com `dCompet` igual ou posterior a 01/11/2026.
- `cLocEmi` tem de ser o município do endereço do CNPJ (E0041).

## 9. Códigos de rejeição mais prováveis

Todos do Anexo I v1.02 (abas RN_RECEP_DPS e RN DPS_NFS-e), efeito "Rej." (a DPS é recusada). A resposta traz `codigo` e `descricao`. Não consegui obter a lista de alertas.

| Código | Quando |
|---|---|
| E0004 | `infDPS/@Id` difere da concatenação dos campos |
| E0006 | `tpAmb` diferente do ambiente de recebimento |
| E0008, E0015 | `dhEmi` posterior ao processamento; `dCompet` posterior a `dhEmi` |
| E0010 | `serie` fora da faixa do tipo de emissor |
| **E0014** | **Série + número + município + CNPJ já existem em NFS-e gerada (DPS duplicada)** |
| E0016, E1270 | competência anterior à ativação do convênio do município; convênio não ativo |
| E0037, E0038, E0039 | município sem convênio, convênio inativo, município não parametrizado para o Emissor Nacional |
| E0041, E0084 | `cLocEmi` diferente do município do CNPJ do Prestador |
| E0080, E0082 | CNPJ do Prestador com DV inválido ou inexistente |
| E0121, E0128 | `xNome` ou `end` informados pelo Prestador emitente |
| E0160, E0166, E0175 | `opSimpNac` diverge do cadastro do Simples; falta `regApTribSN`; `regEspTrib` ≠ 0 com `regApTribSN` = 1 |
| E0188, E0190, E0202, E0233, E0235, E0239, E0241, E0243 | problemas de Tomador (CNPJ inválido ou inexistente, igual ao do Prestador, sem nome, sem endereço nacional) |
| E0226, E0242, E0246 | `cNaoNIF` = 0; endereço no exterior ausente; país BR no endereço exterior |
| E0309, E0310, E0312 | `cTribNac` inexistente, não administrado pelo município, ou subitem 99.xx |
| E0318, E0322 | falta `cNBS` (exportação; ou com grupo `IBSCBS`) |
| E0330, E0333, E0341, E0343, E0345 | falta `comExt` na exportação; campos `comExt` com valor 0 |
| E0529, E0530, E0590, E0591 | `tribISSQN` incompatível com o cenário de exportação; `cPaisResult` obrigatório ou proibido |
| E0595, E0617 a E0640 | `pAliq` acima de 5% ou informado/omitido contra a regra |
| E0712, E0713, E0710 | `indTotTrib` em ME/EPP; `indTotTrib`/`pTotTribSN` em não optante; `pTotTribSN` em MEI |
| E0714, E0715, E0716, E0717 | assinatura da DPS inválida; certificado da assinatura inválido; fora do padrão; assinatura ausente |
| E0859, E0860, E0901 | `cIndOp` informado sem tributação; ausente com tributação; incompatível com serviço |
| E0958, E0959, E0961, E0964, E0965 | `cClassTrib` inválido para serviço; não pertence ao CST; `gIBSCBS` indevido; `gTribRegular` |
| E1000 | erro devolvido pela calculadora de tributos integrada à Sefin |
| E1200, E1203, E1205 a E1209 | certificado de transmissão inválido, expirado, cadeia, LCR, revogado, fora da ICP-Brasil, sem CNPJ/CPF |
| E1225, E1226, E1228, E1229, E1235 | Base64/GZip inválido; XML mal formado; prefixo de namespace; não UTF-8; falha de schema XML |
| E1242, E1260 | tipo de documento não tratado; versão do leiaute expirada |
| E1515, E1517, E1521, E1525, E1530 | grupo IBS/CBS da NFS-e: obrigatório/indevido, localidade de incidência, valores, base de cálculo |
| E999 / E0999 | "falha não tratada" com identificador para o suporte (aparece no ADN; relatos de terceiros a veem também na Sefin) |

Mudanças de código já aplicadas em 24/04/2026 (Atualizações e Implantações): RNG6110 → E1235; E6151 → E1634; E6152 → E1200; E6154 → E1229; E6155 → E1228; E6157 → E1225. Ou seja, **códigos antigos do manual de 2025 foram renomeados**; usar sempre a lista do Anexo I v1.02.

Mapeamento sugerido para F1.5/F1.6: rejeição definitiva (não reenviar igual): todos acima exceto E1200 a E1209 (corrigir o certificado), E1000 e E999 (podem ser transitórios, retentar com limite e depois escalar). E0014 não é erro: significa que a nota já existe; consultar por Id.

## 10. O que não consegui confirmar (resumo)

1. **URL base da API da Sefin de produção restrita** (seção 2).
2. **Corpo JSON de `POST /nfse` e da resposta**, status HTTP e cabeçalhos: o Swagger exige mTLS e os manuais PDF não trazem o JSON; só terceiros (seção 3.1).
3. **Formato do `{id}` em `/dps/{id}`** com ou sem o literal `DPS` (seção 3).
4. **SHA-1 vs SHA-256 na assinatura** para o leiaute 1.02 (seção 5.2). O perfil documentado (SHA-1, C14N 1.0, enveloped) é do manual de leiaute 1.00.
5. **Campos do Simples para IBS/CBS** (`regApIBSCBSSN`, `cAtvSN`) ausentes do XSD 1.02, embora descritos na NT 009 (seção 8).
6. **Códigos `CST`/`cClassTrib`/`cIndOp` para o serviço de TI** (Simples, tomador PJ nacional e exterior): os exemplos usados são ilustrativos. A fonte é a tabela de classificação tributária (Informe Técnico 2025.002) e a calculadora oficial; não são um dado que se deva deduzir aqui.
7. **Classificação de exportação do ISSQN** (`tribISSQN` 3 com `cPaisResult` versus `1`) para o serviço de TI: depende de onde ocorre o resultado (LC 116/2003) e é decisão para contador.
8. **Truststore** para o certificado do servidor da Sefin no JDK (seção 5.3).
9. **Obrigatoriedade do grupo `IBSCBS`** para o Simples hoje (seção 7).

## 11. Pendências do usuário

Itens prontos para `PENDENCIAS.md` estão no relatório final da task.

## 12. Verificações feitas nesta pesquisa

- As duas amostras de DPS acima foram validadas contra `DPS_v1.02.xsd` com `xmllint --schema` (resultado: "validates" para ambas).
- Conferido que os XSDs de `Documentação Atual v1.02` e `Produção Restrita 20261208` são idênticos (mesmo SHA-256 do zip: `1674752917cda3f7d7ba318c4550e2dd9a1c5af93009680f24f42616db4529e3`).
- **Executado na F1.4** (ver 5.4): assinatura/validação SHA-1 no JDK 25. (Texto original da pesquisa:) A imagem `maven:3.10.2-eclipse-temurin-25` não estava no cache local e o download foi interrompido. F1.4 deve testar se o JDK 25 valida XMLDSig com `rsa-sha1` com `secureValidation` ligado (a política padrão do JDK restringe SHA-1 em validação) e, se não validar, usar Apache Santuario ou desligar `org.jcp.xml.dsig.secureValidation` só no teste.

## 13. XSDs no repositório

`services/emissor/src/main/resources/xsd/1.02/`: `DPS_v1.02.xsd`, `NFSe_v1.02.xsd`, `tiposComplexos_v1.02.xsd`, `tiposSimples_v1.02.xsd`, `xmldsig-core-schema.xsd`, mais os de eventos e CNC que o `include`/`import` e futuras tasks usam (`evento_v1.02.xsd`, `pedRegEvento_v1.02.xsd`, `tiposEventos_v1.02.xsd`, `tiposCnc_v1.02.xsd`, `CNC_v1.00.xsd`). Cópia sem alteração do pacote oficial; `xmldsig-core-schema.xsd` é o do W3C sem o DOCTYPE. Para validar a DPS, carregar `DPS_v1.02.xsd` (ele importa e inclui os demais pelo nome relativo, então o `SchemaFactory` precisa resolver os recursos do classpath na mesma pasta).

## Fontes

Todas acessadas em 9/12/2026.

- Documentação técnica (índice): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica
- Documentação Atual (Produção): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual
- Documentação Técnica (Produção Restrita): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita
- APIs, endereços: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/apis-prod-restrita-e-producao
- Atualizações e implantações: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/atualizacoes-e-implantacoes
- RTC (notas técnicas): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc
- XSD v1.02 (produção): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/esquemas-xsd-v1.02-20261208.zip
- XSD produção restrita: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita/esquemas-xsd-producao-restrita-20261208.zip
- Anexo I v1.02 (produção restrita, leiaute e regras de negócio): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita/anexo_i-sefin_adn-dps_nfse-snnfse_prodrest-v1-02-20261208.xlsx
- Anexo VI v1.04.02 (NT 009): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/anexovi-leiautesrn_rtc_ibscbs-v1-04-02-nt009.xlsx
- Anexo VII IndOp v1.03.00: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/anexovii-indop_ibscbs_v1-03-00-nt009.xlsx
- NT SE/CGNFS-e nº 009 v1.02: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/nt-009-se-cgnfse-v1-02.pdf
- Manual de Contribuintes – Emissor Público API v1.0: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/manual-contribuintes-emissor-publico-api-snnfse-v1.0-20250317.pdf
- Manual de Municípios – Emissor Público API v1.2: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita/prod-res-manual-municipios-emissor-publico-api-snnfse-v1-2-20261123.pdf
- Manual de Contribuintes – APIs do ADN v1.1: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/manual-contribuintes-api-adn-snnfse-v1-1-20261103.pdf
- Manual Integrado do Sistema Nacional NFS-e v1.00.02 (leiaute 1.00, usado só para o perfil de assinatura e para GZip/Base64): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/leiaute-e-esquemas-antigos/manualintegradosnnfse_v1-00-02-producao.pdf
- Fontes secundárias (só para o formato JSON e o algoritmo; não oficiais): https://github.com/edusouza/nfse-emissor-go/issues/3 e https://github.com/andrebassi/nfse-digital
