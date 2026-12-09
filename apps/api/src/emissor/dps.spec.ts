import { describe, expect, it } from 'vitest';
import type { FotografiaNotaDto } from '../notas/dto.js';
import { COMERCIO_EXTERIOR_PADRAO, montarDps, type EntradaDps } from './dps.js';

const prestador = {
  id: 'p1', cnpj: '12345678000195', razaoSocial: 'Acme Ltda', nomeFantasia: null, codigoMunicipio: '3550308', inscricaoMunicipal: null,
  email: 'contato@acme.com', opSimpNac: 3, regApTribSN: 1, anexoPadrao: 'III', atividadeSnPadrao: 9, serieDps: 1,
  dataInicioAtividade: null, dataOpcaoSimples: null, certificadoId: 'c1', certificadoTitular: 'ACME', certificadoValidoAte: '2030-01-01T00:00:00.000Z',
  criadoEm: '', atualizadoEm: '',
};
const servico = {
  id: 's1', prestadorId: 'p1', descricao: 'Desenvolvimento de software', nbs: '115022000', cTribNac: '010101', cClassTrib: '000001', cst: '000',
  cIndOp: '100301', indFinal: 0, cAtivSN: null, tribISSQN: 1, confirmadoEm: '2026-12-01T00:00:00.000Z', confirmado: true, criadoEm: '', atualizadoEm: '',
};
const base = { id: 't1', cnpj: null, cpf: null, nif: null, motivoSemNif: null, email: null, telefone: null, criadoEm: '', atualizadoEm: '' };
const nacional = { logradouro: 'Rua Exemplo', numero: '100', complemento: null, bairro: 'Centro', nacional: { municipio: '3304557', cep: '20040020' }, exterior: null };
const exterior = {
  logradouro: 'Market Street', numero: '1', complemento: 'Sala 2', bairro: 'Downtown', nacional: null,
  exterior: { pais: 'US', codigoPostal: '94105', cidade: 'San Francisco', estadoProvinciaRegiao: 'California' },
};

const fotografia = (tomador: object, s: object = {}): FotografiaNotaDto =>
  ({ prestador, tomador: { ...base, ...tomador }, servico: { ...servico, ...s } }) as FotografiaNotaDto;

const entrada = (f: FotografiaNotaDto, extra: Partial<EntradaDps> = {}): EntradaDps => ({
  fotografia: f, competencia: '2026-12-01', descricao: 'Sprint de dezembro', valorServico: '1500.00', serie: 1, numero: 7,
  dhEmi: new Date('2026-12-09T13:00:00.000Z'), percentualTotalTributosSn: '6.00', ...extra,
});

