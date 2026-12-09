import { BadGatewayException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadGatewayResponse, ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags,
} from '@nestjs/swagger';
import { ErroApiDto } from '../comum/erro.dto.js';
import { ApiParamId } from '../comum/param.js';
import { ContaId } from '../auth/sessao.js';
import { IdParams } from '../prestadores/dto.js';
import { ErroServicoExterno } from '../calculadoras/http.js';
import { ClassificacoesService } from './classificacoes.service.js';
import {
  AtualizarServicoDto, ClassificacaoOpcaoDto, ClassificacoesQuery, CriarServicoDto, IndicadorOperacaoDto, ListarServicosQuery, NbsOpcaoDto, NbsQuery, ServicoDto, TributacaoNacionalOpcaoDto, TributacaoNacionalQuery,
} from './dto.js';
import { INDICADORES_OPERACAO } from './indicadores-operacao.js';
import { buscarTributacaoNacional } from './tributacao-nacional.js';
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
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'cClassTrib desconhecido pela calculadora.' })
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

  @ApiOperation({
    summary: 'Busca na Lista Nacional de Serviços (cTribNac, 6 dígitos).',
    description: 'Lista local, versionada no repositório (a origem consta em `tributacao-nacional.json`). Busca por prefixo do código ou parte da descrição, sem acento. O cTribNac do serviço é validado contra ela.',
  })
  @ApiOkResponse({ type: TributacaoNacionalOpcaoDto, isArray: true })
  @Get('tributacao-nacional')
  tributacaoNacional(@Query() { q, limite }: TributacaoNacionalQuery) {
    return buscarTributacaoNacional(q, limite);
  }
}

@ApiTags('servicos')
@ApiCookieAuth('sessao')
@Controller('servicos')
export class ServicosController {
  constructor(private readonly servico: ServicosService) {}

  @ApiOperation({ summary: 'Cadastra um serviço de um Prestador da conta (nasce sem confirmação).' })
  @ApiCreatedResponse({ type: ServicoDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Formato inválido ou cClassTrib, cIndOp ou cTribNac inexistente nas listas oficiais.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador não existe ou é de outra conta.' })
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
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Get(':id')
  obter(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.obter(contaId, id);
  }

  @ApiOperation({
    summary: 'Atualiza o serviço.',
    description: 'Alterar NBS, cTribNac, cClassTrib, CST, cIndOp, cAtivSN ou tribISSQN zera `confirmadoEm`.',
  })
  @ApiOkResponse({ type: ServicoDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Formato inválido ou cClassTrib, cIndOp ou cTribNac inexistente nas listas oficiais.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Patch(':id')
  atualizar(@ContaId() contaId: string, @Param() { id }: IdParams, @Body() dto: AtualizarServicoDto) {
    return this.servico.atualizar(contaId, id, dto);
  }

  @ApiOperation({ summary: 'O usuário confirma a classificação atual; só serviço confirmado pode emitir nota.' })
  @ApiCreatedResponse({ type: ServicoDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'cClassTrib não consta mais na lista da calculadora.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Post(':id/confirmar')
  confirmar(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.confirmar(contaId, id);
  }

  @ApiOperation({ summary: 'Remove o serviço.' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ type: ErroApiDto, description: 'Há notas com este cadastro.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Delete(':id')
  @HttpCode(204)
  remover(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.remover(contaId, id);
  }
}
