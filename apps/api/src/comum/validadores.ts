import { buildMessage, ValidateBy, type ValidationOptions } from 'class-validator';
import { cnpjValido, cpfValido, municipioIbgeValido } from './documentos.js';

const criar = (nome: string, teste: (v: string) => boolean, msg: string) => (opcoes?: ValidationOptions) =>
  ValidateBy(
    { name: nome, validator: { validate: (v) => typeof v === 'string' && teste(v), defaultMessage: buildMessage((p) => `${p}: ${msg}`, opcoes) } },
    opcoes,
  );

/** Espera o valor já sem máscara (use junto com `@Transform(apenasDigitosTransform)`). */
export const IsCnpj = criar('isCnpj', cnpjValido, 'CNPJ inválido (14 dígitos com dígitos verificadores corretos).');
export const IsCpf = criar('isCpf', cpfValido, 'CPF inválido (11 dígitos com dígitos verificadores corretos).');
export const IsMunicipioIbge = criar('isMunicipioIbge', municipioIbgeValido, 'código de município IBGE inválido (7 dígitos).');
