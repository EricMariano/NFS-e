import { XMLParser } from 'fast-xml-parser';

type Nodo = Record<string, unknown>;

/** Valores como texto (decimais intactos), sem prefixo de namespace, sem atributos. */
const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true });

/**
 * IBS/CBS oficiais de uma NFS-e: o grupo `IBSCBS` do `infNFSe` (calculado pela Sefin com a calculadora oficial)
 * mais `verCalcIBSCBS`. O `IBSCBS` de dentro da `DPS` é só a classificação enviada por nós e fica de fora.
 * Devolve `null` se a NFS-e não traz o grupo. Valores seguem como texto: nada vira `number`.
 */
export function extrairIbsCbsOficial(xml: Buffer | string): Record<string, unknown> | null {
  const raiz = parser.parse(typeof xml === 'string' ? xml : xml.toString('utf8')) as Nodo;
  const inf = (raiz.NFSe as Nodo | undefined)?.infNFSe as Nodo | undefined;
  const grupo = inf?.IBSCBS;
  if (!grupo || typeof grupo !== 'object') return null;
  const ver = inf?.verCalcIBSCBS;
  return { ...(typeof ver === 'string' ? { verCalcIBSCBS: ver } : {}), ...(grupo as Nodo) };
}
