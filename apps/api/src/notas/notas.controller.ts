import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ContaId } from '../auth/sessao.js';
import { ErroApiDto } from '../comum/erro.dto.js';
import { ApiParamId } from '../comum/param.js';
import { CriarNotaDto, ListarNotasQuery, NotaDetalheDto, NotaIdParams, PaginaNotasDto } from './dto.js';
import { NotasService } from './notas.service.js';

@ApiTags('notas')
@ApiCookieAuth('sessao')
@Controller('notas')
export class NotasController {
  constructor(private readonly servico: NotasService) {}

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
}
