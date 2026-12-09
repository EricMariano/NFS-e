import { useState, type FormEvent } from 'react';
import { textoOuNulo } from '../api/prestadores';
import { useRemoverTomador, useSalvarTomador, useTomadores, type CriarTomador, type EnderecoTomador, type TipoTomador, type Tomador } from '../api/tomadores';

const TIPOS: { v: TipoTomador; texto: string }[] = [
  { v: 'pj', texto: 'Pessoa jurídica (CNPJ)' },
  { v: 'pf', texto: 'Pessoa física (CPF)' },
  { v: 'exterior', texto: 'Exterior' },
];

const ROTULO_TIPO: Record<TipoTomador, string> = { pj: 'PJ', pf: 'PF', exterior: 'Exterior' };

const VAZIO = {
  nome: '', email: '', telefone: '',
  cnpj: '', cpf: '', nif: '', semNif: '',
  logradouro: '', numero: '', complemento: '', bairro: '',
  municipio: '', cep: '',
  pais: '', codigoPostal: '', cidade: '', estadoProvinciaRegiao: '',
};
type Valores = typeof VAZIO;

const txt = (v: unknown) => (typeof v === 'string' ? v : '');
const documento = (t: Tomador) => t.cnpj ?? t.cpf ?? t.nif ?? (t.motivoSemNif ? 'sem NIF' : '');

function valoresDe(t: Tomador | null): Valores {
  if (!t) return VAZIO;
  const e = t.endereco;
  return {
    nome: t.nome, email: t.email ?? '', telefone: t.telefone ?? '',
    cnpj: t.cnpj ?? '', cpf: t.cpf ?? '', nif: t.nif ?? '', semNif: t.motivoSemNif ? String(t.motivoSemNif) : '',
    logradouro: e?.logradouro ?? '', numero: e?.numero ?? '', complemento: txt(e?.complemento), bairro: e?.bairro ?? '',
    municipio: e?.nacional?.municipio ?? '', cep: e?.nacional?.cep ?? '',
    pais: e?.exterior?.pais ?? '', codigoPostal: e?.exterior?.codigoPostal ?? '', cidade: e?.exterior?.cidade ?? '',
    estadoProvinciaRegiao: e?.exterior?.estadoProvinciaRegiao ?? '',
  };
}

/** Monta o corpo da API só com os campos do tipo escolhido. */
function corpo(tipo: TipoTomador, v: Valores): Omit<CriarTomador, 'tipo'> {
  const base = { nome: v.nome.trim(), email: textoOuNulo(v.email), telefone: textoOuNulo(v.telefone) };
  const comum = { logradouro: v.logradouro.trim(), numero: v.numero.trim(), complemento: textoOuNulo(v.complemento), bairro: v.bairro.trim() };
  const nacional = (): EnderecoTomador => ({ ...comum, nacional: { municipio: v.municipio.trim(), cep: v.cep.trim() } });
  if (tipo === 'pj') return { ...base, cnpj: textoOuNulo(v.cnpj), endereco: nacional() };
  if (tipo === 'pf') {
    // Endereço é opcional no PF: só envia se algum campo foi preenchido.
    const preenchido = [v.logradouro, v.numero, v.bairro, v.municipio, v.cep].some((x) => x.trim() !== '');
    return { ...base, cpf: textoOuNulo(v.cpf), endereco: preenchido ? nacional() : null };
  }
  return {
    ...base,
    nif: v.semNif === '' ? textoOuNulo(v.nif) : null,
    motivoSemNif: v.semNif === '' ? null : (Number(v.semNif) as 1 | 2),
    endereco: {
      ...comum,
      exterior: { pais: v.pais.trim().toUpperCase(), codigoPostal: v.codigoPostal.trim(), cidade: v.cidade.trim(), estadoProvinciaRegiao: v.estadoProvinciaRegiao.trim() },
    },
  };
}

