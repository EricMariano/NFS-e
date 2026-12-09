import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags,
} from '@nestjs/swagger';
import { ErroApiDto } from '../comum/erro.dto.js';
import { ApiParamId } from '../comum/param.js';
import { ContaId } from '../auth/sessao.js';
import { AtualizarTomadorDto, CriarTomadorDto, ListarTomadoresQuery, TomadorDto, TomadorIdParams } from './dto.js';
import { TomadoresService } from './tomadores.service.js';

@ApiTags('tomadores')
@ApiCookieAuth('sessao')
@Controller('tomadores')
export class TomadoresController {
  constructor(private readonly servico: TomadoresService) {}

  @ApiOperation({ summary: 'Cadastra um Tomador (PJ nacional, PF ou exterior) na conta da sessão.' })
  @ApiCreatedResponse({ type: TomadorDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Documento inválido ou campos incompatíveis com o tipo (ex.: exterior sem endereço no exterior).' })
  @ApiConflictResponse({ type: ErroApiDto, description: 'CNPJ ou CPF já cadastrado nesta conta.' })
  @Post()
  criar(@ContaId() contaId: string, @Body() dto: CriarTomadorDto) {
    return this.servico.criar(contaId, dto);
  }

  @ApiOperation({ summary: 'Lista os Tomadores da conta (filtro opcional por tipo).' })
  @ApiOkResponse({ type: TomadorDto, isArray: true })
  @Get()
  listar(@ContaId() contaId: string, @Query() { tipo }: ListarTomadoresQuery) {
    return this.servico.listar(contaId, tipo);
  }

  @ApiOperation({ summary: 'Detalha um Tomador.' })
  @ApiOkResponse({ type: TomadorDto })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Get(':id')
  obter(@ContaId() contaId: string, @Param() { id }: TomadorIdParams) {
    return this.servico.obter(contaId, id);
  }

  @ApiOperation({ summary: 'Atualiza o Tomador (o tipo não muda; as regras do tipo valem para o resultado).' })
  @ApiOkResponse({ type: TomadorDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Formato inválido ou resultado incompatível com o tipo.' })
  @ApiConflictResponse({ type: ErroApiDto, description: 'CNPJ ou CPF já cadastrado nesta conta.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Patch(':id')
  atualizar(@ContaId() contaId: string, @Param() { id }: TomadorIdParams, @Body() dto: AtualizarTomadorDto) {
    return this.servico.atualizar(contaId, id, dto);
  }

  @ApiOperation({ summary: 'Remove o Tomador.' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ type: ErroApiDto, description: 'Há notas com este cadastro.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Delete(':id')
  @HttpCode(204)
  remover(@ContaId() contaId: string, @Param() { id }: TomadorIdParams) {
    return this.servico.remover(contaId, id);
  }
}
