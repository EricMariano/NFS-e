import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { XML_NFSE_COM_IBSCBS } from '../fila/servidores-falsos.js';
import { extrairIbsCbsOficial } from './nfse-xml.js';

describe('extrairIbsCbsOficial', () => {
  it('lê o IBSCBS do infNFSe (não o da DPS), com decimais em texto e a versão da calculadora', () => {
    const r = extrairIbsCbsOficial(XML_NFSE_COM_IBSCBS)!;
    expect(r).toEqual({
      verCalcIBSCBS: '1.0.0',
      cLocalidadeIncid: '3550308',
      valores: { vBC: '1500.00' },
      totCIBS: { vTotNF: '1500.00', gIBS: { vIBSTot: '0.45' }, gCBS: { vCBS: '33.30' } },
    });
  });

  it('NFS-e sem o grupo (só o da DPS) dá null', () => {
    const xml = readFileSync(join(process.cwd(), 'src/danfse/__fixtures__/nfse-exemplo.xml'));
    expect(extrairIbsCbsOficial(xml)).toBeNull();
  });
});
