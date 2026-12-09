import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { usePrestadores } from '../api/prestadores';
import {
  useBuscaNbs, useBuscaTributacaoNacional, useClassificacoes, useConfirmarServico, useIndicadoresOperacao, useRemoverServico, useSalvarServico, useServicos,
  type AtualizarServico, type CriarServico, type Servico,
} from '../api/servicos';
import { textoOuNulo } from '../util/texto';
import { formatarData } from '../util/certificado';

const ATIVIDADES = [7, 8, 9, 10, 11, 12, 13, 14, 90] as const;
const TRIB_ISSQN = [
  { v: 1, texto: '1 - Tributável' },
  { v: 2, texto: '2 - Imunidade' },
  { v: 3, texto: '3 - Exportação' },
  { v: 4, texto: '4 - Não incidência' },
] as const;

export function Servicos() {
  const prestadores = usePrestadores();
  const [escolhido, setEscolhido] = useState('');
  // Com um único Prestador na conta, ele é o selecionado.
  const unico = prestadores.data?.length === 1 ? prestadores.data[0]!.id : '';
  const prestadorId = escolhido || unico;

  const servicos = useServicos(prestadorId);
  const remover = useRemoverServico();
  const [editando, setEditando] = useState<Servico | 'novo' | null>(null);
  const [confirmando, setConfirmando] = useState<Servico | null>(null);

  if (prestadores.isPending) return <p>Carregando…</p>;
  if (prestadores.error) return <p role="alert" className="erro">{prestadores.error.message}</p>;
  if (prestadores.data.length === 0) {
    return (
      <>
        <h1>Serviços</h1>
        <p>
          Cadastre um <Link to="/prestadores">Prestador</Link> antes de cadastrar serviços.
        </p>
      </>
    );
  }

  return (
    <>
      <h1>Serviços</h1>
      {prestadores.data.length > 1 ? (
        <label>
          Prestador
          <select
            value={prestadorId}
            onChange={(e) => {
              setEscolhido(e.target.value);
              setEditando(null);
              setConfirmando(null);
            }}
          >
            <option value="">Selecione…</option>
            {prestadores.data.map((p) => (
              <option key={p.id} value={p.id}>
                {p.razaoSocial}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="detalhe">Prestador: {prestadores.data[0]!.razaoSocial}</p>
      )}

      {prestadorId === '' && <p>Selecione um Prestador.</p>}
      {prestadorId !== '' && (
        <>
          {servicos.isPending && <p>Carregando…</p>}
          {servicos.error && <p role="alert" className="erro">{servicos.error.message}</p>}
          {servicos.data?.length === 0 && <p>Nenhum serviço cadastrado ainda.</p>}
          <ul className="itens">
            {servicos.data?.map((s) => (
              <li key={s.id} className="item">
                <div>
                  <strong>{s.descricao}</strong>
                  <div className="detalhe">
                    NBS {s.nbs} · cTribNac {s.cTribNac} · cClassTrib {s.cClassTrib}
                  </div>
                  {s.confirmadoEm ? (
                    <span className="selo ok">Confirmado em {formatarData(s.confirmadoEm)}</span>
                  ) : (
                    <span className="selo aviso">Não confirmado</span>
                  )}
                </div>
                <div className="acoes">
                  {!s.confirmadoEm && (
                    <button type="button" onClick={() => { setConfirmando(s); setEditando(null); }}>
                      Revisar e confirmar
                    </button>
                  )}
                  <button type="button" className="link" onClick={() => { setEditando(s); setConfirmando(null); }}>
                    Editar
                  </button>
                  <button
                    type="button"
                    className="link"
                    disabled={remover.isPending}
                    onClick={() => {
                      if (window.confirm('Remover este serviço?')) remover.mutate(s.id);
                    }}
                  >
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {remover.error && <p role="alert" className="erro">{remover.error.message}</p>}
          {editando === null && confirmando === null && (
            <button type="button" onClick={() => setEditando('novo')}>
              Novo serviço
            </button>
          )}
          {confirmando && (
            <ConfirmarClassificacao
              key={confirmando.id}
              servico={servicos.data?.find((s) => s.id === confirmando.id) ?? confirmando}
              aoFechar={() => setConfirmando(null)}
            />
          )}
          {editando !== null && (
            <FormularioServico
              key={editando === 'novo' ? 'novo' : editando.id}
              prestadorId={prestadorId}
              servico={editando === 'novo' ? null : editando}
              aoSalvar={(s) => {
                setEditando(null);
                setConfirmando(s);
              }}
              aoFechar={() => setEditando(null)}
            />
          )}
        </>
      )}
    </>
  );
}

/** Passo explícito: o usuário assume a responsabilidade pela classificação. */
function ConfirmarClassificacao({ servico, aoFechar }: { servico: Servico; aoFechar: () => void }) {
  const confirmar = useConfirmarServico();
  const [ciente, setCiente] = useState(false);

  if (servico.confirmadoEm) {
    return (
      <section className="cartao">
        <h2>Classificação confirmada</h2>
        <p className="sucesso">Confirmada em {formatarData(servico.confirmadoEm)}. Este serviço já pode ser usado na emissão.</p>
        <button type="button" onClick={aoFechar}>
          Fechar
        </button>
      </section>
    );
  }

  return (
    <section className="cartao" aria-labelledby="titulo-confirmar">
      <h2 id="titulo-confirmar">Confirmar a classificação</h2>
      <p>{servico.descricao}</p>
      <dl className="destaque">
        <dt>NBS</dt>
        <dd>{servico.nbs}</dd>
        <dt>cTribNac</dt>
        <dd>{servico.cTribNac}</dd>
        <dt>cClassTrib / CST</dt>
        <dd>
          {servico.cClassTrib} / {servico.cst}
        </dd>
        <dt>cIndOp</dt>
        <dd>{servico.cIndOp ?? 'não informado'}</dd>
      </dl>
      <p className="alerta">
        A classificação tributária deste serviço é de sua responsabilidade. O sistema sugere as opções, mas não decide por você: confira NBS, código de
        tributação nacional e cClassTrib com o seu contador antes de confirmar. Serviço não confirmado não pode ser usado para emitir nota.
      </p>
      <label className="marcar">
        <input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} />
        Conferi a classificação e assumo a responsabilidade por ela.
      </label>
      {confirmar.error && <p role="alert" className="erro">{confirmar.error.message}</p>}
      <div className="acoes">
        <button type="button" disabled={!ciente || confirmar.isPending} onClick={() => confirmar.mutate(servico.id)}>
          {confirmar.isPending ? 'Confirmando…' : 'Confirmar classificação'}
        </button>
        <button type="button" className="link" onClick={aoFechar}>
          Deixar para depois
        </button>
      </div>
    </section>
  );
}

function FormularioServico({ prestadorId, servico, aoSalvar, aoFechar }: { prestadorId: string; servico: Servico | null; aoSalvar: (s: Servico) => void; aoFechar: () => void }) {
  const salvar = useSalvarServico();
  const [v, setV] = useState({
    descricao: servico?.descricao ?? '',
    nbs: servico?.nbs ?? '',
    cTribNac: servico?.cTribNac ?? '',
    cClassTrib: servico?.cClassTrib ?? '',
    cst: servico?.cst ?? '',
    cIndOp: servico?.cIndOp ?? '',
    indFinal: servico?.indFinal === 1,
    cAtivSN: servico?.cAtivSN?.toString() ?? '',
    tribISSQN: String(servico?.tribISSQN ?? 1),
  });
  const indicadores = useIndicadoresOperacao();
  const texto = (k: 'descricao' | 'cTribNac' | 'cIndOp' | 'cAtivSN' | 'tribISSQN') => ({
    value: v[k],
    onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }),
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    const comuns = {
      descricao: v.descricao.trim(),
      nbs: v.nbs,
      cTribNac: v.cTribNac.trim(),
      cClassTrib: v.cClassTrib,
      cst: v.cst,
      cIndOp: textoOuNulo(v.cIndOp),
      indFinal: (v.indFinal ? 1 : 0) as 0 | 1,
      cAtivSN: v.cAtivSN === '' ? null : (Number(v.cAtivSN) as CriarServico['cAtivSN']),
      tribISSQN: Number(v.tribISSQN) as CriarServico['tribISSQN'],
    };
    const dados: CriarServico | AtualizarServico = servico ? comuns : { ...comuns, prestadorId };
    salvar.mutate({ id: servico?.id, dados }, { onSuccess: aoSalvar });
  }

  const falta = v.nbs === '' || v.cClassTrib === '';

  return (
    <form className="cartao" onSubmit={enviar}>
      <h2>{servico ? 'Editar serviço' : 'Novo serviço'}</h2>
      {servico && <p className="detalhe">Alterar a classificação (NBS, cTribNac, cClassTrib, cIndOp, cAtivSN ou tribISSQN) exige nova confirmação.</p>}
      <label>
        Descrição do serviço
        <textarea {...texto('descricao')} required minLength={3} maxLength={1000} rows={3} />
      </label>

      <BuscaNbs valor={v.nbs} aoEscolher={(nbs) => setV({ ...v, nbs })} />
      <BuscaTributacaoNacional valor={v.cTribNac} aoEscolher={(cTribNac) => setV({ ...v, cTribNac })} />
      <label>
        Código de tributação nacional (cTribNac, 6 dígitos da LC 116)
        <input {...texto('cTribNac')} required inputMode="numeric" pattern="\d{6}" maxLength={6} />
      </label>
      <BuscaClassificacao nbs={v.nbs} valor={v.cClassTrib} aoEscolher={(c) => setV({ ...v, cClassTrib: c.cClassTrib, cst: c.cst })} />

      <label>
        Indicador de operação (cIndOp)
        <select {...texto('cIndOp')}>
          <option value="">Nenhum</option>
          {indicadores.data
            ?.filter((i) => i.indNFSe)
            .map((i) => (
              <option key={i.codigo} value={i.codigo}>
                {i.codigo}
                {i.tipoOperacao ? ` - ${i.tipoOperacao}` : ''}
                {i.localFornecimento ? ` (${i.localFornecimento})` : ''}
              </option>
            ))}
        </select>
      </label>
      <label>
        ISSQN (tribISSQN)
        <select {...texto('tribISSQN')}>
          {TRIB_ISSQN.map((t) => (
            <option key={t.v} value={t.v}>
              {t.texto}
            </option>
          ))}
        </select>
      </label>
      <label>
        Atividade do Simples (cAtvSN)
        <select {...texto('cAtivSN')}>
          <option value="">Usar a do Prestador</option>
          {ATIVIDADES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <label className="marcar">
        <input type="checkbox" checked={v.indFinal} onChange={(e) => setV({ ...v, indFinal: e.target.checked })} />
        Destinatário é consumidor final (indFinal)
      </label>
      {salvar.error && <p role="alert" className="erro">{salvar.error.message}</p>}
      <div className="acoes">
        <button type="submit" disabled={salvar.isPending || falta}>
          {salvar.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        <button type="button" className="link" onClick={aoFechar}>
          Cancelar
        </button>
      </div>
      {falta && <p className="detalhe">Escolha o NBS e o cClassTrib nas listas para salvar.</p>}
    </form>
  );
}

function BuscaTributacaoNacional({ valor, aoEscolher }: { valor: string; aoEscolher: (codigo: string) => void }) {
  const [q, setQ] = useState('');
  const busca = useBuscaTributacaoNacional(q);
  return (
    <fieldset className="busca">
      <legend>Lista nacional de serviços</legend>
      <label>
        Buscar serviço (código ou descrição)
        <input value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {busca.isFetching && <p className="detalhe">Buscando…</p>}
      {busca.error && <p role="alert" className="erro">{busca.error.message}</p>}
      {busca.data?.length === 0 && <p className="detalhe">Nenhum serviço encontrado.</p>}
      <ul className="opcoes">
        {busca.data?.map((o) => (
          <li key={o.codigo}>
            <button type="button" className="opcao" aria-pressed={o.codigo === valor} onClick={() => aoEscolher(o.codigo)}>
              {o.codigo} - {o.descricao}
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

function BuscaNbs({ valor, aoEscolher }: { valor: string; aoEscolher: (codigo: string) => void }) {
  const [q, setQ] = useState('');
  const busca = useBuscaNbs(q);
  return (
    <fieldset className="busca">
      <legend>NBS</legend>
      <p className="detalhe">Selecionado: {valor || 'nenhum'}</p>
      <label>
        Buscar NBS (código ou descrição)
        <input value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {busca.isFetching && <p className="detalhe">Buscando…</p>}
      {busca.error && <p role="alert" className="erro">{busca.error.message}</p>}
      {busca.data?.length === 0 && <p className="detalhe">Nenhum NBS encontrado.</p>}
      <ul className="opcoes">
        {busca.data?.map((o) => (
          <li key={o.codigo}>
            <button type="button" className="opcao" aria-pressed={o.codigo === valor} onClick={() => aoEscolher(o.codigo)}>
              {o.codigo} - {o.descricao}
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

function BuscaClassificacao({ nbs, valor, aoEscolher }: { nbs: string; valor: string; aoEscolher: (c: { cClassTrib: string; cst: string }) => void }) {
  const [q, setQ] = useState('');
  const lista = useClassificacoes(nbs);
  const termo = q.trim().toLowerCase();
  const filtradas = (lista.data ?? [])
    .filter((c) => termo === '' || c.cClassTrib.startsWith(termo) || c.descricao.toLowerCase().includes(termo) || c.tratamento.toLowerCase().includes(termo))
    .slice(0, 30);
  return (
    <fieldset className="busca">
      <legend>Classificação tributária (cClassTrib)</legend>
      <p className="detalhe">Selecionada: {valor || 'nenhuma'}{nbs ? ' (lista filtrada pelo NBS escolhido)' : ''}</p>
      <label>
        Filtrar classificações
        <input value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {lista.isPending && <p className="detalhe">Carregando…</p>}
      {lista.error && <p role="alert" className="erro">{lista.error.message}</p>}
      <ul className="opcoes">
        {filtradas.map((c) => (
          <li key={c.cClassTrib}>
            <button type="button" className="opcao" aria-pressed={c.cClassTrib === valor} onClick={() => aoEscolher(c)}>
              {c.cClassTrib} - {c.descricao} ({c.tratamento})
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
