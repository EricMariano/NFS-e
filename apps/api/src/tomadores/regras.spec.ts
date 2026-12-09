import { describe, expect, it } from 'vitest';
import { erros } from './regras.js';

const nac = { nacional: {} };
const ext = { exterior: {} };

describe('regras do Tomador por tipo', () => {
  it.each([
    ['pj completo', { tipo: 'pj', cnpj: 'X', endereco: nac }, 0],
    ['pj sem endereço (E0235)', { tipo: 'pj', cnpj: 'X' }, 1],
    ['pj com endereço exterior', { tipo: 'pj', cnpj: 'X', endereco: ext }, 1],
    ['pj com nif', { tipo: 'pj', cnpj: 'X', nif: '1', endereco: nac }, 1],
    ['pf sem endereço', { tipo: 'pf', cpf: 'X' }, 0],
    ['pf com endereço nacional', { tipo: 'pf', cpf: 'X', endereco: nac }, 0],
    ['pf com endereço exterior', { tipo: 'pf', cpf: 'X', endereco: ext }, 1],
    ['pf com cnpj', { tipo: 'pf', cpf: 'X', cnpj: 'Y' }, 1],
    ['exterior com nif', { tipo: 'exterior', nif: '1', endereco: ext }, 0],
    ['exterior com motivo', { tipo: 'exterior', motivoSemNif: 2, endereco: ext }, 0],
    ['exterior sem nif nem motivo', { tipo: 'exterior', endereco: ext }, 1],
    ['exterior com nif e motivo', { tipo: 'exterior', nif: '1', motivoSemNif: 1, endereco: ext }, 1],
    ['exterior sem endereço (E0242)', { tipo: 'exterior', nif: '1' }, 1],
    ['exterior com endereço nacional', { tipo: 'exterior', nif: '1', endereco: nac }, 1],
    ['endereço com os dois', { tipo: 'pj', cnpj: 'X', endereco: { nacional: {}, exterior: {} } }, 2],
    ['endereço com nenhum', { tipo: 'pf', cpf: 'X', endereco: {} }, 2],
  ] as const)('%s', (_n, t, qtd) => expect(erros(t as never)).toHaveLength(qtd));
});
