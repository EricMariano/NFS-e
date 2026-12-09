import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { Decimal } from 'decimal.js';
import { DB, type Db } from '../db/db.module.js';
import { notas } from '../db/schema.js';
import { montarDps } from '../emissor/dps.js';
import { EmissorClient, ErroEmissor, type ErroRejeicao, type RespostaEmissao } from '../emissor/emissor.client.js';
import { extrairIbsCbsOficial } from '../emissor/nfse-xml.js';
import type { FotografiaNotaDto } from '../notas/dto.js';
import { PreviaIbsCbsService } from '../notas/previa-ibs-cbs.service.js';
import { AliquotaEfetivaService } from '../simples/aliquota-efetiva.service.js';
import type { JobEmissao } from './config.js';
import { ProcessadorEmissao } from './processador-emissao.js';

type Nota = typeof notas.$inferSelect;
type ErroNota = { codigo: string; descricao: string; complemento?: string | null };

/** Estados em que o job não faz mais nada: a nota já tem resultado definitivo. */
const ESTADOS_FINAIS = ['emitida', 'rejeitada', 'erro'] as const;
const ESTADOS_ABERTOS = ['enfileirada', 'processando'] as const;

/**
 * Emissão de verdade (F4.3): carrega a nota, monta a DPS da fotografia, calcula a prévia de IBS/CBS
 * (informativa), chama `POST /emissoes` no emissor e grava o resultado. Falha transitória lança erro
 * (o BullMQ retenta com backoff); rejeição e conflitos são definitivos e não retentam.
 * Logs só com identificadores da nota: nunca XML, certificado nem documento do Tomador.
 */
@Injectable()
export class ProcessadorEmissaoNfse extends ProcessadorEmissao {
  private readonly log = new Logger(ProcessadorEmissaoNfse.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly emissor: EmissorClient,
    private readonly previa: PreviaIbsCbsService,
    private readonly aliquotas: AliquotaEfetivaService,
  ) {
    super();
  }

  async processar(job: JobEmissao): Promise<void> {
    const [nota] = await this.db.select().from(notas).where(eq(notas.id, job.notaId));
    if (!nota) {
      this.log.warn(`Job ${job.idDps}: nota ${job.notaId} não existe; nada a fazer.`);
      return;
    }
    if ((ESTADOS_FINAIS as readonly string[]).includes(nota.status)) {
      this.log.log(`Job ${job.idDps}: nota ${nota.id} já está ${nota.status}; encerrado sem chamar o emissor.`);
      return;
    }

    await this.atualizar(nota.id, { status: 'processando' });
    const fotografia = nota.fotografia as FotografiaNotaDto;
    const certificadoId = fotografia.prestador.certificadoId;
    if (!certificadoId) return this.falhaDefinitiva(nota, [{ codigo: 'PRESTADOR_SEM_CERTIFICADO', descricao: 'O Prestador não tinha certificado A1 quando a nota foi criada.' }]);

    // pTotTribSN fica gravado na nota: o reenvio tem de levar o mesmo conteúdo (o emissor recusa conteúdo diferente para o mesmo Id).
    let percentual = nota.pTotTribSn;
    if (!percentual) {
      try {
        percentual = await this.percentualTotalTributos(nota, fotografia);
      } catch (e) {
        if (e instanceof HttpException && e.getStatus() === 422) {
          const r = e.getResponse() as { codigo?: string; message?: string };
          return this.falhaDefinitiva(nota, [{ codigo: r.codigo ?? 'ALIQUOTA_EFETIVA_INDISPONIVEL', descricao: `Não foi possível calcular a alíquota efetiva do Simples para a DPS: ${r.message ?? ''}`.trim() }]);
        }
        throw e;
      }
      await this.atualizar(nota.id, { pTotTribSn: percentual });
    }

    // Prévia informativa: nunca bloqueia a emissão (o serviço não lança; falha vira motivo).
    if (!nota.ibsCbsPrevia) {
      const prev = await this.previa.calcular({
        contaId: nota.contaId,
        prestador: fotografia.prestador,
        servico: fotografia.servico,
        competencia: nota.competencia,
        valorServico: nota.valorServico,
        referencia: nota.idDps,
      });
      await this.atualizar(nota.id, { ibsCbsPrevia: prev });
    }

    const dps = montarDps({
      fotografia,
      competencia: nota.competencia,
      descricao: nota.descricao,
      valorServico: nota.valorServico,
      serie: nota.serie,
      numero: nota.numero,
      dhEmi: nota.dhEmi,
      percentualTotalTributosSn: percentual,
    });

    // Falha transitória lança ErroEmissor: sobe para o BullMQ retentar.
    const r = await this.emissor.emitir(certificadoId, dps);
    switch (r.tipo) {
      case 'emitida':
        return this.gravarEmitida(nota, r.resposta);
      case 'rejeitada':
        return this.falhaDefinitiva(nota, r.resposta.errosSefin.map(paraErroNota), 'rejeitada');
      case 'conflito_numeracao':
        return this.falhaDefinitiva(nota, [
          {
            codigo: 'DPS_NUMERO_JA_USADO',
            descricao: 'O número desta DPS já foi usado por outra operação com conteúdo diferente.',
            complemento: r.resposta.camposDivergentes.length ? `Campos divergentes: ${r.resposta.camposDivergentes.join(', ')}` : null,
          },
        ]);
      case 'conteudo_divergente':
        // Bug: o conteúdo mudou para o mesmo Id. Não retenta.
        return this.falhaDefinitiva(nota, [{ codigo: 'DPS_CONTEUDO_DIVERGENTE', descricao: 'O conteúdo da DPS mudou depois do primeiro envio com o mesmo Id.' }]);
      case 'dps_invalida':
        return this.falhaDefinitiva(
          nota,
          r.erros.length
            ? r.erros.map((x) => ({ codigo: 'DPS_INVALIDA', descricao: x.mensagem, complemento: x.campo }))
            : [{ codigo: 'DPS_INVALIDA', descricao: 'O emissor recusou os dados da DPS.' }],
        );
      case 'recusada':
        return this.falhaDefinitiva(nota, [{ codigo: r.codigo ?? 'EMISSOR_RECUSOU', descricao: `O emissor recusou a requisição (HTTP ${r.status}).` }]);
    }
  }

