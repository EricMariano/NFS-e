import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadGatewayResponse, ApiBadRequestResponse, ApiConflictResponse, ApiConsumes, ApiBody, ApiPayloadTooLargeResponse, ApiUnprocessableEntityResponse, ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags,
} from '@nestjs/swagger';
import { ErroApiDto } from '../comum/erro.dto.js';
import { ApiParamId } from '../comum/param.js';
import { ContaId } from '../auth/sessao.js';
import { AtualizarPrestadorDto, CriarPrestadorDto, EnviarCertificadoDto, EnviarCertificadoMultipartDto, IdParams, PrestadorDto } from './dto.js';
import { LIMITE_CERTIFICADO_BYTES, PrestadoresService } from './prestadores.service.js';

@ApiTags('prestadores')
@ApiCookieAuth('sessao')
@Controller('prestadores')
export class PrestadoresController {
  constructor(private readonly servico: PrestadoresService) {}

  @ApiOperation({ summary: 'Cadastra um Prestador na conta da sessão.' })
  @ApiCreatedResponse({ type: PrestadorDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Dados inválidos (CNPJ, município IBGE etc.).' })
  @ApiConflictResponse({ type: ErroApiDto, description: 'CNPJ já cadastrado nesta conta.' })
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
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Get(':id')
  obter(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.obter(contaId, id);
  }

  @ApiOperation({ summary: 'Atualiza campos do Prestador (o CNPJ não muda).' })
  @ApiOkResponse({ type: PrestadorDto })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Patch(':id')
  atualizar(@ContaId() contaId: string, @Param() { id }: IdParams, @Body() dto: AtualizarPrestadorDto) {
    return this.servico.atualizar(contaId, id, dto);
  }

  @ApiOperation({ summary: 'Remove o Prestador.' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ type: ErroApiDto, description: 'Há notas com este cadastro.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiParamId()
  @Delete(':id')
  @HttpCode(204)
  remover(@ContaId() contaId: string, @Param() { id }: IdParams) {
    return this.servico.remover(contaId, id);
  }

  @ApiOperation({
    summary: 'Envia o certificado A1 do Prestador.',
    description:
      'Multipart (`arquivo`, `senha`). O arquivo é repassado ao emissor em memória, que confere o CNPJ e o guarda cifrado; aqui ficam só id, titular e validade. Substitui o certificado anterior.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: EnviarCertificadoMultipartDto })
  @ApiCreatedResponse({ type: PrestadorDto })
  @ApiBadRequestResponse({ type: ErroApiDto, description: 'Arquivo ou senha ausentes.' })
  @ApiNotFoundResponse({ type: ErroApiDto, description: 'Não existe ou é de outra conta.' })
  @ApiPayloadTooLargeResponse({ type: ErroApiDto, description: 'Arquivo maior que 256 KB.' })
  @ApiUnprocessableEntityResponse({ type: ErroApiDto,
    description:
      'Certificado recusado pelo emissor. Campo `codigo`: ARQUIVO_OU_SENHA_INVALIDO, SEM_CHAVE_PRIVADA, CNPJ_NAO_ENCONTRADO, CNPJ_DIVERGENTE, VENCIDO, AINDA_NAO_VALIDO.',
  })
  @ApiBadGatewayResponse({ description: 'Emissor indisponível.' })
  @ApiParamId()
  @Post(':id/certificado')
  @UseInterceptors(FileInterceptor('arquivo', { limits: { fileSize: LIMITE_CERTIFICADO_BYTES, files: 1, fields: 4 } })) // armazenamento em memória (padrão do multer)
  enviarCertificado(
    @ContaId() contaId: string,
    @Param() { id }: IdParams,
    @Body() dto: EnviarCertificadoDto,
    @UploadedFile() arquivo: { buffer: Buffer } | undefined,
  ) {
    if (!arquivo?.buffer?.length) throw new BadRequestException('Envie o arquivo do certificado no campo "arquivo".');
    return this.servico.enviarCertificado(contaId, id, arquivo.buffer, dto.senha);
  }
}
