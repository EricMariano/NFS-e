import { buildMessage, ValidateBy, type ValidationOptions } from 'class-validator';
import { cnpjValido, cpfValido, municipioIbgeValido } from './documentos.js';

const criar = (nome: string, teste: (v: string) => boolean, msg: string) => (opcoes?: ValidationOptions) =>
  ValidateBy(
    { name: nome, validator: { validate: (v) => typeof v === 'string' && teste(v), defaultMessage: buildMessage((p) => `${p}: ${msg}`, opcoes) } },
    opcoes,
  );

/** Espera o valor já sem máscara (use junto com `@Transform` com `normalizarCnpj` ou `apenasDigitos`). */
export const IsCnpj = criar('isCnpj', cnpjValido, 'CNPJ inválido (14 caracteres, numérico ou alfanumérico, com dígitos verificadores corretos).');
export const IsCpf = criar('isCpf', cpfValido, 'CPF inválido (11 dígitos com dígitos verificadores corretos).');
export const IsMunicipioIbge = criar('isMunicipioIbge', municipioIbgeValido, 'código de município IBGE inválido (7 dígitos, começando por código de UF).');

const soNDigitos = (n: number) => (v: string) => new RegExp(`^\\d{${n}}$`).test(v);
/** Códigos numéricos de tamanho fixo da DPS: NBS (9), cTribNac e cClassTrib (6), CST (3). */
export const IsCodigoNumerico = (digitos: number, rotulo: string, opcoes?: ValidationOptions) =>
  criar(`isCodigo${digitos}`, soNDigitos(digitos), `${rotulo} deve ter exatamente ${digitos} dígitos.`)(opcoes);

/** Data AAAA-MM-DD existente no calendário. */
export const IsDataIso = criar(
  'isDataIso',
  (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v,
  'data inválida (esperado AAAA-MM-DD).',
);
