import { Injectable } from '@nestjs/common';
import { CalculadoraRegularClient, type ClassificacaoCalculadora, type ItemCodigoDescricao } from '../calculadoras/calculadora-regular.client.js';
import { ErroServicoExterno } from '../calculadoras/http.js';

/** Tipo de DF-e da NFS-e (`tpDoc` 91) nas classificações da calculadora. */
const TIPO_DFE_NFSE = 91;
const TTL_PADRAO_MS = 6 * 60 * 60 * 1000;

export type ClassificacaoOpcao = {
  cClassTrib: string;
  cst: string;
  descricao: string;
  tratamento: string;
  percentualReducaoCbs: string;
  percentualReducaoIbsUf: string;
  percentualReducaoIbsMun: string;
  exigeGrupoDesoneracao: boolean;
};

/** Data de hoje em Brasília (yyyy-MM-dd): é a vigência que a calculadora consulta. */
export const hojeBrasilia = (agora = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(agora);

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * Opções de classificação e NBS lidas dos dados abertos da calculadora do regime regular,
 * com cache em memória por data e TTL. Falha de carga não fica em cache.
 */
@Injectable()
export class ClassificacoesService {
  private readonly cache = new Map<string, { expira: number; valor: Promise<unknown> }>();
  ttlMs = TTL_PADRAO_MS;
  agora: () => number = () => Date.now();

  constructor(private readonly calculadora: CalculadoraRegularClient) {}

  limparCache() {
    this.cache.clear();
  }

  private lembrar<T>(chave: string, carregar: () => Promise<T>): Promise<T> {
    const atual = this.cache.get(chave);
    if (atual && atual.expira > this.agora()) return atual.valor as Promise<T>;
    const valor = carregar();
    this.cache.set(chave, { expira: this.agora() + this.ttlMs, valor });
    valor.catch(() => {
      if (this.cache.get(chave)?.valor === valor) this.cache.delete(chave);
    });
    return valor;
  }

  /** cClassTrib aplicáveis à NFS-e, com CST (os 3 primeiros dígitos do cClassTrib, regra E0959). */
  classificacoes(): Promise<ClassificacaoOpcao[]> {
    const data = hojeBrasilia();
    return this.lembrar(`classificacoes:${data}`, async () => {
      const todas = await this.calculadora.classificacoesCbsIbs(data);
      return todas
        .filter((c: ClassificacaoCalculadora) => c.tiposDfeClassificacao?.some((t) => t.tipo === TIPO_DFE_NFSE))
        .map((c) => ({
          cClassTrib: c.codigo,
          cst: c.codigo.slice(0, 3),
          descricao: c.descricao,
          tratamento: c.descricaoTratamentoTributario,
          percentualReducaoCbs: String(c.percentualReducaoCbs),
          percentualReducaoIbsUf: String(c.percentualReducaoIbsUf),
          percentualReducaoIbsMun: String(c.percentualReducaoIbsMun),
          exigeGrupoDesoneracao: c.exigeGrupoDesoneracao,
        }))
        .sort((a, b) => a.cClassTrib.localeCompare(b.cClassTrib));
    });
  }

  /** cClassTrib aplicáveis a um NBS (filtra a lista de NFS-e). */
  async classificacoesDoNbs(nbs: string): Promise<ClassificacaoOpcao[]> {
    const data = hojeBrasilia();
    const [todas, codigos] = await Promise.all([
      this.classificacoes(),
      this.lembrar(`classificacoes-nbs:${data}:${nbs}`, () => this.calculadora.classificacoesPorNbs(nbs, data)),
    ]);
    const aplicaveis = new Set(codigos);
    return todas.filter((c) => aplicaveis.has(c.cClassTrib));
  }

  private nbsTodos(): Promise<ItemCodigoDescricao[]> {
    const data = hojeBrasilia();
    return this.lembrar(`nbs:${data}`, () => this.calculadora.nbsLista(data));
  }

  /** NBS (código e descrição), opcionalmente os aplicáveis a um cClassTrib e/ou filtrados por texto (código ou descrição). */
  async nbs(filtro: { cClassTrib?: string; q?: string; limite?: number } = {}): Promise<ItemCodigoDescricao[]> {
    const data = hojeBrasilia();
    const base = filtro.cClassTrib
      ? await this.lembrar(`nbs-aplicaveis:${data}:${filtro.cClassTrib}`, () => this.calculadora.nbsAplicaveis(filtro.cClassTrib!, data))
      : await this.nbsTodos();
    const q = filtro.q ? semAcento(filtro.q.trim()) : '';
    const lista = q ? base.filter((n) => n.codigo.startsWith(q) || semAcento(n.descricao).includes(q)) : base;
    return lista.slice(0, filtro.limite ?? 50);
  }

  /**
   * O cClassTrib existe na lista da NFS-e? `null` quando a calculadora está indisponível
   * (a validação de formato continua valendo; a lista só confere quando dá).
   */
  async classificacaoExiste(cClassTrib: string): Promise<boolean | null> {
    try {
      return (await this.classificacoes()).some((c) => c.cClassTrib === cClassTrib);
    } catch (e) {
      if (e instanceof ErroServicoExterno || e instanceof TypeError || (e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError') return null;
      throw e;
    }
  }
}
