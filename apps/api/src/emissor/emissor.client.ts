import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { cabecalhosCorrelacao } from '../log/contexto.js';
import type { DpsRequisicao } from './dps.js';

/** Metadados devolvidos pelo emissor (ADR 0009); nunca o arquivo nem a senha. */
export interface CertificadoMetadados {
  id: string;
  cnpj: string;
  titular: string;
  serie: string;
  validadeInicio: string;
  validadeFim: string;
  criadoEm: string;
}

/**
 * Falha ao falar com o emissor. Guarda só status e código fixo: nunca o corpo da
 * resposta nem qualquer dado da requisição (arquivo, senha).
 */
export class ErroEmissor extends Error {
  constructor(
    readonly status: number | null,
    readonly codigo: string | null,
  ) {
    super(`emissor: ${status ?? 'sem resposta'}${codigo ? ` ${codigo}` : ''}`);
  }
}

/** Erro de rejeição devolvido pela Sefin (e repassado pelo emissor). */
export type ErroRejeicao = { codigo: string | null; descricao: string | null; complemento: string | null };

/** Corpo de `POST /emissoes` (`EmissaoResposta.java`), só o que o job usa. Nunca traz o XML. */
export type RespostaEmissao = {
  idDps: string;
  status: string;
  chaveAcesso: string | null;
  numero: string | null;
  chaveObjeto: string | null;
  sha256: string | null;
  errosSefin: ErroRejeicao[];
  emitidaEm: string | null;
  codigo: string | null;
  camposDivergentes: string[];
};

/**
 * Resultado definitivo de `POST /emissoes`. Falha transitória (rede, 5xx, 502, 408, 429) não está aqui:
 * vira `ErroEmissor` para o BullMQ retentar.
 */
export type ResultadoEmissao =
  | { tipo: 'emitida'; resposta: RespostaEmissao }
  | { tipo: 'rejeitada'; resposta: RespostaEmissao }
  | { tipo: 'conflito_numeracao'; resposta: RespostaEmissao }
  | { tipo: 'conteudo_divergente' }
  | { tipo: 'dps_invalida'; erros: { campo: string; mensagem: string }[] }
  | { tipo: 'recusada'; status: number; codigo: string | null };

const codigoFixo = (c: unknown) => (typeof c === 'string' && /^[A-Z_]{1,60}$/.test(c) ? c : null);
const texto = (v: unknown) => (typeof v === 'string' ? v : null);

