import { Body, Controller, Delete, Get, HttpCode, Param, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiCookieAuth, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags, ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ContaId } from '../auth/sessao.js';
import { ErroApiDto } from '../comum/erro.dto.js';
import { ApiParamId } from '../comum/param.js';
import { AliquotaEfetivaService } from './aliquota-efetiva.service.js';
import {
  AliquotaEfetivaDto, CompetenciaParams, CompetenciaQuery, ConferenciaDasDto, IntervaloQuery, MovimentoDto, PrestadorIdParams, SalvarConferenciaDasDto, SalvarMovimentoDto, SugestaoReceitaDto,
} from './dto.js';
import { MovimentosService } from './movimentos.service.js';

const ApiParamCompetencia = () => ApiParam({ name: 'competencia', type: String, example: '2027-03', description: 'Competência, AAAA-MM.' });

@ApiTags('simples')
@ApiCookieAuth('sessao')
@Controller('prestadores')
export class SimplesController {
  constructor(
    private readonly movimentos: MovimentosService,
    private readonly aliquota: AliquotaEfetivaService,
  ) {}

  @ApiOperation({ summary: 'Lista a receita e a folha lançadas por mês, em ordem de competência, com intervalo opcional.' })
  @ApiOkResponse({ type: MovimentoDto, isArray: true })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Intervalo inválido.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador não existe ou é de outra conta.' })
  @ApiParamId()
  @Get(':id/movimentos')
  listar(@ContaId() contaId: string, @Param() { id }: PrestadorIdParams, @Query() q: IntervaloQuery) {
    return this.movimentos.listar(contaId, id, q.de, q.ate);
  }

  @ApiOperation({
    summary: 'Sugere a receita do mês pela soma das NFS-e emitidas.',
    description: 'Soma `valorServico` das notas `emitida` do Prestador com data de emissão no mês. Só sugere: nada é gravado; o usuário decide se usa (`PUT` com `origemReceita: notas`).',
  })
  @ApiOkResponse({ type: SugestaoReceitaDto })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador não existe ou é de outra conta.' })
  @ApiParamId()
  @ApiParamCompetencia()
  @Get(':id/movimentos/:competencia/sugestao')
  sugerir(@ContaId() contaId: string, @Param() { id, competencia }: CompetenciaParams) {
    return this.movimentos.sugerirReceita(contaId, id, competencia);
  }

  @ApiOperation({ summary: 'Lança (ou substitui) a receita e a folha de um mês.' })
  @ApiOkResponse({ type: MovimentoDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Valores ou competência inválidos.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador não existe ou é de outra conta.' })
  @ApiParamId()
  @ApiParamCompetencia()
  @Put(':id/movimentos/:competencia')
  salvar(@ContaId() contaId: string, @Param() { id, competencia }: CompetenciaParams, @Body() dto: SalvarMovimentoDto) {
    return this.movimentos.salvar(contaId, id, competencia, dto);
  }

  @ApiOperation({ summary: 'Remove o lançamento de um mês (o mês volta a contar como sem lançamento).' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador ou lançamento inexistente, ou de outra conta.' })
  @ApiParamId()
  @ApiParamCompetencia()
  @Delete(':id/movimentos/:competencia')
  @HttpCode(204)
  remover(@ContaId() contaId: string, @Param() { id, competencia }: CompetenciaParams) {
    return this.movimentos.remover(contaId, id, competencia);
  }

  @ApiOperation({
    summary: 'Calcula a alíquota efetiva do Simples do Prestador numa competência (ADR 0001).',
    description:
      'Monta RBT12 e folha a partir dos lançamentos mensais e das datas do cadastro. Devolve `aliquotasEfetivas` (formato da calculadora; ausente em 2026), a memória de cálculo, os meses sem lançamento, avisos e, se o usuário informou o extrato do DAS, a conferência.',
  })
  @ApiOkResponse({ type: AliquotaEfetivaDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Competência inválida.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador não existe ou é de outra conta.' })
  @ApiUnprocessableEntityResponse({
    type: ErroApiDto,
    description: 'Campo `codigo`: FORA_DO_ESCOPO (RBT12 acima de R$ 3,6 milhões), ACIMA_DO_LIMITE_EPP (acima de R$ 4,8 milhões) ou ENTRADA_INVALIDA.',
  })
  @ApiParamId()
  @Get(':id/aliquota-efetiva')
  aliquotaEfetiva(@ContaId() contaId: string, @Param() { id }: PrestadorIdParams, @Query() q: CompetenciaQuery) {
    return this.aliquota.detalhar(contaId, id, q.competencia);
  }

  @ApiOperation({
    summary: 'Informa a alíquota efetiva do extrato do DAS de uma competência.',
    description: 'Só para conferência: a diferença aparece em `GET aliquota-efetiva` e não altera o cálculo.',
  })
  @ApiOkResponse({ type: ConferenciaDasDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Alíquota inválida (0 a 100, até 4 casas).' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador não existe ou é de outra conta.' })
  @ApiParamId()
  @ApiParamCompetencia()
  @Put(':id/conferencias-das/:competencia')
  conferir(@ContaId() contaId: string, @Param() { id, competencia }: CompetenciaParams, @Body() dto: SalvarConferenciaDasDto) {
    return this.aliquota.salvarConferencia(contaId, id, competencia, dto);
  }
}
