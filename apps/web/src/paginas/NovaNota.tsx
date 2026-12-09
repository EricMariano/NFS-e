import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCriarNota, usePreviaIbsCbs, type PreviaIbsCbs } from '../api/notas';
import { usePrestadores } from '../api/prestadores';
import { useServicos } from '../api/servicos';
import { useTomadores } from '../api/tomadores';
import { situacaoCertificado } from '../util/certificado';
import { decimalDeDigitos, digitosDinheiro, formatarCompetencia, formatarReais, hojeIso, mascaraDinheiro } from '../util/dinheiro';

export function NovaNota() {
  const navegar = useNavigate();
  const prestadores = usePrestadores();
  const tomadores = useTomadores();
  const criar = useCriarNota();

  const [prestadorEscolhido, setPrestadorEscolhido] = useState('');
  const [tomadorId, setTomadorId] = useState('');
  const [servicoId, setServicoId] = useState('');
  const [digitos, setDigitos] = useState('');
  const [competencia, setCompetencia] = useState(() => hojeIso());
  const [descricao, setDescricao] = useState<string | null>(null); // null = ainda não editada: segue a do Serviço
  const [revisando, setRevisando] = useState(false);

  // Com um único Prestador na conta, ele é o selecionado.
  const unico = prestadores.data?.length === 1 ? prestadores.data[0]!.id : '';
  const prestadorId = prestadorEscolhido || unico;
  const prestador = prestadores.data?.find((p) => p.id === prestadorId);
  const servicos = useServicos(prestadorId);
  const servico = servicos.data?.find((s) => s.id === servicoId);
  const tomador = tomadores.data?.find((t) => t.id === tomadorId);

  // Prévia de IBS/CBS: só com Serviço confirmado, Tomador, valor e competência preenchidos (e não futura).
  const valorPrevia = decimalDeDigitos(digitos);
  const previaPronta = prestadorId !== '' && tomadorId !== '' && !!servico?.confirmadoEm && valorPrevia !== '' && competencia !== '' && competencia <= hojeIso();
  const previa = usePreviaIbsCbs(previaPronta ? { prestadorId, tomadorId, servicoId, competencia, valorServico: valorPrevia } : null);

  if (prestadores.isPending || tomadores.isPending) return <p>Carregando…</p>;
  if (prestadores.error) return <p role="alert" className="erro">{prestadores.error.message}</p>;
  if (tomadores.error) return <p role="alert" className="erro">{tomadores.error.message}</p>;
  if (prestadores.data.length === 0) {
    return (
      <>
        <h1>Nova nota</h1>
        <p>
          Cadastre um <Link to="/prestadores">Prestador</Link> antes de emitir notas.
        </p>
      </>
    );
  }

  const certificado = prestador ? situacaoCertificado(prestador.certificadoValidoAte) : null;
  const valor = decimalDeDigitos(digitos);
  const textoDescricao = (descricao ?? servico?.descricao ?? '').trim();
  const hoje = hojeIso();
  const competenciaFutura = competencia > hoje;
  const completo =
    prestador && tomador && servico?.confirmadoEm && valor !== '' && competencia !== '' && !competenciaFutura && textoDescricao.length >= 3;

  function revisar(e: FormEvent) {
    e.preventDefault();
    if (completo) setRevisando(true);
  }

  function emitir() {
    if (!completo) return;
    criar.mutate(
      {
        prestadorId,
        tomadorId,
        servicoId,
        competencia,
        valorServico: valor,
        // Só envia descrição se o usuário a alterou; senão a API usa a do Serviço.
        ...(descricao !== null && descricao.trim() !== servico!.descricao ? { descricao: descricao.trim() } : {}),
      },
      { onSuccess: (nota) => navegar(`/notas/${nota.id}`) },
    );
  }

  return (
    <>
      <h1>Nova nota</h1>
      {!revisando ? (
        <form className="cartao" onSubmit={revisar}>
          {prestadores.data.length > 1 ? (
            <label>
              Prestador
              <select
                value={prestadorId}
                onChange={(e) => {
                  setPrestadorEscolhido(e.target.value);
                  setServicoId('');
                  setDescricao(null);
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

          {certificado?.tipo === 'ausente' && (
            <p role="alert" className="alerta perigo">
              Este Prestador não tem certificado A1; a nota não poderá ser emitida. <Link to="/prestadores">Enviar o certificado</Link>.
            </p>
          )}
          {certificado?.tipo === 'vencido' && (
            <p role="alert" className="alerta perigo">
              O certificado A1 deste Prestador está vencido; a nota não poderá ser emitida. <Link to="/prestadores">Enviar um certificado válido</Link>.
            </p>
          )}
          {certificado?.tipo === 'vence-em-breve' && (
            <p className="alerta">
              O certificado A1 vence em {certificado.dias} dia(s). <Link to="/prestadores">Ver Prestador</Link>.
            </p>
          )}

          <label>
            Tomador
            <select value={tomadorId} onChange={(e) => setTomadorId(e.target.value)}>
              <option value="">Selecione…</option>
              {tomadores.data.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          </label>
          {tomadores.data.length === 0 && (
            <p className="detalhe">
              Nenhum Tomador cadastrado. <Link to="/tomadores">Cadastrar Tomador</Link>.
            </p>
          )}

          <label>
            Serviço
            <select
              value={servicoId}
              disabled={prestadorId === ''}
              onChange={(e) => {
                setServicoId(e.target.value);
                setDescricao(null);
              }}
            >
              <option value="">{prestadorId === '' ? 'Selecione o Prestador primeiro' : 'Selecione…'}</option>
              {servicos.data?.map((s) => (
                <option key={s.id} value={s.id} disabled={!s.confirmadoEm}>
                  {s.descricao}
                  {s.confirmadoEm ? '' : ' (não confirmado)'}
                </option>
              ))}
            </select>
          </label>
          {servicos.error && <p role="alert" className="erro">{servicos.error.message}</p>}
          {servicos.data?.some((s) => !s.confirmadoEm) && (
            <ul className="detalhe">
              {servicos.data
                .filter((s) => !s.confirmadoEm)
                .map((s) => (
                  <li key={s.id}>
                    {s.descricao}: <Link to="/servicos">confirmar a classificação</Link>
                  </li>
                ))}
            </ul>
          )}
          {servicos.data?.length === 0 && (
            <p className="detalhe">
              Nenhum serviço cadastrado para este Prestador. <Link to="/servicos">Cadastrar serviço</Link>.
            </p>
          )}

          <label>
            Valor do serviço (R$)
            <input
              inputMode="numeric"
              placeholder="0,00"
              value={mascaraDinheiro(digitos)}
              onChange={(e) => setDigitos(digitosDinheiro(e.target.value))}
            />
          </label>

          <label>
            Competência
            <input type="date" value={competencia} max={hoje} onChange={(e) => setCompetencia(e.target.value)} />
          </label>
          {competenciaFutura && <p role="alert" className="erro">A competência não pode ser uma data futura.</p>}

          <label>
            Descrição (opcional; padrão: a do Serviço)
            <textarea rows={3} maxLength={1000} value={descricao ?? servico?.descricao ?? ''} onChange={(e) => setDescricao(e.target.value)} />
          </label>

          <section className="detalhe" aria-label="Prévia de IBS e CBS" aria-live="polite">
            <strong>Prévia de IBS e CBS</strong>
            <PreviaTexto pronta={previaPronta} calculando={previa.calculando} erro={!!previa.error} dados={previa.data} />
          </section>

          <button type="submit" disabled={!completo}>
            Revisar
          </button>
        </form>
      ) : (
        <section className="cartao" aria-label="Resumo da nota">
          <h2>Confira antes de emitir</h2>
          <dl className="destaque">
            <dt>Prestador</dt>
            <dd>{prestador!.razaoSocial}</dd>
            <dt>Tomador</dt>
            <dd>{tomador!.nome}</dd>
            <dt>Serviço</dt>
            <dd>{servico!.descricao}</dd>
            <dt>Valor</dt>
            <dd>{formatarReais(valor)}</dd>
            <dt>Competência</dt>
            <dd>{formatarCompetencia(competencia)}</dd>
            <dt>Descrição</dt>
            <dd>{textoDescricao}</dd>
            <dt>IBS e CBS (prévia)</dt>
            <dd>
              <PreviaTexto pronta={previaPronta} calculando={previa.calculando} erro={!!previa.error} dados={previa.data} />
            </dd>
          </dl>
          <p className="detalhe">A emissão é feita na produção restrita (ambiente de testes, sem valor fiscal) e leva alguns instantes.</p>
          {criar.error && <p role="alert" className="erro">{criar.error.message}</p>}
          <div className="acoes">
            <button type="button" onClick={emitir} disabled={criar.isPending}>
              {criar.isPending ? 'Enviando…' : 'Emitir nota'}
            </button>
            <button type="button" className="link" onClick={() => { criar.reset(); setRevisando(false); }} disabled={criar.isPending}>
              Voltar e editar
            </button>
          </div>
        </section>
      )}
    </>
  );
}

const pct = (aliquota: string) => `${aliquota.replace('.', ',')}%`;

/** Conteúdo da prévia: valores da calculadora oficial, ou o motivo de não haver. Informativa: nunca bloqueia a emissão. */
function PreviaTexto({ pronta, calculando, erro, dados }: { pronta: boolean; calculando: boolean; erro: boolean; dados?: PreviaIbsCbs }) {
  if (!pronta) return <p className="detalhe">Escolha o Tomador, o Serviço e informe o valor e a competência para ver a prévia.</p>;
  if (calculando) return <p className="detalhe">Calculando…</p>;
  if (erro || !dados) return <p className="detalhe">Não foi possível calcular a prévia agora. Você ainda pode emitir a nota; o valor oficial vem na NFS-e.</p>;
  if (!dados.disponivel || !dados.cbs || !dados.ibs || dados.total === null) {
    return <p className="detalhe">{dados.motivo ?? 'Prévia indisponível.'}</p>;
  }
  return (
    <>
      <ul className="detalhe">
        <li>CBS: {formatarReais(dados.cbs.valor)} ({pct(dados.cbs.aliquota)})</li>
        <li>IBS: {formatarReais(dados.ibs.valor)} ({pct(dados.ibs.aliquota)})</li>
        <li>Total: {formatarReais(dados.total)}</li>
      </ul>
      <p className="detalhe">Valores estimados pela calculadora oficial; o valor oficial vem na NFS-e emitida.</p>
    </>
  );
}
