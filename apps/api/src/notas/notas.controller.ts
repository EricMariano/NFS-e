import { Body, Controller, Get, HttpCode, Param, Post, Query, StreamableFile } from '@nestjs/common';
import {
  ApiBadGatewayResponse, ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiInternalServerErrorResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ContaId } from '../auth/sessao.js';
import { ErroApiDto } from '../comum/erro.dto.js';
import { ApiParamId } from '../comum/param.js';
import { CriarNotaDto, ListarNotasQuery, NotaDetalheDto, NotaIdParams, PaginaNotasDto, PreviaIbsCbsDto } from './dto.js';
import { DocumentosNotaService } from './documentos.service.js';
import { NotasService } from './notas.service.js';

@ApiTags('notas')
@ApiCookieAuth('sessao')
@Controller('notas')
export class NotasController {
  constructor(
    private readonly servico: NotasService,
    private readonly documentos: DocumentosNotaService,
  ) {}

  @ApiOperation({
    summary: 'Cria uma nota e a enfileira para emissão.',
    description:
      'Reserva a série e o número da DPS, grava a nota (status `enfileirada`, com fotografia de Prestador, Tomador e Serviço) e o evento do outbox na mesma transação. A emissão é assíncrona: acompanhe o status em `GET /notas/{id}`.',
  })
  @ApiCreatedResponse({ type: NotaDetalheDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Dados inválidos (valor, competência, ids).' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador, Tomador ou Serviço inexistente ou de outra conta.' })
  @ApiConflictResponse({ type: ErroApiDto, description: 'Id da DPS já existe (mesmo CNPJ de Prestador em outra conta).' })
  @ApiUnprocessableEntityResponse({
    type: ErroApiDto,
    description:
      'Regra de negócio. Campo `codigo`: PRESTADOR_SEM_CERTIFICADO, CERTIFICADO_VENCIDO, SERVICO_NAO_CONFIRMADO, SERVICO_DE_OUTRO_PRESTADOR, TOMADOR_IGUAL_AO_PRESTADOR, COMPETENCIA_FUTURA.',
  })
  @Post()
  criar(@ContaId() contaId: string, @Body() dto: CriarNotaDto) {
    return this.servico.criar(contaId, dto);
  }

  @ApiOperation({
    summary: 'Prévia de IBS/CBS da nota, sem gravar nada.',
    description:
      'Mesmo corpo e mesma validação de `POST /notas`, mas não reserva número nem enfileira. Devolve CBS, IBS e total calculados na calculadora oficial do Simples, ou `disponivel: false` com o `motivo` (ex.: em 2026 o Simples não recolhe IBS/CBS na NFS-e). É informativa: o valor oficial vem na NFS-e emitida.',
  })
  @ApiOkResponse({ type: PreviaIbsCbsDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Dados inválidos (valor, competência, ids).' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador, Tomador ou Serviço inexistente ou de outra conta.' })
  @ApiUnprocessableEntityResponse({ type: ErroApiDto, description: 'Mesmas regras de negócio de `POST /notas`.' })
  @Post('previa')
  @HttpCode(200)
  previa(@ContaId() contaId: string, @Body() dto: CriarNotaDto) {
    return this.servico.previa(contaId, dto);
  }

  @ApiOperation({ summary: 'Lista as notas da conta, mais recentes primeiro, com filtros e paginação.' })
  @ApiOkResponse({ type: PaginaNotasDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Filtro ou paginação inválidos.' })
  @Get()
  listar(@ContaId() contaId: string, @Query() q: ListarNotasQuery) {
    return this.servico.listar(contaId, q);
  }

  @ApiOperation({ summary: 'Detalha uma nota, com a fotografia dos cadastros usados.' })
  @ApiOkResponse({ type: NotaDetalheDto })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Get(':id')
  obter(@ContaId() contaId: string, @Param() { id }: NotaIdParams) {
    return this.servico.obter(contaId, id);
  }

  @ApiOperation({
    summary: 'Baixa o XML da NFS-e emitida.',
    description: 'Só para nota `emitida`. O emissor confere o SHA-256 gravado antes de devolver o XML. Nome do arquivo: `<chaveAcesso>.xml`.',
  })
  @ApiOkResponse({
    description: 'XML da NFS-e (Content-Disposition: attachment).',
    content: { 'application/xml': { schema: { type: 'string', format: 'binary' } } },
  })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Nota inexistente ou de outra conta; ou, com `codigo` XML_NAO_ENCONTRADO, XML ausente no emissor.' })
  @ApiConflictResponse({ type: ErroApiDto, description: '`codigo` NOTA_NAO_EMITIDA: a nota ainda não tem NFS-e.' })
  @ApiInternalServerErrorResponse({ type: ErroApiDto, description: '`codigo` XML_INTEGRIDADE: o hash do XML guardado não confere.' })
  @ApiBadGatewayResponse({ type: ErroApiDto, description: '`codigo` EMISSOR_INDISPONIVEL.' })
  @ApiParamId()
  @Get(':id/xml')
  async xml(@ContaId() contaId: string, @Param() { id }: NotaIdParams) {
    const a = await this.documentos.xml(contaId, id);
    return new StreamableFile(a.conteudo, { type: 'application/xml', disposition: `attachment; filename="${a.nome}"` });
  }

  @ApiOperation({
    summary: 'Baixa o DANFSe (PDF) da NFS-e emitida.',
    description: 'Só para nota `emitida`. Gera o PDF a cada pedido a partir do XML conferido, sem cache. Nome do arquivo: `<chaveAcesso>.pdf`.',
  })
  @ApiOkResponse({
    description: 'DANFSe em PDF (Content-Disposition: attachment).',
    content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
  })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Nota inexistente ou de outra conta; ou, com `codigo` XML_NAO_ENCONTRADO, XML ausente no emissor.' })
  @ApiConflictResponse({ type: ErroApiDto, description: '`codigo` NOTA_NAO_EMITIDA: a nota ainda não tem NFS-e.' })
  @ApiInternalServerErrorResponse({ type: ErroApiDto, description: '`codigo` XML_INTEGRIDADE: o hash do XML guardado não confere.' })
  @ApiBadGatewayResponse({ type: ErroApiDto, description: '`codigo` EMISSOR_INDISPONIVEL ou DANFSE_INDISPONIVEL.' })
  @ApiParamId()
  @Get(':id/danfse')
  async danfse(@ContaId() contaId: string, @Param() { id }: NotaIdParams) {
    const a = await this.documentos.pdf(contaId, id);
    return new StreamableFile(a.conteudo, { type: 'application/pdf', disposition: `attachment; filename="${a.nome}"` });
  }
}
