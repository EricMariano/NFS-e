import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { usePrestadores } from '../api/prestadores';
import { useServicos } from '../api/servicos';
import { useSimular, type Cenario, type Simulacao, type ValorOrigem, type ValoresCenario } from '../api/simulacoes';
import { decimalDeDigitos, diferencaDecimal, digitosDinheiro, formatarReais, formatarReaisComSinal, mascaraDinheiro } from '../util/dinheiro';
import { formatarMes, formatarPercentual } from '../util/percentual';

const ORIGENS: Record<ValorOrigem['origem'], { rotulo: string; icone: string; ajuda: string }> = {
  'calculadora-simples': { rotulo: 'Calculadora oficial', icone: '✓', ajuda: 'Valor devolvido pela calculadora oficial do Simples Nacional.' },
  'calculadora-regular': { rotulo: 'Calculadora oficial', icone: '✓', ajuda: 'Valor devolvido pela calculadora oficial do IBS/CBS.' },
  'aliquota-efetiva': { rotulo: 'Alíquota efetiva', icone: '%', ajuda: 'Alíquota efetiva do Simples calculada a partir da RBT12 e do anexo.' },
  agregacao: { rotulo: 'Soma', icone: '∑', ajuda: 'Soma ou diferença de outros valores desta tabela.' },
  informado: { rotulo: 'Informado', icone: '✎', ajuda: 'Valor que você informou.' },
};

const LINHAS: { chave: keyof ValoresCenario; rotulo: string; destaque?: boolean }[] = [
  { chave: 'das', rotulo: 'DAS do mês' },
  { chave: 'ibsCbsDestacado', rotulo: 'IBS/CBS destacado na nota' },
  { chave: 'creditoTomador', rotulo: 'Crédito do Tomador' },
  { chave: 'custoEfetivoTomador', rotulo: 'Custo efetivo para o Tomador', destaque: true },
  { chave: 'cargaTotalPrestador', rotulo: 'Carga do Prestador', destaque: true },
];

/** Percentual opcional em texto. */
const pp = (v: string | undefined, casas: number) => (v ? formatarPercentual(v, casas) : '—');

const ID_2026 = 'A';
const ID_POR_DENTRO = 'B';
const ID_POR_FORA = 'C';
const ID_ISS_FORA = 'C_ISS_FORA_DA_BASE';

