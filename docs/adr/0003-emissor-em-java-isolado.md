# Emissor em Java, isolado e único dono do certificado

Assinatura XMLDSig da DPS e mTLS com a Sefin ficam num serviço Java próprio (`services/emissor`), chamado por HTTP pelo worker. Java tem a implementação de referência de XMLDSig (Apache Santuario) e lê PKCS#12 nativamente; em TypeScript a canonicalização do XML é o ponto com mais risco de falha silenciosa. O emissor é o único serviço que decifra o certificado A1 e o único que grava XML no bucket: API e frontend nunca veem o certificado.

## Consequences

- O emissor é chamado por HTTP e é idempotente pelo identificador da DPS, como as calculadoras; a fila continua toda do lado TypeScript (ADR 0004).
- O resto do sistema fica em TypeScript. Python fica fora até haver um motivo concreto (por exemplo, o classificador com LLM).
