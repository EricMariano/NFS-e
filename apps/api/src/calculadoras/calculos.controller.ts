import { BadGatewayException, Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBadGatewayResponse, ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ErroServicoExternoDoc, OperacaoNfseSimplesDoc, ResultadoSimplesDoc } from './calculadora-simples.docs.js';
import { CalculadoraSimplesClient } from './calculadora-simples.client.js';
import type { OperacaoNfseSimples } from './calculadora-simples.types.js';
import { EXEMPLO_NFSE_DEV } from './exemplo-nfse.js';
import { ErroServicoExterno } from './http.js';

/**
 * Cálculos de CBS/IBS. Todo valor vem da calculadora oficial; a API só repassa
 * (regra do projeto). Validação de entrada entra junto com os cadastros.
 */
@ApiTags('calculos')
@ApiCookieAuth('sessao')
@Controller('calculos/simples/nfse')
export class CalculosController {
  constructor(private readonly simples: CalculadoraSimplesClient) {}

  @ApiOperation({ summary: 'Calcula uma NFS-e de exemplo (desenvolvimento).' })
  @ApiOkResponse({ type: ResultadoSimplesDoc })
  @ApiBadGatewayResponse({ type: ErroServicoExternoDoc })
  @Get('exemplo')
  exemplo() {
    return this.calcular(EXEMPLO_NFSE_DEV);
  }

  @ApiOperation({ summary: 'Calcula CBS/IBS de uma NFS-e do Simples na calculadora oficial.' })
  @ApiBody({ type: OperacaoNfseSimplesDoc })
  @ApiOkResponse({ type: ResultadoSimplesDoc })
  @ApiBadGatewayResponse({ type: ErroServicoExternoDoc })
  @Post()
  @HttpCode(200)
  async calcular(@Body() operacao: OperacaoNfseSimples) {
    try {
      return await this.simples.calcularNfse(operacao);
    } catch (e) {
      if (e instanceof ErroServicoExterno) {
        throw new BadGatewayException({ servico: e.servico, status: e.status, resposta: e.corpo });
      }
      throw e;
    }
  }
}
