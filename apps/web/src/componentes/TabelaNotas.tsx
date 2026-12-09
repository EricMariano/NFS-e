import { Link } from 'react-router';
import type { NotaLista } from '../api/notas';
import { formatarCompetencia, formatarReais } from '../util/dinheiro';
import { SeloStatus } from './SeloStatus';

export function TabelaNotas({ notas }: { notas: NotaLista[] }) {
  return (
    <ul className="itens">
      {notas.map((n) => (
        <li key={n.id} className="item">
          <div>
            <Link to={`/notas/${n.id}`}>
              <strong>DPS {n.serie}/{n.numero}</strong>
            </Link>
            {n.numeroNfse && <span className="detalhe"> · NFS-e {n.numeroNfse}</span>}
            <div className="detalhe">
              {n.descricao.length > 80 ? `${n.descricao.slice(0, 80)}…` : n.descricao}
            </div>
            {n.origem === 'recorrencia' && (
              <div className="detalhe">
                Nota mensal: <Link to={n.recorrenciaId ? `/recorrencias#r-${n.recorrenciaId}` : '/recorrencias'}>ver recorrência</Link>
              </div>
            )}
            <div className="detalhe">Tomador: {n.tomadorNome}</div>
            <div className="detalhe">
              {formatarReais(n.valorServico)} · competência {formatarCompetencia(n.competencia)}
            </div>
          </div>
          <SeloStatus status={n.status} />
        </li>
      ))}
    </ul>
  );
}
