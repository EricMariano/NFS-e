import type { FotografiaNotaDto } from '../notas/dto.js';

/**
 * Corpo `dps` de `POST /emissoes` (espelha `DpsRequisicao.java`, leiaute 1.02). Valores monetários e
 * percentuais vão como texto decimal (o emissor lê em BigDecimal); nunca `number`.
 */
export type DpsRequisicao = {
  serie: number;
  numero: number;
  competencia: string;
  emitidaEm: string;
  prestador: { cnpj: string; municipioEmissor: string; inscricaoMunicipal?: string; email?: string; regApTribSN: number };
  tomador: {
    cnpj?: string;
    cpf?: string;
    nif?: string;
    motivoSemNif?: number;
    nome: string;
    endereco?: {
      nacional?: { municipio: string; cep: string };
      exterior?: { pais: string; codigoPostal: string; cidade: string; estadoProvinciaRegiao: string };
      logradouro: string;
      numero: string;
      complemento?: string;
      bairro: string;
    };
    telefone?: string;
    email?: string;
  };
  servico: {
    municipioPrestacao: string;
    codigoTributacaoNacional: string;
    nbs: string;
    descricao: string;
    comercioExterior?: ComercioExterior;
  };
  valores: { valorServico: string; tribIssqn: number; paisResultado?: string; percentualTotalTributosSn: string };
  ibsCbs: { indFinal: number; cIndOp?: string; cst: string; cClassTrib: string };
};

export type ComercioExterior = {
  modoPrestacao: string;
  vinculoPrestacao: string;
  moeda: string;
  mecanismoApoioPrestador: string;
  mecanismoApoioTomador: string;
  movimentacaoTemporariaBens: string;
  enviarMdic: string;
};

/**
 * Grupo comExt da exportação. O cadastro do Serviço ainda não tem estes campos: valores usuais
 * (transfronteiriço, sem vínculo, sem mecanismo de apoio, sem movimentação de bens, sem envio ao MDIC)
 * e moeda 220 (dólar). Pendente de confirmação com o contador (ver PENDENCIAS).
 */
export const COMERCIO_EXTERIOR_PADRAO: ComercioExterior = {
  modoPrestacao: '1',
  vinculoPrestacao: '0',
  moeda: '220',
  mecanismoApoioPrestador: '01',
  mecanismoApoioTomador: '01',
  movimentacaoTemporariaBens: '1',
  enviarMdic: '0',
};

export type EntradaDps = {
  fotografia: FotografiaNotaDto;
  competencia: string;
  descricao: string;
  valorServico: string;
  serie: number;
  numero: number;
  /** `dhEmi` gravado na nota: o mesmo em todo reprocessamento. */
  dhEmi: Date;
  /** pTotTribSN, 2 casas, gravado na nota na primeira tentativa. */
  percentualTotalTributosSn: string;
};

const MAX_EMAIL = 80;
const semNulos = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as T;

/** E-mail só vai na DPS se couber no limite do leiaute (80); o cadastro aceita mais. */
const emailDps = (e: string | null | undefined) => (e && e.length <= MAX_EMAIL ? e : undefined);

/**
 * Monta o DTO do emissor a partir da fotografia da nota (Prestador, Tomador e Serviço do momento da
 * criação), nunca do cadastro atual. Função pura: o mesmo insumo dá sempre o mesmo corpo, requisito da
 * idempotência do emissor (conteúdo diferente para o mesmo Id vira 409 DPS_CONTEUDO_DIVERGENTE).
 */
export function montarDps(e: EntradaDps): DpsRequisicao {
  const { prestador, tomador, servico } = e.fotografia;
  const end = tomador.endereco;
  const exterior = tomador.tipo === 'exterior';
  const tribIssqn = servico.tribISSQN;

  return {
    serie: e.serie,
    numero: e.numero,
    competencia: e.competencia,
    emitidaEm: e.dhEmi.toISOString(),
    prestador: semNulos({
      cnpj: prestador.cnpj,
      municipioEmissor: prestador.codigoMunicipio,
      inscricaoMunicipal: prestador.inscricaoMunicipal ?? undefined,
      email: emailDps(prestador.email),
      regApTribSN: prestador.regApTribSN,
    }) as DpsRequisicao['prestador'],
    tomador: semNulos({
      cnpj: tomador.tipo === 'pj' ? (tomador.cnpj ?? undefined) : undefined,
      cpf: tomador.tipo === 'pf' ? (tomador.cpf ?? undefined) : undefined,
      nif: exterior ? (tomador.nif ?? undefined) : undefined,
      motivoSemNif: exterior && !tomador.nif ? (tomador.motivoSemNif ?? undefined) : undefined,
      nome: tomador.nome,
      endereco: end
        ? semNulos({
            nacional: end.nacional ? { municipio: end.nacional.municipio, cep: end.nacional.cep } : undefined,
            exterior: end.exterior
              ? {
                  pais: end.exterior.pais,
                  codigoPostal: end.exterior.codigoPostal,
                  cidade: end.exterior.cidade,
                  estadoProvinciaRegiao: end.exterior.estadoProvinciaRegiao,
                }
              : undefined,
            logradouro: end.logradouro,
            numero: end.numero,
            complemento: end.complemento ?? undefined,
            bairro: end.bairro,
          })
        : undefined,
      telefone: tomador.telefone ?? undefined,
      email: emailDps(tomador.email),
    }) as DpsRequisicao['tomador'],
    servico: semNulos({
      municipioPrestacao: prestador.codigoMunicipio,
      codigoTributacaoNacional: servico.cTribNac,
      nbs: servico.nbs,
      descricao: e.descricao,
      comercioExterior: exterior ? { ...COMERCIO_EXTERIOR_PADRAO } : undefined,
    }) as DpsRequisicao['servico'],
    valores: semNulos({
      valorServico: e.valorServico,
      tribIssqn,
      // cPaisResult: só na exportação (tribISSQN 3) com serviço prestado no Brasil.
      paisResultado: tribIssqn === 3 && exterior ? end?.exterior?.pais : undefined,
      percentualTotalTributosSn: e.percentualTotalTributosSn,
    }) as DpsRequisicao['valores'],
    ibsCbs: semNulos({
      indFinal: servico.indFinal,
      cIndOp: servico.cIndOp ?? undefined,
      cst: servico.cst,
      cClassTrib: servico.cClassTrib,
    }) as DpsRequisicao['ibsCbs'],
  };
}