  /** Última tentativa falhou: a nota sai de `processando` com o último motivo. Não mexe em nota que já tem resultado. */
  async aoEsgotarTentativas(job: JobEmissao, erro: Error): Promise<void> {
    const motivo = erro instanceof ErroEmissor ? erro.message : `falha interna (${erro.constructor.name})`;
    const erros: ErroNota[] = [{ codigo: 'EMISSAO_TENTATIVAS_ESGOTADAS', descricao: `Esgotadas as tentativas de emissão. Último motivo: ${motivo}.` }];
    await this.db
      .update(notas)
      .set({ status: 'erro', errosSefin: erros, atualizadoEm: new Date() })
      .where(and(eq(notas.id, job.notaId), inArray(notas.status, [...ESTADOS_ABERTOS])));
    this.log.error(`Job ${job.idDps}: tentativas esgotadas (${motivo}).`);
  }

  /** pTotTribSN: alíquota efetiva do anexo aplicado na competência, com 2 casas (TSDec2V2). */
  private async percentualTotalTributos(nota: Nota, f: FotografiaNotaDto): Promise<string> {
    const cAtiv = f.servico.cAtivSN === null || f.servico.cAtivSN === undefined ? undefined : String(f.servico.cAtivSN).padStart(2, '0');
    const c = await this.aliquotas.calcular(nota.contaId, nota.prestadorId, nota.competencia.slice(0, 7), cAtiv);
    const anexo = (c.memoria.anexoAplicado ?? f.prestador.anexoPadrao) as 'I';
    return new Decimal(c.memoria.anexos[anexo].aliquotaEfetiva).toFixed(2, Decimal.ROUND_HALF_UP);
  }

  private async gravarEmitida(nota: Nota, r: RespostaEmissao) {
    await this.atualizar(nota.id, {
      status: 'emitida',
      chaveAcesso: r.chaveAcesso,
      numeroNfse: r.numero,
      chaveObjeto: r.chaveObjeto,
      sha256: r.sha256,
      errosSefin: null,
      emitidaEm: r.emitidaEm ? new Date(r.emitidaEm) : new Date(),
    });
    this.log.log(`Nota ${nota.id} emitida (NFS-e ${r.numero ?? '?'}).`);
    // Valores oficiais de IBS/CBS: vêm no XML da NFS-e, calculados pela Sefin. Não bloqueia a nota já emitida.
    try {
      const oficial = extrairIbsCbsOficial(await this.emissor.obterXml(nota.idDps));
      if (oficial) await this.atualizar(nota.id, { ibsCbsOficial: oficial });
    } catch (e) {
      this.log.warn(`Nota ${nota.id}: não foi possível ler o IBS/CBS oficial do XML (${e instanceof ErroEmissor ? e.message : (e as Error).constructor.name}).`);
    }
  }

  private async falhaDefinitiva(nota: Nota, erros: ErroNota[], status: 'rejeitada' | 'erro' = 'erro') {
    await this.atualizar(nota.id, { status, errosSefin: erros });
    this.log.warn(`Nota ${nota.id} ${status}: ${erros.map((e) => e.codigo).join(', ')}.`);
  }

  private async atualizar(id: string, valores: Partial<typeof notas.$inferInsert>) {
    await this.db
      .update(notas)
      .set({ ...valores, atualizadoEm: new Date() })
      .where(eq(notas.id, id));
  }
}

const paraErroNota = (e: ErroRejeicao): ErroNota => ({ codigo: e.codigo ?? 'SEFIN', descricao: e.descricao ?? 'Rejeitada pela Sefin.', complemento: e.complemento });