describe('montarDps', () => {
  it('Tomador PJ nacional', () => {
    const dps = montarDps(entrada(fotografia({ tipo: 'pj', cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda', endereco: nacional })));
    expect(dps).toEqual({
      serie: 1, numero: 7, competencia: '2026-12-01', emitidaEm: '2026-12-09T13:00:00.000Z',
      prestador: { cnpj: '12345678000195', municipioEmissor: '3550308', email: 'contato@acme.com', regApTribSN: 1 },
      tomador: { cnpj: '11222333000181', nome: 'Cliente Exemplo Ltda', endereco: { nacional: { municipio: '3304557', cep: '20040020' }, logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro' } },
      servico: { municipioPrestacao: '3550308', codigoTributacaoNacional: '010101', nbs: '115022000', descricao: 'Sprint de dezembro' },
      valores: { valorServico: '1500.00', tribIssqn: 1, percentualTotalTributosSn: '6.00' },
      ibsCbs: { indFinal: 0, cIndOp: '100301', cst: '000', cClassTrib: '000001' },
    });
  });

  it('Tomador PF sem endereço: só CPF e nome', () => {
    const dps = montarDps(entrada(fotografia({ tipo: 'pf', cpf: '52998224725', nome: 'Maria Souza', endereco: null, telefone: '11999998888' })));
    expect(dps.tomador).toEqual({ cpf: '52998224725', nome: 'Maria Souza', telefone: '11999998888' });
    expect(dps.servico.comercioExterior).toBeUndefined();
  });

  it('Tomador PF com endereço nacional e complemento', () => {
    const dps = montarDps(entrada(fotografia({ tipo: 'pf', cpf: '52998224725', nome: 'Maria', endereco: { ...nacional, complemento: 'Apto 4' } })));
    expect(dps.tomador.endereco).toMatchObject({ complemento: 'Apto 4', nacional: { municipio: '3304557' } });
  });

  it('Tomador do exterior com NIF: exportação, comExt, país do resultado e sem cIndOp', () => {
    const dps = montarDps(
      entrada(fotografia({ tipo: 'exterior', nif: '123456789', nome: 'Acme Inc', email: 'x@acme.com', endereco: exterior }, { tribISSQN: 3, cst: '410', cClassTrib: '410004', cIndOp: null })),
    );
    expect(dps.tomador).toEqual({
      nif: '123456789', nome: 'Acme Inc', email: 'x@acme.com',
      endereco: { exterior: { pais: 'US', codigoPostal: '94105', cidade: 'San Francisco', estadoProvinciaRegiao: 'California' }, logradouro: 'Market Street', numero: '1', complemento: 'Sala 2', bairro: 'Downtown' },
    });
    expect(dps.servico.comercioExterior).toEqual(COMERCIO_EXTERIOR_PADRAO);
    expect(dps.valores).toEqual({ valorServico: '1500.00', tribIssqn: 3, paisResultado: 'US', percentualTotalTributosSn: '6.00' });
    expect(dps.ibsCbs).toEqual({ indFinal: 0, cst: '410', cClassTrib: '410004' });
  });

  it('Tomador do exterior sem NIF leva o motivo (cNaoNIF) e não leva paisResultado se o ISSQN é tributável', () => {
    const dps = montarDps(entrada(fotografia({ tipo: 'exterior', motivoSemNif: 2, nome: 'Acme Inc', endereco: exterior })));
    expect(dps.tomador).toMatchObject({ motivoSemNif: 2 });
    expect(dps.tomador.nif).toBeUndefined();
    expect(dps.valores.paisResultado).toBeUndefined();
  });

  it('e-mail acima de 80 caracteres fica fora; IM do Prestador vai quando existe', () => {
    const longo = `${'a'.repeat(75)}@x.com`;
    const f = fotografia({ tipo: 'pj', cnpj: '11222333000181', nome: 'C', email: longo, endereco: nacional });
    f.prestador = { ...prestador, email: longo, inscricaoMunicipal: '123456' } as never;
    const dps = montarDps(entrada(f));
    expect(dps.tomador.email).toBeUndefined();
    expect(dps.prestador).toMatchObject({ inscricaoMunicipal: '123456' });
    expect(dps.prestador.email).toBeUndefined();
  });

  it('é pura: mesma entrada, mesmo corpo, e o dhEmi da nota é o emitidaEm', () => {
    const e = entrada(fotografia({ tipo: 'pj', cnpj: '11222333000181', nome: 'C', endereco: nacional }));
    expect(montarDps(e)).toEqual(montarDps({ ...e, dhEmi: new Date(e.dhEmi) }));
    expect(montarDps(e).emitidaEm).toBe(e.dhEmi.toISOString());
  });

  it('valores monetários continuam texto', () => {
    const dps = montarDps(entrada(fotografia({ tipo: 'pj', cnpj: '11222333000181', nome: 'C', endereco: nacional }), { valorServico: '0.10' }));
    expect(typeof dps.valores.valorServico).toBe('string');
    expect(typeof dps.valores.percentualTotalTributosSn).toBe('string');
    expect(JSON.stringify(dps)).not.toContain('null');
  });
});
