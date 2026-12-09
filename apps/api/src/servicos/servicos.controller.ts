import { BadGatewayException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadGatewayResponse, ApiBadRequestResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags,
} from '@nestjs/swagger';
import { ContaId } from '../auth/sessao.js';
import { IdParams } from '../prestadores/dto.js';
import { ErroServicoExterno } from '../calculadoras/http.js';
import { ClassificacoesService } from './classificacoes.service.js';
import {
  AtualizarServicoDto, ClassificacaoOpcaoDto, ClassificacoesQuery, CriarServicoDto, IndicadorOperacaoDto, ListarServicosQuery, NbsOpcaoDto, NbsQuery, ServicoDto,
} from './dto.js';
import { INDICADORES_OPERACAO } from './indicadores-operacao.js';
import { ServicosService } from './servicos.service.js';

/** Calculadora fora do ar ou com erro vira 502; 404 dela (código desconhecido) vira 404. */
async function traduzindo<T>(chamada: Promise<T>): Promise<T> {
  try {
    return await chamada;
  } catch (e) {
    if (e instanceof ErroServicoExterno) {
      if (e.status === 404) throw new NotFoundException('Código não encontrado na calculadora.');
      throw new BadGatewayException({ servico: e.servico, status: e.status });
    }
    if (e instanceof TypeError || (e as Error)?.name === 'TimeoutError') throw new BadGatewayException({ servico: 'calculadora-regular', status: 0 });
    throw e;
  }
}

/** Opções para preencher a classificação, lidas dos dados abertos da calculadora do regime regular. */
@ApiTags('servicos')
@ApiCookieAuth('sessao')
@Controller('servicos/apoio')
export class ServicosApoioController {
  constructor(private readonly classificacoes: ClassificacoesService) {}

  @ApiOperation({
    summary: 'Lista as classificações tributárias (cClassTrib + CST) aplicáveis à NFS-e.',
    description: 'Vem da calculadora do regime regular, em cache por algumas horas. Com `nbs`, só as aplicáveis àquele NBS.',
  })
  @ApiOkResponse({ type: ClassificacaoOpcaoDto, isArray: true })
  @ApiBadGatewayResponse({ description: 'Calculadora indisponível.' })
  @Get('classificacoes')
  classificacoesDisponiveis(@Query() { nbs }: ClassificacoesQuery) {
    return traduzindo(nbs ? this.classificacoes.classificacoesDoNbs(nbs) : this.classificacoes.classificacoes());
  }

  @ApiOperation({
    summary: 'Lista NBS (código e descrição), com busca por texto.',
    description: 'Com `cClassTrib`, só os NBS aplicáveis àquela classificação. Máximo de 500 itens por resposta.',
  })
  @ApiOkResponse({ type: NbsOpcaoDto, isArray: true })
  @ApiBadGatewayResponse({ description: 'Calculadora indisponível.' })
  @ApiNotFoundResponse({ description: 'cClassTrib desconhecido pela calculadora.' })
  @Get('nbs')
  nbs(@Query() { q, cClassTrib, limite }: NbsQuery) {
    return traduzindo(this.classificacoes.nbs({ q, cClassTrib, limite }));
  }

  @ApiOperation({
    summary: 'Lista os indicadores de operação (cIndOp) do Anexo VII da NFS-e.',
    description: 'Lista local, versionada no repositório (a origem consta em `indicadores-operacao.json`). O cIndOp do serviço é validado contra ela.',
  })
  @ApiOkResponse({ type: IndicadorOperacaoDto, isArray: true })
  @Get('indicadores-operacao')
  indicadoresOperacao() {
    return INDICADORES_OPERACAO;
  }
}

@ApiTags('servicos')
@ApiCookieAuth('sessao')
@Controller('servicos')
export class ServicosController {
  constructor(private readonly servico: ServicosService) {}

  @ApiOperation({ summary: 'Cadastra um serviço de um Prestador da conta (nasce sem confirmação).' })
  @ApiCreatedResponse({ type: ServicoDto })
  @ApiBadRequestResponse({ description: 'Formato inválido ou cClassTrib ou cIndOp inexistente nas listas oficiais.' })
  @ApiNotFoundResponse({ description: 'Prestador não existe ou é de outra conta.' })
  @Post()
  criar(@ContaId() contaId: string, @Body() dto: CriarServicoDto) {
    return this.servico.criar(contaId, dto);
  }

  @ApiOperation({ summary: 'Lista os serviços da conta (filtro opcional por Prestador).' })
  @ApiOkResponse({ type: ServicoDto, isArray: true })
  @Get()
  listar(@ContaId() contaId: string, @Query() { prestadorId }: ListarServicosQuery) {
    return this.servico.listar(contaId, prestadorId);
  }

  @ApiOperation({ summary: 'Detalha um serviço.' })
  @ApiOkResponse({ type: ServicoDto })
  @ApiNotFoundResponse({ description: 'Não existe ou é de outra conta.' })
  @Get(':id')
  obter(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.obter(contaId, id);
  }

  @ApiOperation({
    summary: 'Atualiza o serviço.',
    description: 'Alterar NBS, cTribNac, cClassTrib, CST, cIndOp, cAtivSN ou tribISSQN zera `confirmadoEm`.',
  })
  @ApiOkResponse({ type: ServicoDto })
  @ApiBadRequestResponse({ description: 'Formato inválido ou cClassTrib ou cIndOp inexistente nas listas oficiais.' })
  @ApiNotFoundResponse({ description: 'Não existe ou é de outra conta.' })
  @Patch(':id')
  atualizar(@ContaId() contaId: string, @Param() { id }: IdParams, @Body() dto: AtualizarServicoDto) {
    return this.servico.atualizar(contaId, id, dto);
  }

  @ApiOperation({ summary: 'O usuário confirma a classificação atual; só serviço confirmado pode emitir nota.' })
  @ApiCreatedResponse({ type: ServicoDto })
  @ApiBadRequestResponse({ description: 'cClassTrib não consta mais na lista da calculadora.' })
  @ApiNotFoundResponse({ description: 'Não existe ou é de outra conta.' })
  @Post(':id/confirmar')
  confirmar(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.confirmar(contaId, id);
  }

  @ApiOperation({ summary: 'Remove o serviço.' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Não existe ou é de outra conta.' })
  @Delete(':id')
  @HttpCode(204)
  remover(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.remover(contaId, id);
  }
}