/** Cliente HTTP do emissor Java (ADR 0003): autentica com `X-Emissor-Token`. */
@Injectable()
export class EmissorClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(config: ConfigService) {
    this.baseUrl = config.get('EMISSOR_URL', 'http://localhost:8090/api');
    this.token = config.get('EMISSOR_TOKEN', 'token-emissor-dev');
  }

  /** Repassa o PKCS#12 ao emissor, que o abre, confere o CNPJ e o guarda cifrado. Tudo em memória. */
  async cadastrarCertificado(arquivo: Buffer, senha: string, cnpj: string, timeoutMs = 15_000): Promise<CertificadoMetadados> {
    const form = new FormData();
    form.append('arquivo', new Blob([new Uint8Array(arquivo)], { type: 'application/x-pkcs12' }), 'certificado.p12');
    form.append('senha', senha);
    form.append('cnpj', cnpj);
    let resposta: Response;
    try {
      resposta = await fetch(`${this.baseUrl}/certificados`, {
        method: 'POST',
        headers: { ...cabecalhosCorrelacao(), 'X-Emissor-Token': this.token, Accept: 'application/json' },
        body: form,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ErroEmissor(null, null); // sem a causa: ela pode citar a URL ou o corpo
    }
    const texto = await resposta.text();
    let corpo: Record<string, unknown> | null = null;
    try {
      const j: unknown = texto ? JSON.parse(texto) : null;
      if (j && typeof j === 'object') corpo = j as Record<string, unknown>;
    } catch {
      /* corpo não é JSON */
    }
    if (!resposta.ok) {
      const codigo = typeof corpo?.codigo === 'string' && /^[A-Z_]{1,60}$/.test(corpo.codigo) ? corpo.codigo : null;
      throw new ErroEmissor(resposta.status, codigo);
    }
    const m = corpo as Partial<CertificadoMetadados> | null;
    if (!m || typeof m.id !== 'string' || typeof m.titular !== 'string' || typeof m.validadeFim !== 'string') {
      throw new ErroEmissor(resposta.status, 'RESPOSTA_INVALIDA');
    }
    return m as CertificadoMetadados;
  }

  /**
   * Apaga o certificado no emissor (ou zera o material cifrado, se já houve emissões).
   * 404 conta como sucesso (já não existe).
   */
  async removerCertificado(certificadoId: string, timeoutMs = 15_000): Promise<void> {
    let resposta: Response;
    try {
      resposta = await fetch(`${this.baseUrl}/certificados/${encodeURIComponent(certificadoId)}`, {
        method: 'DELETE',
        headers: { ...cabecalhosCorrelacao(), 'X-Emissor-Token': this.token },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ErroEmissor(null, null);
    }
    if (!resposta.ok && resposta.status !== 404) throw new ErroEmissor(resposta.status, null);
  }

  /**
   * XML da NFS-e emitida (`GET /emissoes/{idDps}/xml`): o emissor lê do S3 e confere o SHA-256.
   * Erros viram `ErroEmissor` com status e código fixo (404 EMISSAO_NAO_ENCONTRADA, 500 XML_HASH_DIVERGENTE).
   */
  async obterXml(idDps: string, timeoutMs = 15_000): Promise<Buffer> {
    let resposta: Response;
    try {
      resposta = await fetch(`${this.baseUrl}/emissoes/${encodeURIComponent(idDps)}/xml`, {
        headers: { ...cabecalhosCorrelacao(), 'X-Emissor-Token': this.token, Accept: 'application/xml' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (resposta.ok) return Buffer.from(await resposta.arrayBuffer());
    } catch {
      throw new ErroEmissor(null, null);
    }
    let codigo: string | null = null;
    try {
      const c = ((await resposta.json()) as { codigo?: unknown } | null)?.codigo;
      if (typeof c === 'string' && /^[A-Z_]{1,60}$/.test(c)) codigo = c;
    } catch {
      /* corpo não é JSON */
    }
    throw new ErroEmissor(resposta.status, codigo);
  }

  /**
   * Emite a DPS (`POST /emissoes`, idempotente pelo Id). 200 emitida, 422 rejeitada pela Sefin ou DPS inválida,
   * 409 conflito de numeração ou conteúdo divergente. Rede, timeout e 5xx/502/408/429 lançam `ErroEmissor`
   * (retentar); os demais 4xx voltam como `recusada` (definitivos). Nunca registra o corpo da DPS.
   */
  async emitir(certificadoId: string, dps: DpsRequisicao, timeoutMs = 90_000): Promise<ResultadoEmissao> {
    let resposta: Response;
    let bruto: string;
    try {
      resposta = await fetch(`${this.baseUrl}/emissoes`, {
        method: 'POST',
        headers: { ...cabecalhosCorrelacao(), 'X-Emissor-Token': this.token, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ certificadoId, dps }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      bruto = await resposta.text();
    } catch {
      throw new ErroEmissor(null, null); // sem a causa: ela pode citar a URL
    }
    let corpo: Record<string, unknown> | null = null;
    try {
      const j: unknown = bruto ? JSON.parse(bruto) : null;
      if (j && typeof j === 'object') corpo = j as Record<string, unknown>;
    } catch {
      /* corpo não é JSON */
    }
    const status = resposta.status;
    const codigo = codigoFixo(corpo?.codigo) ?? codigoFixo(corpo?.status);
    const statusEmissao = codigoFixo(corpo?.status);

    if (status === 200 && statusEmissao === 'EMITIDA') return { tipo: 'emitida', resposta: lerResposta(corpo!) };
    if (status === 422 && statusEmissao === 'REJEITADA') return { tipo: 'rejeitada', resposta: lerResposta(corpo!) };
    if (status === 409 && statusEmissao === 'CONFLITO_NUMERACAO') return { tipo: 'conflito_numeracao', resposta: lerResposta(corpo!) };
    if (status === 409 && codigo === 'DPS_CONTEUDO_DIVERGENTE') return { tipo: 'conteudo_divergente' };
    if (status === 422 && codigo === 'DPS_INVALIDA') {
      const erros = (Array.isArray(corpo?.erros) ? corpo.erros : []).map((x: Record<string, unknown>) => ({ campo: texto(x?.campo) ?? '', mensagem: texto(x?.mensagem) ?? '' }));
      return { tipo: 'dps_invalida', erros };
    }
    if (status >= 500 || status === 408 || status === 429 || status === 200 || status === 422 || status === 409) {
      // 502 FALHA_TRANSITORIA, 5xx, ou corpo que não reconhecemos: tenta de novo.
      throw new ErroEmissor(status, codigo);
    }
    return { tipo: 'recusada', status, codigo };
  }
}

function lerResposta(c: Record<string, unknown>): RespostaEmissao {
  const erros = Array.isArray(c.errosSefin) ? (c.errosSefin as Record<string, unknown>[]) : [];
  return {
    idDps: texto(c.idDps) ?? '',
    status: texto(c.status) ?? '',
    chaveAcesso: texto(c.chaveAcesso),
    numero: texto(c.numero),
    chaveObjeto: texto(c.chaveObjeto),
    sha256: texto(c.sha256),
    errosSefin: erros.map((e) => ({ codigo: texto(e?.codigo), descricao: texto(e?.descricao), complemento: texto(e?.complemento) })),
    emitidaEm: texto(c.emitidaEm),
    codigo: codigoFixo(c.codigo),
    camposDivergentes: Array.isArray(c.camposDivergentes) ? c.camposDivergentes.filter((x): x is string => typeof x === 'string' && /^[\w.\[\]]{1,80}$/.test(x)) : [],
  };
}
