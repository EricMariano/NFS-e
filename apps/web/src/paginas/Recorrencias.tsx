import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { usePrestadores } from '../api/prestadores';
import {
  useAtivarRecorrencia, useGerarAgora, useRecorrencias, useRemoverRecorrencia, useSalvarRecorrencia, useServicosDosPrestadores,
  type CriarRecorrencia, type GerarAgora, type Recorrencia,
} from '../api/recorrencias';
import { useServicos } from '../api/servicos';
import { useTomadores } from '../api/tomadores';
import { SeloStatus } from '../componentes/SeloStatus';
import { formatarData } from '../util/certificado';
import { decimalDeDigitos, digitosDeDecimal, digitosDinheiro, formatarReais, hojeIso, mascaraDinheiro } from '../util/dinheiro';
import { textoOuNulo } from '../util/texto';

/** "2027-01" -> "01/2027". */
const mesAno = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

export function Recorrencias() {
  const lista = useRecorrencias();
  const tomadores = useTomadores();
  const prestadores = usePrestadores();
  const servicos = useServicosDosPrestadores((lista.data ?? []).map((r) => r.prestadorId));
  const ativar = useAtivarRecorrencia();
  const remover = useRemoverRecorrencia();
  const gerar = useGerarAgora();
  const [editando, setEditando] = useState<Recorrencia | 'nova' | null>(null);
  const [geracao, setGeracao] = useState<{ id: string; resultado: GerarAgora } | null>(null);
  const [erroAcao, setErroAcao] = useState<{ id: string; mensagem: string } | null>(null);

  const nomeTomador = (id: string) => tomadores.data?.find((t) => t.id === id)?.nome ?? '—';
  const nomeServico = (id: string) => servicos.find((s) => s.id === id)?.descricao ?? '—';

  function acionar(id: string, acao: 'gerar' | 'ativar' | 'remover', r?: Recorrencia) {
    setErroAcao(null);
    setGeracao(null);
    const falha = (e: Error & { status?: number }) =>
      setErroAcao({
        id,
        mensagem: acao === 'remover' && e.status === 409 ? 'Esta recorrência já gerou notas e não pode ser removida. Desative-a em vez de remover.' : e.message,
      });
    if (acao === 'gerar') gerar.mutate(id, { onSuccess: (resultado) => setGeracao({ id, resultado }), onError: falha });
    if (acao === 'ativar') ativar.mutate({ id, ativa: !r!.ativa }, { onError: falha });
    if (acao === 'remover') remover.mutate(id, { onSuccess: () => setEditando(null), onError: falha });
  }

  return (
    <>
      <h1>Notas mensais</h1>
      <p className="detalhe">
        Recorrências emitem sozinhas a nota do mês para contratos fixos, a partir do dia escolhido. A emissão é na produção restrita (sem valor fiscal).
      </p>
      {lista.isPending && <p>Carregando…</p>}
      {lista.error && <p role="alert" className="erro">{lista.error.message}</p>}
      {lista.data?.length === 0 && <p>Nenhuma nota mensal cadastrada ainda.</p>}
      <ul className="itens">
        {lista.data?.map((r) => (
          <li key={r.id} id={`r-${r.id}`} className={`item${r.ultimoErro ? ' com-erro' : ''}${r.ativa ? '' : ' inativa'}`}>
            <div>
              <strong>{nomeTomador(r.tomadorId)}</strong>
              <div className="detalhe">Serviço: {nomeServico(r.servicoId)}</div>
              <div className="detalhe">
                {formatarReais(r.valorServico)} · todo dia {r.diaEmissao} · de {mesAno(r.inicio)} {r.fim ? `até ${mesAno(r.fim)}` : 'sem data de fim'}
              </div>
              <div className="detalhe">
                <span className={`selo ${r.ativa ? 'ok' : 'neutro'}`}>{r.ativa ? 'Ativa' : 'Desativada'}</span>{' '}
                {r.ultimaExecucao ? `Última execução: ${formatarData(r.ultimaExecucao)}` : 'Ainda não executou'}
              </div>
              {r.ultimoErro && (
                <p role="alert" className="alerta perigo">
                  Último erro: {r.ultimoErro}
                </p>
              )}
              {erroAcao?.id === r.id && <p role="alert" className="erro">{erroAcao.mensagem}</p>}
              {geracao?.id === r.id && <ResultadoGeracao resultado={geracao.resultado} />}
            </div>
            <div className="acoes">
              <button type="button" onClick={() => acionar(r.id, 'gerar')} disabled={gerar.isPending}>
                {gerar.isPending && gerar.variables === r.id ? 'Gerando…' : 'Gerar nota deste mês agora'}
              </button>
              <button type="button" className="link" onClick={() => setEditando(r)}>
                Editar
              </button>
              <button type="button" className="link" disabled={ativar.isPending} onClick={() => acionar(r.id, 'ativar', r)}>
                {r.ativa ? 'Desativar' : 'Ativar'}
              </button>
              <button
                type="button"
                className="link"
                disabled={remover.isPending}
                onClick={() => {
                  if (window.confirm(`Remover a nota mensal de ${nomeTomador(r.tomadorId)}?`)) acionar(r.id, 'remover');
                }}
              >
                Remover
              </button>
            </div>
          </li>
        ))}
      </ul>
      {editando === null && (
        <button type="button" onClick={() => setEditando('nova')} disabled={prestadores.isPending}>
          Nova nota mensal
        </button>
      )}
      {editando !== null && (
        <FormularioRecorrencia key={editando === 'nova' ? 'nova' : editando.id} recorrencia={editando === 'nova' ? null : editando} aoFechar={() => setEditando(null)} />
      )}
    </>
  );
}

