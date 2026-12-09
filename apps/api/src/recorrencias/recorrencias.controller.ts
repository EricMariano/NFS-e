import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ContaId } from '../auth/sessao.js';
import { ErroApiDto } from '../comum/erro.dto.js';
import { ApiParamId } from '../comum/param.js';
import { AtualizarRecorrenciaDto, CriarRecorrenciaDto, GerarAgoraDto, ListarRecorrenciasQuery, RecorrenciaDto, RecorrenciaIdParams } from './dto.js';
import { RecorrenciasService } from './recorrencias.service.js';

@ApiTags('recorrencias')
@ApiCookieAuth('sessao')
@Controller('recorrencias')
export class RecorrenciasController {
  constructor(private readonly servico: RecorrenciasService) {}

  @ApiOperation({
    summary: 'Cadastra uma recorrência: nota mensal para um contrato fixo.',
    description:
      'Todo dia, o worker cria (pelo mesmo fluxo de `POST /notas`) a nota do mês das recorrências ativas cujo dia de emissão já chegou. A competência da nota é a data da geração; há no máximo uma nota por recorrência e mês.',
  })
  @ApiCreatedResponse({ type: RecorrenciaDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Dados inválidos (valor, dia de 1 a 28, início e fim em AAAA-MM).' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador, Tomador ou Serviço inexistente ou de outra conta.' })
  @ApiUnprocessableEntityResponse({ type: ErroApiDto, description: 'Regra de negócio. Campo `codigo`: SERVICO_DE_OUTRO_PRESTADOR, TOMADOR_IGUAL_AO_PRESTADOR.' })
  @Post()
  criar(@ContaId() contaId: string, @Body() dto: CriarRecorrenciaDto) {
    return this.servico.criar(contaId, dto);
  }

  @ApiOperation({ summary: 'Lista as recorrências da conta (filtro opcional por Prestador).' })
  @ApiOkResponse({ type: RecorrenciaDto, isArray: true })
  @Get()
  listar(@ContaId() contaId: string, @Query() { prestadorId }: ListarRecorrenciasQuery) {
    return this.servico.listar(contaId, prestadorId);
  }

  @ApiOperation({ summary: 'Detalha uma recorrência, com a última execução e o último erro.' })
  @ApiOkResponse({ type: RecorrenciaDto })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Get(':id')
  obter(@ContaId() contaId: string, @Param() { id }: RecorrenciaIdParams) {
    return this.servico.obter(contaId, id);
  }

  @ApiOperation({ summary: 'Atualiza a recorrência; `ativa: false` a desativa. Vale para as próximas gerações.' })
  @ApiOkResponse({ type: RecorrenciaDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Dados inválidos ou fim anterior ao início.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Recorrência, Prestador, Tomador ou Serviço inexistente ou de outra conta.' })
  @ApiUnprocessableEntityResponse({ type: ErroApiDto, description: 'Mesmas regras de vínculo do cadastro.' })
  @ApiParamId()
  @Patch(':id')
  atualizar(@ContaId() contaId: string, @Param() { id }: RecorrenciaIdParams, @Body() dto: AtualizarRecorrenciaDto) {
    return this.servico.atualizar(contaId, id, dto);
  }

  @ApiOperation({ summary: 'Apaga a recorrência que ainda não gerou notas.' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ type: ErroApiDto, description: 'Já gerou notas: desative-a (PATCH `ativa: false`) em vez de apagar.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Delete(':id')
  @HttpCode(204)
  remover(@ContaId() contaId: string, @Param() { id }: RecorrenciaIdParams) {
    return this.servico.remover(contaId, id);
  }

  @ApiOperation({
    summary: 'Gera agora a nota do mês corrente, se ainda não houver (para testar).',
    description:
      'Ignora o dia de emissão, mas exige recorrência ativa e dentro do período. Mesmas validações de `POST /notas`. A emissão é assíncrona: acompanhe a nota em `GET /notas/{id}`.',
  })
  @ApiOkResponse({ type: GerarAgoraDto })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiUnprocessableEntityResponse({
    type: ErroApiDto,
    description:
      'Regra de negócio. Campo `codigo`: RECORRENCIA_INATIVA, RECORRENCIA_FORA_DO_PERIODO, PRESTADOR_SEM_CERTIFICADO, CERTIFICADO_VENCIDO, SERVICO_NAO_CONFIRMADO, SERVICO_DE_OUTRO_PRESTADOR, TOMADOR_IGUAL_AO_PRESTADOR.',
  })
  @ApiParamId()
  @Post(':id/gerar-agora')
  @HttpCode(200)
  gerarAgora(@ContaId() contaId: string, @Param() { id }: RecorrenciaIdParams) {
    return this.servico.gerarAgora(contaId, id);
  }
}
