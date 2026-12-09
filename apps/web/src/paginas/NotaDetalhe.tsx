import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { baixarArquivo, salvarBlob, useNota } from '../api/notas';
import { SeloStatus } from '../componentes/SeloStatus';
import { formatarData } from '../util/certificado';
import { formatarCompetencia, formatarReais } from '../util/dinheiro';
import { emAndamento } from '../util/statusNota';

export function NotaDetalhe() {
  const { id = '' } = useParams();
  const { data: nota, isPending, error } = useNota(id);
  const [baixando, setBaixando] = useState<'xml' | 'danfse' | null>(null);
  const [erroDownload, setErroDownload] = useState<string | null>(null);

  async function baixar(tipo: 'xml' | 'danfse') {
    setBaixando(tipo);
    setErroDownload(null);
    try {
      const { blob, nome } = await baixarArquivo(id, tipo);
      salvarBlob(blob, nome);
    } catch (e) {
      setErroDownload(e instanceof Error ? e.message : 'Não foi possível baixar o arquivo.');
    } finally {
      setBaixando(null);
    }
  }

  if (isPending) return <p>Carregando…</p>;
  if (error) return <p role="alert" className="erro">{error.message}</p>;

  const { prestador, tomador, servico } = nota.fotografia;
  return (
    <>
      <p className="detalhe">
        <Link to="/notas">← Notas</Link>
      </p>
      <div className="cabecalho">
        <h1>Nota {nota.serie}/{nota.numero}</h1>
        <SeloStatus status={nota.status} />
      </div>
      {emAndamento(nota.status) && <p className="detalhe">Aguardando a emissão; esta tela se atualiza sozinha.</p>}

      {nota.status === 'rejeitada' && (
        <section className="alerta perigo" role="alert">
          <strong>A Sefin rejeitou a DPS.</strong>
          <ul>
            {(nota.errosSefin ?? []).map((e, i) => (
              <li key={`${e.codigo}-${i}`}>
                <strong>{e.codigo}</strong>: {e.descricao}
                {e.complemento ? ` (${e.complemento})` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
      {nota.status === 'erro' && (
        <p role="alert" className="alerta perigo">Não foi possível emitir esta nota por um erro interno. Tente emitir novamente mais tarde.</p>
      )}

      <section className="cartao">
        <h2>Nota</h2>
        <dl className="destaque">
          <dt>Valor</dt>
          <dd>{formatarReais(nota.valorServico)}</dd>
          <dt>Competência</dt>
          <dd>{formatarCompetencia(nota.competencia)}</dd>
          <dt>Descrição</dt>
          <dd>{nota.descricao}</dd>
          {nota.origem === 'recorrencia' && (
            <>
              <dt>Origem</dt>
              <dd>
                Nota mensal gerada por recorrência:{' '}
                <Link to={nota.recorrenciaId ? `/recorrencias#r-${nota.recorrenciaId}` : '/recorrencias'}>ver recorrência</Link>
              </dd>
            </>
          )}
          <dt>Série / número da DPS</dt>
          <dd>{nota.serie} / {nota.numero}</dd>
          <dt>Id da DPS</dt>
          <dd className="quebra">{nota.idDps}</dd>
          {nota.numeroNfse && (
            <>
              <dt>Número da NFS-e</dt>
              <dd>{nota.numeroNfse}</dd>
            </>
          )}
          {nota.chaveAcesso && (
            <>
              <dt>Chave de acesso</dt>
              <dd className="quebra">{nota.chaveAcesso}</dd>
            </>
          )}
          {nota.emitidaEm && (
            <>
              <dt>Emitida em</dt>
              <dd>{formatarData(nota.emitidaEm)}</dd>
            </>
          )}
        </dl>
        {nota.status === 'emitida' && (
          <div className="acoes">
            <button type="button" onClick={() => baixar('xml')} disabled={baixando !== null}>
              {baixando === 'xml' ? 'Baixando…' : 'Baixar XML'}
            </button>
            <button type="button" onClick={() => baixar('danfse')} disabled={baixando !== null}>
              {baixando === 'danfse' ? 'Gerando…' : 'Baixar DANFSe (PDF)'}
            </button>
          </div>
        )}
        {erroDownload && <p role="alert" className="erro">{erroDownload}</p>}
      </section>

      <section className="cartao">
        <h2>Dados usados na emissão</h2>
        <dl className="destaque">
          <dt>Prestador</dt>
          <dd>{prestador.razaoSocial} (CNPJ {prestador.cnpj})</dd>
          <dt>Tomador</dt>
          <dd>{tomador.nome}{documentoTomador(tomador) ? ` (${documentoTomador(tomador)})` : ''}</dd>
          <dt>Serviço</dt>
          <dd>{servico.descricao}</dd>
          <dt>Classificação</dt>
          <dd>NBS {servico.nbs} · cTribNac {servico.cTribNac} · cClassTrib {servico.cClassTrib}</dd>
        </dl>
      </section>
    </>
  );
}

function documentoTomador(t: { cnpj?: string | null; cpf?: string | null; nif?: string | null }) {
  return t.cnpj ?? t.cpf ?? t.nif ?? '';
}
