import { useRef, useState, type FormEvent } from 'react';
import { textoOuNulo } from '../util/texto';
import { useEnviarCertificado, usePrestadores, useRemoverPrestador, useSalvarPrestador, type CriarPrestador, type Prestador } from '../api/prestadores';
import { formatarData, situacaoCertificado } from '../util/certificado';

const ANEXOS = ['I', 'II', 'III', 'IV', 'V'] as const;
const ATIVIDADES = [7, 8, 9, 10, 11, 12, 13, 14, 90] as const;
const REGIMES_ISSQN = [
  { v: 1, texto: '1 - Tributos federais e ISSQN pelo Simples' },
  { v: 2, texto: '2 - ISSQN pela NFS-e (legislação municipal)' },
  { v: 3, texto: '3 - Federais e ISSQN fora do Simples' },
] as const;

const cnpjMascarado = (c: string) => (/^\d{14}$/.test(c) ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c);

export function Prestadores() {
  const lista = usePrestadores();
  const remover = useRemoverPrestador();
  const [editando, setEditando] = useState<Prestador | 'novo' | null>(null);

  return (
    <>
      <h1>Prestadores</h1>
      {lista.isPending && <p>Carregando…</p>}
      {lista.error && <p role="alert" className="erro">{lista.error.message}</p>}
      {lista.data && lista.data.length === 0 && editando === null && <p>Nenhum Prestador cadastrado ainda.</p>}
      <ul className="itens">
        {lista.data?.map((p) => (
          <li key={p.id} className="item">
            <div>
              <strong>{p.razaoSocial}</strong>
              <div className="detalhe">CNPJ {cnpjMascarado(p.cnpj)} · Anexo {p.anexoPadrao}</div>
              <SeloCertificado validoAte={p.certificadoValidoAte} />
            </div>
            <div className="acoes">
              <button type="button" className="link" onClick={() => setEditando(p)}>
                Editar
              </button>
              <button
                type="button"
                className="link"
                disabled={remover.isPending}
                onClick={() => {
                  if (window.confirm(`Remover o Prestador ${p.razaoSocial}?`)) remover.mutate(p.id, { onSuccess: () => setEditando(null) });
                }}
              >
                Remover
              </button>
            </div>
          </li>
        ))}
      </ul>
      {remover.error && <p role="alert" className="erro">{remover.error.message}</p>}
      {editando === null && (
        <button type="button" onClick={() => setEditando('novo')}>
          Novo Prestador
        </button>
      )}
      {editando !== null && (
        <FormularioPrestador
          // A chave reinicia o formulário ao trocar de Prestador.
          key={editando === 'novo' ? 'novo' : editando.id}
          prestador={editando === 'novo' ? null : (lista.data?.find((p) => p.id === editando.id) ?? editando)}
          aoSalvar={(p) => setEditando(p)}
          aoFechar={() => setEditando(null)}
        />
      )}
    </>
  );
}

function SeloCertificado({ validoAte }: { validoAte: string | null }) {
  const s = situacaoCertificado(validoAte);
  if (s.tipo === 'ausente') return <span className="selo aviso">Sem certificado A1</span>;
  if (s.tipo === 'vencido') return <span className="selo erro-selo">Certificado vencido</span>;
  if (s.tipo === 'vence-em-breve') return <span className="selo aviso">Certificado vence em {s.dias} dia(s)</span>;
  return <span className="selo ok">Certificado válido até {formatarData(validoAte!)}</span>;
}

