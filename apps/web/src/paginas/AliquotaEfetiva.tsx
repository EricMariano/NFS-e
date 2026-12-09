import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  useAliquotaEfetiva, useMovimentos, useRemoverMovimento, useSalvarConferenciaDas, useSalvarMovimento, useSugerirReceita, type AliquotaEfetiva, type Movimento,
} from '../api/aliquotaEfetiva';
import { usePrestadores } from '../api/prestadores';
import { decimalDeDigitos, digitosDeDecimal, digitosDinheiro, formatarReais, hojeIso, mascaraDinheiro } from '../util/dinheiro';
import { formatarMes, formatarPercentual, razaoParaPercentual, somarMeses } from '../util/percentual';

const ANEXOS = ['I', 'II', 'III', 'IV', 'V'] as const;
const CHAVE_ANEXO = { I: 'anexoI', II: 'anexoII', III: 'anexoIII', IV: 'anexoIV', V: 'anexoV' } as const;

export function AliquotaEfetivaPagina() {
  const prestadores = usePrestadores();
  const [escolhido, setEscolhido] = useState('');
  const [competencia, setCompetencia] = useState(() => hojeIso().slice(0, 7));

  const unico = prestadores.data?.length === 1 ? prestadores.data[0]!.id : '';
  const prestadorId = escolhido || unico;

  if (prestadores.isPending) return <p>Carregando…</p>;
  if (prestadores.error) return <p role="alert" className="erro">{prestadores.error.message}</p>;
  if (prestadores.data.length === 0) {
    return (
      <>
        <h1>Alíquota efetiva</h1>
        <p>
          Cadastre um <Link to="/prestadores">Prestador</Link> para calcular a alíquota efetiva do Simples.
        </p>
      </>
    );
  }
  const prestador = prestadores.data.find((p) => p.id === prestadorId);
  const competenciaValida = /^\d{4}-(0[1-9]|1[0-2])$/.test(competencia);

  return (
    <>
      <h1>Alíquota efetiva</h1>
      <Explicacao />
      <div className="cartao">
        <div className="filtros">
          {prestadores.data.length > 1 && (
            <label>
              Prestador
              <select value={prestadorId} onChange={(e) => setEscolhido(e.target.value)}>
                <option value="">Escolha…</option>
                {prestadores.data.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.razaoSocial}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Competência (mês do cálculo)
            <input type="month" value={competencia} onChange={(e) => setCompetencia(e.target.value)} required />
          </label>
        </div>
        {prestador && !prestador.dataInicioAtividade && (
          <p className="detalhe">
            Sem a data de início de atividade, o cálculo supõe uma empresa com mais de 13 meses de atividade. Se a sua abriu há menos tempo, informe a data no{' '}
            <Link to="/prestadores">cadastro do Prestador</Link>.
          </p>
        )}
      </div>
      {prestadorId && competenciaValida && (
        <>
          <GradeMeses key={`${prestadorId}-${competencia}`} prestadorId={prestadorId} competencia={competencia} />
          <Resultado prestadorId={prestadorId} competencia={competencia} />
        </>
      )}
      {prestadorId && !competenciaValida && <p className="erro">Informe a competência no formato mês/ano.</p>}
    </>
  );
}

function Explicacao() {
  return (
    <details className="cartao">
      <summary>O que é RBT12 e Fator R?</summary>
      <p>
        <strong>RBT12</strong> é a receita bruta total dos últimos 12 meses: a soma de tudo que a empresa faturou nesse período. Ela decide em qual faixa da tabela do Simples a
        empresa cai, e portanto qual a alíquota. A partir de 2027 os 12 meses terminam dois meses antes da competência (o mês imediatamente anterior não entra).
      </p>
      <p>
        <strong>Fator R</strong> é a folha de pagamento dos mesmos 12 meses dividida pela receita deles. A folha é a soma de salários, pró-labore e encargos. Para serviços como o desenvolvimento
        de software, se o Fator R for 28% ou mais a empresa paga pelo Anexo III (alíquota menor); abaixo disso, pelo Anexo V.
      </p>
      <p>
        A <strong>alíquota efetiva</strong> é o percentual que a empresa realmente paga no mês, calculado a partir da faixa. É dela que saem as parcelas de CBS e IBS usadas nas notas.
        Preencha receita e folha dos meses abaixo e confira o resultado com o extrato do seu DAS.
      </p>
    </details>
  );
}

// ---------- lançamento mensal ----------

function GradeMeses({ prestadorId, competencia }: { prestadorId: string; competencia: string }) {
  // 13 meses anteriores à competência cobrem as duas regras de janela (até 2026 e 2027 em diante).
  const meses = Array.from({ length: 13 }, (_, i) => somarMeses(competencia, i - 13));
  const movimentos = useMovimentos(prestadorId, meses[0]!, meses[12]!);
  const porMes = new Map(movimentos.data?.map((m) => [m.competencia, m]));

  return (
    <section className="cartao" aria-labelledby="titulo-grade">
      <h2 id="titulo-grade">Receita e folha dos meses anteriores</h2>
      <p className="detalhe">
        Receita bruta e folha (salários, pró-labore e encargos) de cada mês. Mês sem lançamento conta como zero. Use a soma das notas emitidas para trazer a receita do mês: você
        confere o valor e clica em Salvar.
      </p>
      {movimentos.isPending && <p>Carregando…</p>}
      {movimentos.error && <p role="alert" className="erro">{movimentos.error.message}</p>}
      {movimentos.data && (
        <div className="tabela-rolavel">
          <table className="grade">
            <thead>
              <tr>
                <th>Mês</th>
                <th>Receita bruta</th>
                <th>Folha</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((mes) => {
                const m = porMes.get(mes);
                return <LinhaMes key={`${mes}-${m?.atualizadoEm ?? 'novo'}`} prestadorId={prestadorId} mes={mes} movimento={m} />;
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function LinhaMes({ prestadorId, mes, movimento }: { prestadorId: string; mes: string; movimento?: Movimento }) {
  const salvar = useSalvarMovimento(prestadorId);
  const remover = useRemoverMovimento(prestadorId);
  const sugerir = useSugerirReceita(prestadorId);
  const [receita, setReceita] = useState(movimento ? digitosDeDecimal(movimento.receitaBruta) : '');
  const [folha, setFolha] = useState(movimento ? digitosDeDecimal(movimento.folha) : '');
  const [origem, setOrigem] = useState<'manual' | 'notas'>(movimento?.origemReceita ?? 'manual');
  const [aviso, setAviso] = useState<string | null>(null);
  const rotulo = formatarMes(mes);
  const erro = salvar.error ?? remover.error ?? sugerir.error;

  function usarNotas() {
    setAviso(null);
    sugerir.mutate(mes, {
      onSuccess: (s) => {
        setReceita(digitosDinheiro(s.receitaSugerida.replace('.', '')));
        setOrigem('notas');
        setAviso(
          s.quantidadeNotas === 0
            ? 'Nenhuma nota emitida neste mês.'
            : `Soma de ${s.quantidadeNotas} nota(s) emitida(s): ${formatarReais(s.receitaSugerida)}. Clique em Salvar para lançar.`,
        );
      },
    });
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    salvar.mutate({ competencia: mes, dados: { receitaBruta: decimalDeDigitos(receita) || '0.00', folha: decimalDeDigitos(folha) || '0.00', origemReceita: origem } });
  }

  return (
    <>
      <tr>
        <th scope="row">
          {rotulo}
          {!movimento && <span className="detalhe"> sem lançamento</span>}
        </th>
        <td>
          <input
            aria-label={`Receita bruta de ${rotulo}`}
            inputMode="numeric"
            placeholder="0,00"
            value={mascaraDinheiro(receita)}
            onChange={(e) => {
              setReceita(digitosDinheiro(e.target.value));
              setOrigem('manual');
            }}
          />
        </td>
        <td>
          <input aria-label={`Folha de ${rotulo}`} inputMode="numeric" placeholder="0,00" value={mascaraDinheiro(folha)} onChange={(e) => setFolha(digitosDinheiro(e.target.value))} />
        </td>
        <td>
          <form className="acoes" onSubmit={enviar}>
            <button type="submit" disabled={salvar.isPending} aria-label={`Salvar ${rotulo}`}>
              Salvar
            </button>
            <button type="button" className="link" onClick={usarNotas} disabled={sugerir.isPending} aria-label={`Usar a soma das notas emitidas em ${rotulo}`}>
              Usar a soma das notas emitidas
            </button>
            {movimento && (
              <button type="button" className="link" disabled={remover.isPending} onClick={() => remover.mutate(mes)} aria-label={`Remover lançamento de ${rotulo}`}>
                Remover
              </button>
            )}
          </form>
        </td>
      </tr>
      {(aviso || erro) && (
        <tr>
          <td colSpan={4}>
            {aviso && <p className="detalhe">{aviso}</p>}
            {erro && <p role="alert" className="erro">{erro.message}</p>}
          </td>
        </tr>
      )}
    </>
  );
}

// ---------- resultado e conferência ----------

function Resultado({ prestadorId, competencia }: { prestadorId: string; competencia: string }) {
  const calculo = useAliquotaEfetiva(prestadorId, competencia);

  return (
    <section className="cartao" aria-labelledby="titulo-resultado">
      <h2 id="titulo-resultado">Resultado de {formatarMes(competencia)}</h2>
      {calculo.isPending && <p>Calculando…</p>}
      {calculo.error && <p role="alert" className="erro">{calculo.error.message}</p>}
      {calculo.data && <DetalheCalculo prestadorId={prestadorId} calculo={calculo.data} />}
    </section>
  );
}

function DetalheCalculo({ prestadorId, calculo }: { prestadorId: string; calculo: AliquotaEfetiva }) {
  const m = calculo.memoria;
  return (
    <>
      <dl className="destaque">
        <dt>RBT12 (receita dos 12 meses)</dt>
        <dd>{m.rbt12 === null ? 'Sem RBT12 (início de atividade)' : formatarReais(m.rbt12)}</dd>
        <dt>Folha dos 12 meses</dt>
        <dd>{m.folhaSomada === null ? '—' : formatarReais(m.folhaSomada)}</dd>
        <dt>Fator R</dt>
        <dd>
          {formatarPercentual(razaoParaPercentual(m.fatorR.razaoTruncada), 0)}% — {m.fatorR.atingeLimite ? 'atinge' : 'não atinge'} o mínimo de 28%
        </dd>
        <dt>Faixa da tabela</dt>
        <dd>{m.faixa}ª</dd>
        {m.anexoAplicado && (
          <>
            <dt>Anexo aplicado ao serviço</dt>
            <dd>Anexo {m.anexoAplicado}</dd>
          </>
        )}
      </dl>

      <table className="grade">
        <caption>Alíquota efetiva por anexo</caption>
        <thead>
          <tr>
            <th>Anexo</th>
            <th>Alíquota efetiva</th>
            <th>CBS</th>
            <th>IBS</th>
          </tr>
        </thead>
        <tbody>
          {ANEXOS.map((a) => {
            const par = calculo.aliquotasEfetivas?.[CHAVE_ANEXO[a]];
            return (
              <tr key={a} aria-current={m.anexoAplicado === a ? 'true' : undefined}>
                <th scope="row">{a}</th>
                <td>{formatarPercentual(m.anexos[a]!.aliquotaEfetiva)}%</td>
                <td>{par ? `${formatarPercentual(par.pCBSSN)}%` : '—'}</td>
                <td>{par?.pIBSSN ? `${formatarPercentual(par.pIBSSN)}%` : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {calculo.avisos.length > 0 && (
        <ul className="avisos">
          {calculo.avisos.map((a) => (
            <li key={a} className="alerta">
              {a}
            </li>
          ))}
        </ul>
      )}
      {calculo.mesesSemLancamento.length > 0 && (
        <p className="detalhe">Meses sem lançamento: {calculo.mesesSemLancamento.map(formatarMes).join(', ')}.</p>
      )}

      <details>
        <summary>Memória de cálculo</summary>
        <ol className="memoria">
          {calculo.memoriaLegivel.map((linha, i) => (
            <li key={i}>{linha}</li>
          ))}
        </ol>
      </details>

      <ConferenciaDas prestadorId={prestadorId} calculo={calculo} />
    </>
  );
}

/** Aceita "7,575" ou "7.575" e devolve o texto da API (ponto decimal); null se inválido. */
function aliquotaParaApi(texto: string): string | null {
  const t = texto.trim().replace(',', '.');
  return /^\d{1,3}(\.\d{1,4})?$/.test(t) && Number(t) <= 100 ? t : null;
}

function ConferenciaDas({ prestadorId, calculo }: { prestadorId: string; calculo: AliquotaEfetiva }) {
  const salvar = useSalvarConferenciaDas(prestadorId);
  const c = calculo.conferencia;
  const [aliquota, setAliquota] = useState(c ? c.aliquotaInformada.replace('.', ',') : '');
  const [valorDas, setValorDas] = useState(c?.valorDas ? digitosDeDecimal(c.valorDas) : '');
  const [invalida, setInvalida] = useState(false);

  function enviar(e: FormEvent) {
    e.preventDefault();
    const a = aliquotaParaApi(aliquota);
    setInvalida(a === null);
    if (a === null) return;
    salvar.mutate({ competencia: calculo.competencia, dados: { aliquotaInformada: a, valorDas: decimalDeDigitos(valorDas) || null } });
  }

  return (
    <form className="conferencia" onSubmit={enviar}>
      <h3>Conferência com o extrato do DAS</h3>
      <p className="detalhe">Informe a alíquota efetiva que aparece no extrato do DAS desta competência. A conferência é só para você comparar: ela não muda o cálculo.</p>
      <div className="filtros">
        <label>
          Alíquota efetiva do extrato (%)
          <input inputMode="decimal" placeholder="0,0000" value={aliquota} onChange={(e) => setAliquota(e.target.value)} />
        </label>
        <label>
          Valor do DAS (opcional)
          <input inputMode="numeric" placeholder="0,00" value={mascaraDinheiro(valorDas)} onChange={(e) => setValorDas(digitosDinheiro(e.target.value))} />
        </label>
      </div>
      {invalida && <p role="alert" className="erro">Informe a alíquota como percentual de 0 a 100 com até 4 casas decimais, por exemplo 7,5750.</p>}
      {salvar.error && <p role="alert" className="erro">{salvar.error.message}</p>}
      <div className="acoes">
        <button type="submit" disabled={salvar.isPending}>
          {salvar.isPending ? 'Conferindo…' : 'Conferir'}
        </button>
        <SeloConferencia status={calculo.statusConferencia} />
      </div>
      {c && (
        <p className="detalhe">
          Anexo {c.anexoConferido}: calculada {formatarPercentual(c.aliquotaCalculada)}%, informada {formatarPercentual(c.aliquotaInformada)}%, diferença {formatarPercentual(c.diferenca)} ponto(s) percentual(is).
          {c.status === 'diverge' && ' Confira se os lançamentos de receita e folha estão completos e se o extrato é desta competência.'}
        </p>
      )}
    </form>
  );
}

function SeloConferencia({ status }: { status: AliquotaEfetiva['statusConferencia'] }) {
  if (status === 'confere') return <span className="selo ok">Confere</span>;
  if (status === 'diverge') return <span className="selo erro-selo">Diverge</span>;
  return <span className="selo neutro">Sem conferência</span>;
}
