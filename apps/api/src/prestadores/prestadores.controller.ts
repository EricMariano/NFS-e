import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags,
} from '@nestjs/swagger';
import { ContaId } from '../auth/sessao.js';
import { AtualizarPrestadorDto, CriarPrestadorDto, IdParams, PrestadorDto } from './dto.js';
import { PrestadoresService } from './prestadores.service.js';

@ApiTags('prestadores')
@ApiCookieAuth('sessao')
@Controller('prestadores')
export class PrestadoresController {
  constructor(private readonly servico: PrestadoresService) {}

  @ApiOperation({ summary: 'Cadastra um Prestador na conta da sessão.' })
  @ApiCreatedResponse({ type: PrestadorDto })
  @ApiBadRequestResponse({ description: 'Dados inválidos (CNPJ, município IBGE etc.).' })
  @ApiConflictResponse({ description: 'CNPJ já cadastrado nesta conta.' })
  @Post()
  criar(@ContaId() contaId: string, @Body() dto: CriarPrestadorDto) {
    return this.servico.criar(contaId, dto);
  }

  @ApiOperation({ summary: 'Lista os Prestadores da conta.' })
  @ApiOkResponse({ type: PrestadorDto, isArray: true })
  @Get()
  listar(@ContaId() contaId: string) {
    return this.servico.listar(contaId);
  }

  @ApiOperation({ summary: 'Detalha um Prestador.' })
  @ApiOkResponse({ type: PrestadorDto })
  @ApiNotFoundResponse({ description: 'Não existe ou é de outra conta.' })
  @Get(':id')
  obter(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.obter(contaId, id);
  }

  @ApiOperation({ summary: 'Atualiza campos do Prestador (o CNPJ não muda).' })
  @ApiOkResponse({ type: PrestadorDto })
  @ApiNotFoundResponse({ description: 'Não existe ou é de outra conta.' })
  @Patch(':id')
  atualizar(@ContaId() contaId: string, @Param() { id }: IdParams, @Body() dto: AtualizarPrestadorDto) {
    return this.servico.atualizar(contaId, id, dto);
  }

  @ApiOperation({ summary: 'Remove o Prestador.' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Não existe ou é de outra conta.' })
  @Delete(':id')
  @HttpCode(204)
  remover(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.remover(contaId, id);
  }
}
