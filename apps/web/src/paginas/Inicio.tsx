import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useNotas } from '../api/notas';
import { TabelaNotas } from '../componentes/TabelaNotas';
import { api } from '../api/cliente';
import { mensagemDeErro } from '../api/erros';
import { useSessao } from '../api/sessao';

function useSaude() {
  return useQuery({
    queryKey: ['saude'],
    retry: false,
    queryFn: async () => {
      const { data, response } = await api.GET('/saude').catch(() => ({ data: undefined, response: undefined }));
      if (!data) throw new Error(mensagemDeErro(response?.status));
      return data;
    },
  });
}

export function Inicio() {
  const { data: sessao } = useSessao();
  const saude = useSaude();
  const recentes = useNotas({ pagina: 1, limite: 5 });

  return (
    <>
      <h1>Início</h1>
      {sessao && (
        <p>
          Conectado como <strong>{sessao.usuario.email}</strong> (conta {sessao.conta.nome}).
        </p>
      )}
      <p>
        <Link to="/notas/nova" className="botao">
          Emitir nota
        </Link>
      </p>
      <h2>Últimas notas</h2>
      {recentes.isPending && <p>Carregando…</p>}
      {recentes.error && <p role="alert" className="erro">{recentes.error.message}</p>}
      {recentes.data?.itens.length === 0 && <p>Nenhuma nota emitida ainda.</p>}
      {recentes.data && recentes.data.itens.length > 0 && (
        <>
          <TabelaNotas notas={recentes.data.itens} />
          <p><Link to="/notas">Ver todas as notas</Link></p>
        </>
      )}
      <h2>Saúde dos serviços</h2>
      {saude.isPending && <p>Consultando…</p>}
      {saude.error && <p role="alert" className="erro">API indisponível: {saude.error.message}</p>}
      {saude.data && (
        <ul>
          <li>API: ok</li>
          {Object.entries(saude.data.dependencias).map(([nome, s]) => (
            <li key={nome}>
              {nome}: {s.ok ? 'ok' : `indisponível${s.detalhe ? ` (${s.detalhe})` : ''}`}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
