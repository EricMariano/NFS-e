import { BadGatewayException, ConflictException, HttpException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { DanfseClient } from '../danfse/danfse.client.js';
import { EmissorClient, ErroEmissor } from '../emissor/emissor.client.js';
import { NotasService } from './notas.service.js';

export interface Arquivo {
  conteudo: Buffer;
  nome: string;
}

const erro = (status: number, codigo: string, message: string, error: string) => new HttpException({ statusCode: status, codigo, message, error }, status);

/** XML e DANFSe de uma nota emitida. Nada fica em disco: o XML vem do emissor a cada pedido. */
@Injectable()
export class DocumentosNotaService {
  constructor(
    private readonly notas: NotasService,
    private readonly emissor: EmissorClient,
    private readonly danfse: DanfseClient,
  ) {}

  /** XML conferido (SHA-256) pelo emissor; o nome do arquivo é a chave de acesso. */
  async xml(contaId: string, id: string): Promise<Arquivo> {
    const nota = await this.notas.obter(contaId, id);
    if (nota.status !== 'emitida') throw new ConflictException({ statusCode: 409, codigo: 'NOTA_NAO_EMITIDA', message: 'A nota ainda não foi emitida.', error: 'Conflict' });
    let conteudo: Buffer;
    try {
      conteudo = await this.emissor.obterXml(nota.idDps);
    } catch (e) {
      throw this.traduzir(e);
    }
    return { conteudo, nome: `${nota.chaveAcesso ?? nota.idDps}.xml` };
  }

  async pdf(contaId: string, id: string): Promise<Arquivo> {
    const xml = await this.xml(contaId, id);
    try {
      return { conteudo: await this.danfse.gerarPdf(xml.conteudo), nome: xml.nome.replace(/\.xml$/, '.pdf') };
    } catch {
      throw new BadGatewayException({ statusCode: 502, codigo: 'DANFSE_INDISPONIVEL', message: 'Não foi possível gerar o DANFSe agora. Tente novamente em instantes.', error: 'Bad Gateway' });
    }
  }

  /** Só códigos fixos: nunca repassa o corpo do emissor. */
  private traduzir(e: unknown): HttpException {
    if (e instanceof ErroEmissor) {
      if (e.status === 404) return new NotFoundException({ statusCode: 404, codigo: 'XML_NAO_ENCONTRADO', message: 'O XML desta nota não foi encontrado.', error: 'Not Found' });
      if (e.status === 500 && e.codigo === 'XML_HASH_DIVERGENTE') {
        return new InternalServerErrorException({ statusCode: 500, codigo: 'XML_INTEGRIDADE', message: 'Falha de integridade no XML armazenado. O suporte foi acionado.', error: 'Internal Server Error' });
      }
    }
    return erro(502, 'EMISSOR_INDISPONIVEL', 'Serviço de emissão indisponível. Tente novamente em instantes.', 'Bad Gateway');
  }
}
