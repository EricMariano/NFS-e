import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useCadastro, useSessao } from '../api/sessao';

export function Cadastro() {
  const [nomeConta, setNomeConta] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const cadastro = useCadastro();
  const { data: sessao } = useSessao();
  const navegar = useNavigate();

  if (sessao) return <Navigate to="/" replace />;

  function enviar(e: FormEvent) {
    e.preventDefault();
    cadastro.mutate({ nomeConta, email, senha }, { onSuccess: () => navegar('/', { replace: true }) });
  }

  return (
    <form className="cartao" onSubmit={enviar}>
      <h1>Criar conta</h1>
      <label>
        Nome da conta
        <input value={nomeConta} onChange={(e) => setNomeConta(e.target.value)} minLength={2} maxLength={120} required />
      </label>
      <label>
        E-mail
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={254} required />
      </label>
      <label>
        Senha (mínimo de 10 caracteres)
        <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" minLength={10} maxLength={128} required />
      </label>
      {cadastro.error && <p role="alert" className="erro">{cadastro.error.message}</p>}
      <button type="submit" disabled={cadastro.isPending}>
        {cadastro.isPending ? 'Criando…' : 'Criar conta'}
      </button>
      <p>
        Já tem conta? <Link to="/entrar">Entrar</Link>
      </p>
    </form>
  );
}