function ResultadoGeracao({ resultado }: { resultado: GerarAgora }) {
  const { criada, nota } = resultado;
  return (
    <p role="status" className="alerta">
      {criada ? 'Nota criada para este mês.' : 'Este mês já tinha nota; nada foi criado.'}{' '}
      <SeloStatus status={nota.status} /> <Link to={`/notas/${nota.id}`}>Ver a nota {nota.serie}/{nota.numero}</Link>
    </p>
  );
}

function FormularioRecorrencia({ recorrencia, aoFechar }: { recorrencia: Recorrencia | null; aoFechar: () => void }) {
  const prestadores = usePrestadores();
  const tomadores = useTomadores();
  const salvar = useSalvarRecorrencia();
  const [prestadorEscolhido, setPrestadorEscolhido] = useState(recorrencia?.prestadorId ?? '');
  const [tomadorId, setTomadorId] = useState(recorrencia?.tomadorId ?? '');
  const [servicoId, setServicoId] = useState(recorrencia?.servicoId ?? '');
  const [digitos, setDigitos] = useState(recorrencia ? digitosDeDecimal(recorrencia.valorServico) : '');
  const [dia, setDia] = useState(String(recorrencia?.diaEmissao ?? 5));
  const [inicio, setInicio] = useState(recorrencia?.inicio ?? hojeIso().slice(0, 7));
  const [fim, setFim] = useState(recorrencia?.fim ?? '');
  const [descricao, setDescricao] = useState(recorrencia?.descricao ?? '');

  const unico = prestadores.data?.length === 1 ? prestadores.data[0]!.id : '';
  const prestadorId = prestadorEscolhido || unico;
  const servicos = useServicos(prestadorId);

  const diaNum = Number(dia);
  const diaValido = Number.isInteger(diaNum) && diaNum >= 1 && diaNum <= 28;
  const fimAntes = fim !== '' && inicio !== '' && fim < inicio;
  const valor = decimalDeDigitos(digitos);
  const completo = prestadorId !== '' && tomadorId !== '' && servicoId !== '' && valor !== '' && diaValido && inicio !== '' && !fimAntes && (descricao.trim() === '' || descricao.trim().length >= 3);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!completo) return;
    const dados: CriarRecorrencia = {
      prestadorId, tomadorId, servicoId, valorServico: valor, descricao: textoOuNulo(descricao),
      diaEmissao: diaNum, inicio, fim: textoOuNulo(fim), ativa: recorrencia?.ativa ?? true,
    };
    salvar.mutate({ id: recorrencia?.id, dados }, { onSuccess: aoFechar });
  }

  return (
    <form className="cartao" onSubmit={enviar}>
      <h2>{recorrencia ? 'Editar nota mensal' : 'Nova nota mensal'}</h2>
      {(prestadores.data?.length ?? 0) > 1 ? (
        <label>
          Prestador
          <select value={prestadorId} onChange={(e) => { setPrestadorEscolhido(e.target.value); setServicoId(''); }}>
            <option value="">Selecione…</option>
            {prestadores.data!.map((p) => (
              <option key={p.id} value={p.id}>{p.razaoSocial}</option>
            ))}
          </select>
        </label>
      ) : (
        prestadores.data?.[0] && <p className="detalhe">Prestador: {prestadores.data[0].razaoSocial}</p>
      )}
      {prestadores.data?.length === 0 && (
        <p className="detalhe">Cadastre um <Link to="/prestadores">Prestador</Link> antes.</p>
      )}

      <label>
        Tomador
        <select value={tomadorId} onChange={(e) => setTomadorId(e.target.value)}>
          <option value="">Selecione…</option>
          {tomadores.data?.map((t) => (
            <option key={t.id} value={t.id}>{t.nome}</option>
          ))}
        </select>
      </label>

      <label>
        Serviço
        <select value={servicoId} disabled={prestadorId === ''} onChange={(e) => setServicoId(e.target.value)}>
          <option value="">{prestadorId === '' ? 'Selecione o Prestador primeiro' : 'Selecione…'}</option>
          {servicos.data?.filter((s) => s.confirmadoEm).map((s) => (
            <option key={s.id} value={s.id}>{s.descricao}</option>
          ))}
        </select>
      </label>
      {servicos.data?.some((s) => !s.confirmadoEm) && (
        <p className="detalhe">Só aparecem serviços com a classificação confirmada. <Link to="/servicos">Confirmar serviços</Link>.</p>
      )}

      <label>
        Valor mensal (R$)
        <input inputMode="numeric" placeholder="0,00" value={mascaraDinheiro(digitos)} onChange={(e) => setDigitos(digitosDinheiro(e.target.value))} />
      </label>

      <label>
        Dia do mês
        <input type="number" min={1} max={28} value={dia} onChange={(e) => setDia(e.target.value)} />
      </label>
      <p className="detalhe">
        Vai de 1 a 28: os dias 29, 30 e 31 não existem em todos os meses (fevereiro) e a nota deixaria de sair. Para o fim do mês, use 28.
      </p>
      {!diaValido && <p role="alert" className="erro">Informe um dia de 1 a 28.</p>}

      <label>
        Início (mês/ano)
        <input type="month" value={inicio} onChange={(e) => setInicio(e.target.value)} />
      </label>
      <label>
        Fim (opcional, mês/ano)
        <input type="month" value={fim} onChange={(e) => setFim(e.target.value)} />
      </label>
      {fimAntes && <p role="alert" className="erro">O fim não pode ser anterior ao início.</p>}

      <label>
        Descrição (opcional; padrão: a do Serviço)
        <textarea rows={3} maxLength={1000} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </label>

      {salvar.error && <p role="alert" className="erro">{salvar.error.message}</p>}
      <div className="acoes">
        <button type="submit" disabled={!completo || salvar.isPending}>
          {salvar.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        <button type="button" className="link" onClick={aoFechar}>Cancelar</button>
      </div>
    </form>
  );
}