function FormularioPrestador({ prestador, aoSalvar, aoFechar }: { prestador: Prestador | null; aoSalvar: (p: Prestador) => void; aoFechar: () => void }) {
  const salvar = useSalvarPrestador();
  const [v, setV] = useState({
    cnpj: prestador?.cnpj ?? '',
    razaoSocial: prestador?.razaoSocial ?? '',
    nomeFantasia: prestador?.nomeFantasia ?? '',
    codigoMunicipio: prestador?.codigoMunicipio ?? '',
    inscricaoMunicipal: prestador?.inscricaoMunicipal ?? '',
    email: prestador?.email ?? '',
    anexoPadrao: prestador?.anexoPadrao ?? 'III',
    atividadeSnPadrao: prestador?.atividadeSnPadrao?.toString() ?? '',
    regApTribSN: String(prestador?.regApTribSN ?? 1),
    dataInicioAtividade: prestador?.dataInicioAtividade ?? '',
    dataOpcaoSimples: prestador?.dataOpcaoSimples ?? '',
  });
  const campo = (k: keyof typeof v) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });

  function enviar(e: FormEvent) {
    e.preventDefault();
    const comuns = {
      razaoSocial: v.razaoSocial.trim(),
      nomeFantasia: textoOuNulo(v.nomeFantasia),
      codigoMunicipio: v.codigoMunicipio.trim(),
      inscricaoMunicipal: textoOuNulo(v.inscricaoMunicipal),
      email: v.email.trim(),
      anexoPadrao: v.anexoPadrao as CriarPrestador['anexoPadrao'],
      atividadeSnPadrao: v.atividadeSnPadrao === '' ? null : (Number(v.atividadeSnPadrao) as CriarPrestador['atividadeSnPadrao']),
      regApTribSN: Number(v.regApTribSN) as CriarPrestador['regApTribSN'],
      dataInicioAtividade: textoOuNulo(v.dataInicioAtividade),
      dataOpcaoSimples: textoOuNulo(v.dataOpcaoSimples),
    };
    const dados = prestador ? comuns : { ...comuns, cnpj: v.cnpj.trim() };
    salvar.mutate({ id: prestador?.id, dados }, { onSuccess: aoSalvar });
  }

  return (
    <>
      <form className="cartao" onSubmit={enviar}>
        <h2>{prestador ? 'Editar Prestador' : 'Novo Prestador'}</h2>
        <label>
          CNPJ
          <input {...campo('cnpj')} disabled={prestador !== null} required maxLength={18} inputMode="text" />
        </label>
        <label>
          Razão social
          <input {...campo('razaoSocial')} required minLength={2} maxLength={150} />
        </label>
        <label>
          Nome fantasia (opcional)
          <input {...campo('nomeFantasia')} maxLength={150} />
        </label>
        <label>
          Município do cadastro CNPJ (código IBGE, 7 dígitos)
          <input {...campo('codigoMunicipio')} required inputMode="numeric" maxLength={7} />
        </label>
        <label>
          Inscrição municipal (opcional)
          <input {...campo('inscricaoMunicipal')} maxLength={30} />
        </label>
        <label>
          E-mail
          <input type="email" {...campo('email')} required maxLength={254} />
        </label>
        <label>
          Anexo do Simples
          <select {...campo('anexoPadrao')}>
            {ANEXOS.map((a) => (
              <option key={a} value={a}>
                Anexo {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          Atividade do Simples (cAtvSN, opcional)
          <select {...campo('atividadeSnPadrao')}>
            <option value="">Não informada</option>
            {ATIVIDADES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          Apuração dos tributos (regApTribSN)
          <select {...campo('regApTribSN')}>
            {REGIMES_ISSQN.map((r) => (
              <option key={r.v} value={r.v}>
                {r.texto}
              </option>
            ))}
          </select>
        </label>
        <label>
          Data de início de atividade (abertura do CNPJ, opcional)
          <input type="date" {...campo('dataInicioAtividade')} />
        </label>
        <label>
          Data de opção pelo Simples (opcional)
          <input type="date" {...campo('dataOpcaoSimples')} />
        </label>
        <p className="detalhe">A data de início só importa para empresas com até 13 meses de atividade: ela muda o cálculo da alíquota efetiva.</p>
        {salvar.error && <p role="alert" className="erro">{salvar.error.message}</p>}
        <div className="acoes">
          <button type="submit" disabled={salvar.isPending}>
            {salvar.isPending ? 'Salvando…' : 'Salvar'}
          </button>
          <button type="button" className="link" onClick={aoFechar}>
            Fechar
          </button>
        </div>
      </form>
      {prestador && <CertificadoPrestador prestador={prestador} />}
      {!prestador && <p className="detalhe">Depois de salvar, envie o certificado A1 do Prestador.</p>}
    </>
  );
}

function CertificadoPrestador({ prestador }: { prestador: Prestador }) {
  const enviar = useEnviarCertificado();
  const formRef = useRef<HTMLFormElement>(null);
  const situacao = situacaoCertificado(prestador.certificadoValidoAte);
  const [enviado, setEnviado] = useState(false);
  const [semArquivo, setSemArquivo] = useState(false);

  // A senha fica só no campo do formulário (não controlado) e no FormData desta chamada.
  function submeter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const arquivo = form.querySelector<HTMLInputElement>('input[name="arquivo"]')?.files?.[0];
    const senha = form.querySelector<HTMLInputElement>('input[name="senha"]')?.value ?? '';
    setEnviado(false);
    if (!arquivo || arquivo.size === 0) {
      setSemArquivo(true);
      return;
    }
    setSemArquivo(false);
    const dados = new FormData();
    dados.append('arquivo', arquivo);
    dados.append('senha', senha);
    enviar.mutate(
      { id: prestador.id, formulario: dados },
      { onSuccess: () => setEnviado(true) },
    );
    form.reset(); // limpa arquivo e senha logo após o envio, com sucesso ou erro
  }

  return (
    <section className="cartao" aria-labelledby="titulo-certificado">
      <h2 id="titulo-certificado">Certificado A1</h2>
      {prestador.certificadoTitular ? (
        <dl className="destaque">
          <dt>Titular</dt>
          <dd>{prestador.certificadoTitular}</dd>
          <dt>Válido até</dt>
          <dd>{formatarData(prestador.certificadoValidoAte!)}</dd>
        </dl>
      ) : (
        <p>Nenhum certificado enviado. Sem ele não é possível emitir notas.</p>
      )}
      {situacao.tipo === 'vencido' && <p role="alert" className="alerta perigo">O certificado está vencido. Envie um novo para continuar emitindo.</p>}
      {situacao.tipo === 'vence-em-breve' && (
        <p role="alert" className="alerta">
          O certificado vence em {situacao.dias} dia(s). Providencie a renovação.
        </p>
      )}
      <form ref={formRef} onSubmit={submeter}>
        <label>
          Arquivo do certificado (.pfx ou .p12, até 256 KB)
          <input type="file" name="arquivo" accept=".pfx,.p12" />
        </label>
        <label>
          Senha do certificado
          <input type="password" name="senha" autoComplete="off" maxLength={256} required />
        </label>
        {semArquivo && <p role="alert" className="erro">Escolha o arquivo do certificado (.pfx ou .p12).</p>}
        {enviar.error && <p role="alert" className="erro">{enviar.error.message}</p>}
        {enviado && <p role="status" className="sucesso">Certificado enviado com sucesso.</p>}
        <button type="submit" disabled={enviar.isPending}>
          {enviar.isPending ? 'Enviando…' : prestador.certificadoTitular ? 'Substituir certificado' : 'Enviar certificado'}
        </button>
      </form>
    </section>
  );
}
