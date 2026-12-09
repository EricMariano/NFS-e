import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Servidores HTTP locais que fazem o papel do emissor e da calculadora do Simples nos testes (nunca a Sefin). */

export type RespostaFalsa = { status: number; corpo: unknown };
export type RequisicaoGravada = { metodo: string; caminho: string; corpo: any; headers: IncomingMessage['headers'] };

async function lerCorpo(req: IncomingMessage): Promise<any> {
  const partes: Buffer[] = [];
  for await (const p of req) partes.push(p as Buffer);
  const t = Buffer.concat(partes).toString('utf8');
  try {
    return t ? JSON.parse(t) : null;
  } catch {
    return t;
  }
}

function subir(tratar: (req: IncomingMessage, corpo: any, res: import('node:http').ServerResponse) => void) {
  return new Promise<{ servidor: Server; url: string }>((resolve) => {
    const servidor = createServer(async (req, res) => tratar(req, await lerCorpo(req), res));
    servidor.listen(0, '127.0.0.1', () => resolve({ servidor, url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` }));
  });
}

/** NFS-e mínima com o grupo IBSCBS oficial no `infNFSe` (e o da DPS, que não deve ser lido). */
export const XML_NFSE_COM_IBSCBS = `<?xml version="1.0" encoding="UTF-8"?><NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infNFSe Id="NFS1"><nNFSe>1</nNFSe><verCalcIBSCBS>1.0.0</verCalcIBSCBS><valores><vBC>1500.00</vBC></valores><IBSCBS><cLocalidadeIncid>3550308</cLocalidadeIncid><valores><vBC>1500.00</vBC></valores><totCIBS><vTotNF>1500.00</vTotNF><gIBS><vIBSTot>0.45</vIBSTot></gIBS><gCBS><vCBS>33.30</vCBS></gCBS></totCIBS></IBSCBS><DPS versao="1.02"><infDPS Id="DPS1"><IBSCBS><indFinal>0</indFinal><valores><trib><CST>000</CST><cClassTrib>000001</cClassTrib></trib></valores></IBSCBS></infDPS></DPS></infNFSe></NFSe>`;

/** Resposta de `POST /emissoes` para uma DPS emitida. */
export const emitidaFalsa = (idDps: string): RespostaFalsa => ({
  status: 200,
  corpo: {
    idDps, status: 'EMITIDA', chaveAcesso: `NFS${'1'.repeat(47)}`, numero: '77', chaveObjeto: `nfse/${idDps}.xml`, sha256: 'a'.repeat(64),
    errosSefin: [], ultimoErro: null, tentativas: 1, emitidaEm: '2027-03-20T12:00:05Z', codigo: null, camposDivergentes: [],
  },
});

/**
 * Emissor falso: `POST /emissoes` devolve as respostas da fila `respostas` (a última se repete) e grava o que recebeu;
 * `GET /emissoes/{id}/xml` devolve `xml`.
 */
export async function emissorFalso(respostas: RespostaFalsa[] = []) {
  const recebidas: RequisicaoGravada[] = [];
  const estado = { respostas, xml: XML_NFSE_COM_IBSCBS as string | null };
  const { servidor, url } = await subir((req, corpo, res) => {
    recebidas.push({ metodo: req.method ?? '', caminho: req.url ?? '', corpo, headers: req.headers });
    if (req.method === 'POST' && req.url === '/api/emissoes') {
      const r = estado.respostas.length > 1 ? estado.respostas.shift()! : estado.respostas[0] ?? { status: 502, corpo: { codigo: 'SEM_RESPOSTA' } };
      res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify(r.corpo));
    } else if (req.method === 'GET' && req.url?.endsWith('/xml')) {
      if (estado.xml === null) res.writeHead(404, { 'content-type': 'application/json' }).end('{"codigo":"EMISSAO_NAO_ENCONTRADA"}');
      else res.writeHead(200, { 'content-type': 'application/xml' }).end(estado.xml);
    } else res.writeHead(404).end();
  });
  return {
    url: `${url}/api`,
    estado,
    /** Só as chamadas de emissão (`POST /emissoes`). */
    emissoes: () => recebidas.filter((r) => r.metodo === 'POST'),
    todas: () => recebidas,
    limpar: () => void (recebidas.length = 0),
    fechar: () => new Promise<void>((r) => servidor.close(() => r())),
  };
}

/** Resultado da calculadora do Simples para o item calculado (CBS 2,22% e IBS 0,03% sobre 1.500,00). */
export const calculoFalso = {
  oper: {},
  objetos: [
    {
      nObj: 1,
      estadoItem: 'CALCULADO',
      tribCalc: { vRBSNitem: '1500.00', tpRBSN: 1, tpRBSNDescricao: 'Receita bruta - interna', vBC: '1500.00', pIBSSN: '0.03', vIBSSN: '0.45', pCBSSN: '2.22', vCBSSN: '33.30', totalItem: '33.75' },
    },
  ],
  total: { vRBSNtot: '1500.00', vBC: '1500.00', vIBSSNtot: '0.45', vCBSSNtot: '33.30', totalTributos: '33.75' },
};

/** Calculadora do Simples falsa: devolve `resposta` e grava as operações recebidas. */
export async function calculadoraFalsa(resposta: RespostaFalsa = { status: 200, corpo: calculoFalso }) {
  const recebidas: RequisicaoGravada[] = [];
  const estado = { resposta };
  const { servidor, url } = await subir((req, corpo, res) => {
    recebidas.push({ metodo: req.method ?? '', caminho: req.url ?? '', corpo, headers: req.headers });
    res.writeHead(estado.resposta.status, { 'content-type': 'application/json' }).end(JSON.stringify(estado.resposta.corpo));
  });
  return {
    url: `${url}/api`,
    estado,
    chamadas: () => recebidas,
    limpar: () => void (recebidas.length = 0),
    fechar: () => new Promise<void>((r) => servidor.close(() => r())),
  };
}