export function Simulador() {
  const prestadores = usePrestadores();
  const simular = useSimular();
  const [escolhido, setEscolhido] = useState('');
  const [servicoEscolhido, setServicoEscolhido] = useState('');
  const [valor, setValor] = useState('');
  const [rbt12, setRbt12] = useState('');
  const [folha12, setFolha12] = useState('');
  const [credito, setCredito] = useState('');
  const [erro, setErro] = useState('');

  const unico = prestadores.data?.length === 1 ? prestadores.data[0]!.id : '';
  const prestadorId = escolhido || unico;
  const servicos = useServicos(prestadorId);
  const servicoUnico = servicos.data?.length === 1 ? servicos.data[0]!.id : '';
  const servicoId = servicoEscolhido && servicos.data?.some((s) => s.id === servicoEscolhido) ? servicoEscolhido : servicoUnico;

  if (prestadores.isPending) return <p>Carregando…</p>;
  if (prestadores.error) return <p role="alert" className="erro">{prestadores.error.message}</p>;
  if (prestadores.data.length === 0) {
    return (
      <>
        <h1>Simulador</h1>
        <p>
          Cadastre um <Link to="/prestadores">Prestador</Link> e um <Link to="/servicos">Serviço</Link> para simular.
        </p>
      </>
    );
  }

  const mudou = (f: (v: string) => void) => (e: { target: { value: string } }) => {
    f(digitosDinheiro(e.target.value));
    setErro('');
  };

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!prestadorId) return setErro('Escolha o Prestador.');
    if (!servicoId) return setErro('Escolha o Serviço.');
    if (valor === '' || /^0+$/.test(valor)) return setErro('Informe o valor mensal, maior que zero.');
    if ((rbt12 === '') !== (folha12 === '')) return setErro('Informe a RBT12 e a folha dos 12 meses juntas, ou deixe as duas em branco.');
    setErro('');
    simular.mutate({
      prestadorId,
      servicoId,
      valorMensal: decimalDeDigitos(valor),
      modoPreco: 'preco_mais_tributo',
      ...(rbt12 !== '' && { rbt12: decimalDeDigitos(rbt12), folha12: decimalDeDigitos(folha12) }),
      ...(credito !== '' && { creditoComprasPrestador: decimalDeDigitos(credito) }),
    });
  }

  return (
    <>
      <h1>Simulador 2026 × 2027</h1>
      <p className="detalhe">Compare o Simples como é hoje com o IBS/CBS de 2027, dentro do DAS ("por dentro") ou fora dele ("por fora"). Nada é gravado.</p>
      <form className="cartao" onSubmit={enviar} noValidate>
        <div className="filtros">
          {prestadores.data.length > 1 && (
            <label>
              Prestador
              <select value={prestadorId} onChange={(e) => { setEscolhido(e.target.value); setServicoEscolhido(''); }}>
                <option value="">Escolha…</option>
                {prestadores.data.map((p) => (
                  <option key={p.id} value={p.id}>{p.razaoSocial}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Serviço
            <select value={servicoId} onChange={(e) => setServicoEscolhido(e.target.value)} disabled={!prestadorId}>
              <option value="">Escolha…</option>
              {servicos.data?.map((s) => (
                <option key={s.id} value={s.id}>{s.descricao}</option>
              ))}
            </select>
          </label>
          <label>
            Valor mensal do serviço (R$)
            <input inputMode="numeric" value={mascaraDinheiro(valor)} onChange={mudou(setValor)} placeholder="0,00" />
          </label>
        </div>
        {prestadorId && servicos.data?.length === 0 && (
          <p className="detalhe">Este Prestador ainda não tem Serviço. Cadastre um na tela de <Link to="/servicos">Serviços</Link>.</p>
        )}
        <details>
          <summary>Opcional: RBT12 e folha, crédito de compras</summary>
          <div className="filtros opcionais">
            <label>
              RBT12 (receita dos últimos 12 meses, R$)
              <input inputMode="numeric" value={mascaraDinheiro(rbt12)} onChange={mudou(setRbt12)} placeholder="0,00" />
            </label>
            <label>
              Folha dos últimos 12 meses (R$)
              <input inputMode="numeric" value={mascaraDinheiro(folha12)} onChange={mudou(setFolha12)} placeholder="0,00" />
            </label>
            <label>
              Crédito de compras do Prestador no mês (R$)
              <input inputMode="numeric" value={mascaraDinheiro(credito)} onChange={mudou(setCredito)} placeholder="0,00" />
            </label>
          </div>
          <p className="detalhe">
            Sem RBT12 e folha, o simulador usa a receita e a folha que você lançou na tela <Link to="/aliquota-efetiva">Alíquota efetiva</Link>. Informe os dois aqui só se ainda não lançou os
            movimentos. O crédito de compras é o IBS/CBS destacado nas notas de compra que dão crédito ao Prestador; ele só entra no cenário "por fora" e é somado como informado.
          </p>
        </details>
        {erro && <p role="alert" className="erro">{erro}</p>}
        <div className="acoes">
          <button type="submit" disabled={simular.isPending}>{simular.isPending ? 'Simulando…' : 'Simular'}</button>
        </div>
      </form>
      {simular.error && <p role="alert" className="erro">{simular.error.message}</p>}
      {simular.data && <Resultado simulacao={simular.data} />}
    </>
  );
}

function Resultado({ simulacao }: { simulacao: Simulacao }) {
  const { meta, cenarios } = simulacao;
  const principais = cenarios.filter((c) => c.id !== ID_ISS_FORA);
  const variacao = cenarios.find((c) => c.id === ID_ISS_FORA);
  const naoFixada = cenarios.find((c) => c.aliquotas?.status === 'nao_fixada');

  return (
    <section aria-label="Resultado da simulação" className="resultado">
      <Conclusao cenarios={cenarios} />
      <p className="alerta" role="note">Simulação informativa. Confirme a decisão com seu contador.</p>
      {naoFixada?.aliquotas && (
        <p className="alerta">
          <strong>Alíquota de 2027 ainda não fixada.</strong> O "por fora" usa a alíquota de referência (CBS {pp(naoFixada.aliquotas.cbs, 2)}%, IBS{' '}
          {pp(naoFixada.aliquotas.ibs, 2)}%); o valor pode mudar quando o Senado fixar. Fonte: {naoFixada.aliquotas.fonte ?? 'não informada'}.
        </p>
      )}
      <div className="cartao">
        <h2>Cenários lado a lado</h2>
        <div className="tabela-rolavel">
          <table className="grade comparacao">
            <thead>
              <tr>
                <th scope="col"><span className="so-leitor">Item</span></th>
                {principais.map((c) => (
                  <th key={c.id} scope="col">
                    {c.nome}
                    <span className="detalhe bloco">{c.explicacao}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {LINHAS.map((l) => (
                <tr key={l.chave} className={l.destaque ? 'linha-destaque' : undefined}>
                  <th scope="row">{l.rotulo}</th>
                  {principais.map((c) => (
                    <td key={c.id}>{celula(c, l.chave)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="detalhe">
          Legenda dos números: <span title={ORIGENS['calculadora-regular'].ajuda}>✓ calculadora oficial</span>, <span title={ORIGENS['aliquota-efetiva'].ajuda}>% alíquota efetiva</span>,{' '}
          <span title={ORIGENS.agregacao.ajuda}>∑ soma</span>, <span title={ORIGENS.informado.ajuda}>✎ informado</span>.
        </p>
      </div>
      {principais.filter((c) => !c.disponivel || c.avisos.length > 0).map((c) => (
        <div key={c.id} className="cartao">
          <h3>{c.nome}</h3>
          {!c.disponivel && <p role="alert" className="alerta perigo">Cenário indisponível: {c.motivoIndisponivel ?? 'motivo não informado.'}</p>}
          <ul className="avisos">
            {c.avisos.map((a) => (
              <li key={a} className="alerta">{a}</li>
            ))}
          </ul>
        </div>
      ))}
      {variacao && <Variacao cenario={variacao} />}
      <div className="cartao">
        <h2>Avisos</h2>
        <ul className="avisos">
          {meta.avisos.map((a) => (
            <li key={a} className="alerta">{a}</li>
          ))}
        </ul>
        <h3>Janela de opção pelo regime regular</h3>
        <p className="detalhe">
          Por dentro ou por fora é uma opção do Prestador, semestral e irretratável. A janela para valer em 1º/1/2027 fechou em 30/9/2026. A próxima vai de 1º a 31/3/2027, com efeitos em
          1º/7/2027, salvo início de atividade. Confirme as datas com o seu contador.
        </p>
      </div>
      <Memoria simulacao={simulacao} />
    </section>
  );
}

function celula(c: Cenario, chave: keyof ValoresCenario) {
  if (!c.valores) return <span className="detalhe">Indisponível</span>;
  const v = c.valores[chave];
  return v ? <Valor v={v} /> : '—';
}

function Valor({ v }: { v: ValorOrigem }) {
  const o = ORIGENS[v.origem];
  return (
    <>
      <span className="valor">{formatarReais(v.valor)}</span>
      <span className="origem" title={o.ajuda}>
        <span aria-hidden="true">{o.icone}</span> {o.rotulo}
      </span>
    </>
  );
}

function Conclusao({ cenarios }: { cenarios: Cenario[] }) {
  const dentro = cenarios.find((c) => c.id === ID_POR_DENTRO)?.valores;
  const fora = cenarios.find((c) => c.id === ID_POR_FORA)?.valores;
  const hoje = cenarios.find((c) => c.id === ID_2026)?.valores;
  if (!dentro || !fora) {
    return (
      <div className="cartao conclusao">
        <h2>Conclusão</h2>
        <p>Não foi possível comparar "por dentro" e "por fora" porque um dos cenários está indisponível. Veja o motivo abaixo.</p>
      </div>
    );
  }
  const difCusto = diferencaDecimal(fora.custoEfetivoTomador.valor, dentro.custoEfetivoTomador.valor);
  const difCarga = diferencaDecimal(fora.cargaTotalPrestador.valor, dentro.cargaTotalPrestador.valor);
  const rotulo = (d: string) => (d.startsWith('-') ? 'menor' : d === '0.00' ? 'igual' : 'maior');
  return (
    <div className="cartao conclusao">
      <h2>Conclusão</h2>
      <p>
        Para o seu cliente empresa, o custo efetivo fica <strong>{formatarReais(dentro.custoEfetivoTomador.valor)}</strong> no cenário por dentro e{' '}
        <strong>{formatarReais(fora.custoEfetivoTomador.valor)}</strong> por fora ({rotulo(difCusto)}
        {difCusto !== '0.00' && <>: {formatarReaisComSinal(difCusto)}</>}).
      </p>
      <p>
        Para você, a carga do Prestador fica <strong>{formatarReais(dentro.cargaTotalPrestador.valor)}</strong> por dentro e{' '}
        <strong>{formatarReais(fora.cargaTotalPrestador.valor)}</strong> por fora (diferença de {formatarReaisComSinal(difCarga)}).
        {hoje && <> Em 2026, o DAS é {formatarReais(hoje.das.valor)}.</>}
      </p>
    </div>
  );
}

function Variacao({ cenario }: { cenario: Cenario }) {
  return (
    <details className="cartao secundario">
      <summary>
        Variação: {cenario.nome} <span className="selo aviso">a confirmar com o contador</span>
      </summary>
      <p className="detalhe">{cenario.explicacao}</p>
      {cenario.disponivel && cenario.valores ? (
        <dl className="destaque">
          {LINHAS.map((l) => (
            <div key={l.chave} className="par">
              <dt>{l.rotulo}</dt>
              <dd>{celula(cenario, l.chave)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p role="alert" className="alerta perigo">Cenário indisponível: {cenario.motivoIndisponivel ?? 'motivo não informado.'}</p>
      )}
      <ul className="avisos">
        {cenario.avisos.map((a) => (
          <li key={a} className="alerta">{a}</li>
        ))}
      </ul>
    </details>
  );
}

function Memoria({ simulacao }: { simulacao: Simulacao }) {
  const { meta, cenarios } = simulacao;
  return (
    <details className="cartao">
      <summary>Como calculamos</summary>
      <dl className="destaque">
        <dt>Origem da alíquota efetiva</dt>
        <dd>{meta.fonteAliquotaEfetiva === 'manual' ? 'RBT12 e folha informadas aqui' : 'Receita e folha lançadas'}</dd>
        <dt>Competência de 2026 / 2027</dt>
        <dd>{formatarMes(meta.competencia2026)} / {formatarMes(meta.competencia2027)}</dd>
        <dt>RBT12 (2027)</dt>
        <dd>{meta.rbt12 ? formatarReais(meta.rbt12) : '—'}</dd>
        <dt>Fator R atingido</dt>
        <dd>{meta.fatorR ? 'Sim (28% ou mais)' : 'Não'}</dd>
        <dt>Anexo aplicado</dt>
        <dd>{meta.anexo ?? '—'}</dd>
      </dl>
      {cenarios.map((c) => (
        <div key={c.id}>
          <h3>{c.nome}</h3>
          {c.aliquotas && (
            <p className="detalhe">
              Alíquotas: CBS {pp(c.aliquotas.cbs, 4)}%, IBS {pp(c.aliquotas.ibs, 4)}% (
              {c.aliquotas.origem === 'calculadora-simples' ? 'parcelas da alíquota efetiva do Simples' : 'alíquotas de referência'}).
            </p>
          )}
          <ul className="memoria">
            {Object.entries(c.auditoria)
              .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
              .map(([k, v]) => (
                <li key={k}>
                  {k}: {String(v)}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </details>
  );
}
