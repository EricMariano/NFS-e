import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBadGatewayResponse, ApiBadRequestResponse, ApiCookieAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { ContaId } from '../auth/sessao.js';
import { ErroApiDto } from '../comum/erro.dto.js';
import { SimulacaoDto, SimularDto } from './dto.js';
import { SimulacoesService } from './simulacoes.service.js';

@ApiTags('simulacoes')
@ApiCookieAuth('sessao')
@Controller('simulacoes')
export class SimulacoesController {
  constructor(private readonly simulacoes: SimulacoesService) {}

  @ApiOperation({
    summary: 'Compara o Simples por dentro e o IBS/CBS por fora (2026 e 2027).',
    description:
      'Roda os cenários nas calculadoras oficiais e devolve, por cenário, o DAS, o IBS/CBS destacado, o crédito e o custo efetivo do Tomador e a carga do Prestador, cada valor com a sua origem. Nada é gravado. ' +
      'A alíquota efetiva vem dos movimentos lançados do Prestador, ou de `rbt12` e `folha12` informadas na requisição.',
  })
  @ApiOkResponse({ type: SimulacaoDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Valores ou competência inválidos.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Prestador ou serviço não existe ou é de outra conta.' })
  @ApiUnprocessableEntityResponse({ type: ErroApiDto, description: 'Regra de negócio, com `codigo`: FORA_DO_ESCOPO, ACIMA_DO_LIMITE_EPP, ENTRADA_INVALIDA, ATIVIDADE_SN_AUSENTE, ANEXO_INDEFINIDO, SERVICO_DE_OUTRO_PRESTADOR, RBT12_E_FOLHA_JUNTOS.' })
  @ApiBadGatewayResponse({ description: 'Calculadora indisponível.' })
  @HttpCode(200)
  @Post()
  simular(@ContaId() contaId: string, @Body() dto: SimularDto) {
    return this.simulacoes.simular(contaId, dto);
  }
}