export function Tomadores() {
  const lista = useTomadores();
  const remover = useRemoverTomador();
  const [editando, setEditando] = useState<Tomador | 'novo' | null>(null);

  return (
    <>
      <h1>Tomadores</h1>
      {lista.isPending && <p>Carregando…</p>}
      {lista.error && <p role="alert" className="erro">{lista.error.message}</p>}
      {lista.data?.length === 0 && <p>Nenhum Tomador cadastrado ainda.</p>}
      <ul className="itens">
        {lista.data?.map((t) => (
          <li key={t.id} className="item">
            <div>
              <strong>{t.nome}</strong>
              <div className="detalhe">
                {ROTULO_TIPO[t.tipo]} · {documento(t)}
              </div>
            </div>
            <div className="acoes">
              <button type="button" className="link" onClick={() => setEditando(t)}>
                Editar
              </button>
              <button
                type="button"
                className="link"
                disabled={remover.isPending}
                onClick={() => {
                  if (window.confirm(`Remover o Tomador ${t.nome}?`)) remover.mutate(t.id, { onSuccess: () => setEditando(null) });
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
          Novo Tomador
        </button>
      )}
      {editando !== null && (
        <FormularioTomador key={editando === 'novo' ? 'novo' : editando.id} tomador={editando === 'novo' ? null : editando} aoFechar={() => setEditando(null)} />
      )}
    </>
  );
}

function FormularioTomador({ tomador, aoFechar }: { tomador: Tomador | null; aoFechar: () => void }) {
  const salvar = useSalvarTomador();
  const [tipo, setTipo] = useState<TipoTomador>(tomador?.tipo ?? 'pj');
  const [v, setV] = useState<Valores>(valoresDe(tomador));
  const campo = (k: keyof Valores) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });

  // Ao trocar o tipo, mantém nome, e-mail e telefone e zera identificação e endereço (não valem de um tipo para o outro).
  function trocarTipo(novo: TipoTomador) {
    setTipo(novo);
    setV({ ...VAZIO, nome: v.nome, email: v.email, telefone: v.telefone });
    salvar.reset();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    const dados = corpo(tipo, v);
    salvar.mutate({ id: tomador?.id, dados: tomador ? dados : { ...dados, tipo } }, { onSuccess: aoFechar });
  }

  const enderecoPf = tipo === 'pf';

  return (
    <form className="cartao" onSubmit={enviar}>
      <h2>{tomador ? 'Editar Tomador' : 'Novo Tomador'}</h2>
      <label>
        Tipo
        <select value={tipo} onChange={(e) => trocarTipo(e.target.value as TipoTomador)} disabled={tomador !== null}>
          {TIPOS.map((t) => (
            <option key={t.v} value={t.v}>
              {t.texto}
            </option>
          ))}
        </select>
      </label>
      <label>
        {tipo === 'pj' ? 'Razão social' : 'Nome'}
        <input {...campo('nome')} required minLength={2} maxLength={300} />
      </label>

      {tipo === 'pj' && (
        <label>
          CNPJ
          <input {...campo('cnpj')} required maxLength={18} />
        </label>
      )}
      {tipo === 'pf' && (
        <label>
          CPF
          <input {...campo('cpf')} required maxLength={14} inputMode="numeric" />
        </label>
      )}
      {tipo === 'exterior' && (
        <>
          <label>
            Situação do NIF
            <select value={v.semNif} onChange={(e) => setV({ ...v, semNif: e.target.value, nif: '' })}>
              <option value="">Possui NIF</option>
              <option value="1">Dispensado do NIF</option>
              <option value="2">Não exigência do NIF</option>
            </select>
          </label>
          {v.semNif === '' && (
            <label>
              NIF (número de identificação fiscal)
              <input {...campo('nif')} required maxLength={40} />
            </label>
          )}
        </>
      )}

      <label>
        E-mail (opcional)
        <input type="email" {...campo('email')} maxLength={80} />
      </label>
      <label>
        Telefone (opcional)
        <input {...campo('telefone')} maxLength={20} />
      </label>

      <fieldset className="busca">
        <legend>{tipo === 'exterior' ? 'Endereço no exterior' : enderecoPf ? 'Endereço (opcional)' : 'Endereço'}</legend>
        {(() => {
          const obrigatorio = !enderecoPf;
          return (
            <>
              <label>
                Logradouro
                <input {...campo('logradouro')} required={obrigatorio} maxLength={255} />
              </label>
              <label>
                Número
                <input {...campo('numero')} required={obrigatorio} maxLength={60} />
              </label>
              <label>
                Complemento (opcional)
                <input {...campo('complemento')} maxLength={156} />
              </label>
              <label>
                Bairro
                <input {...campo('bairro')} required={obrigatorio} maxLength={60} />
              </label>
              {tipo !== 'exterior' ? (
                <>
                  <label>
                    Município (código IBGE, 7 dígitos)
                    <input {...campo('municipio')} required={obrigatorio} inputMode="numeric" maxLength={7} />
                  </label>
                  <label>
                    CEP
                    <input {...campo('cep')} required={obrigatorio} inputMode="numeric" maxLength={9} />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    País (código ISO de 2 letras, exceto BR)
                    <input {...campo('pais')} required maxLength={2} />
                  </label>
                  <label>
                    Código postal
                    <input {...campo('codigoPostal')} required maxLength={11} />
                  </label>
                  <label>
                    Cidade
                    <input {...campo('cidade')} required maxLength={60} />
                  </label>
                  <label>
                    Estado, província ou região
                    <input {...campo('estadoProvinciaRegiao')} required maxLength={60} />
                  </label>
                </>
              )}
            </>
          );
        })()}
      </fieldset>

      {salvar.error && <p role="alert" className="erro">{salvar.error.message}</p>}
      <div className="acoes">
        <button type="submit" disabled={salvar.isPending}>
          {salvar.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        <button type="button" className="link" onClick={aoFechar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
