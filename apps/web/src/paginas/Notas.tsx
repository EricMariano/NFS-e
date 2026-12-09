import { useState } from 'react';
import { Link } from 'react-router';
import { useNotas } from '../api/notas';
import { TabelaNotas } from '../componentes/TabelaNotas';
import { STATUS_NOTA, type StatusNota } from '../util/statusNota';

const LIMITE = 20;

export function Notas() {
  const [status, setStatus] = useState<StatusNota | ''>('');
  const [competencia, setCompetencia] = useState('');
  const [pagina, setPagina] = useState(1);

  const notas = useNotas({ status: status || undefined, competencia: competencia || undefined, pagina, limite: LIMITE });
  const totalPaginas = notas.data ? Math.max(1, Math.ceil(notas.data.total / notas.data.limite)) : 1;

  return (
    <>
      <div className="cabecalho">
        <h1>Notas</h1>
        <Link to="/notas/nova" className="botao">
          Nova nota
        </Link>
      </div>
      <div className="filtros">
        <label>
          Status
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as StatusNota | '');
              setPagina(1);
            }}
          >
            <option value="">Todos</option>
            {STATUS_NOTA.map((s) => (
              <option key={s.v} value={s.v}>
                {s.rotulo}
              </option>
            ))}
          </select>
        </label>
        <label>
          Competência
          <input
            type="month"
            value={competencia}
            onChange={(e) => {
              setCompetencia(e.target.value);
              setPagina(1);
            }}
          />
        </label>
      </div>
      {notas.isPending && <p>Carregando…</p>}
      {notas.error && <p role="alert" className="erro">{notas.error.message}</p>}
      {notas.data?.itens.length === 0 && <p>Nenhuma nota encontrada.</p>}
      {notas.data && notas.data.itens.length > 0 && <TabelaNotas notas={notas.data.itens} />}
      {notas.data && notas.data.total > notas.data.limite && (
        <div className="acoes">
          <button type="button" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
            Anterior
          </button>
          <span className="detalhe">
            Página {pagina} de {totalPaginas}
          </span>
          <button type="button" disabled={pagina >= totalPaginas} onClick={() => setPagina(pagina + 1)}>
            Próxima
          </button>
        </div>
      )}
    </>
  );
}
