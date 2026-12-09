import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useLogin, useSessao } from '../api/sessao';

export function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const login = useLogin();
  const { data: sessao } = useSessao();
  const navegar = useNavigate();
  const destino = (useLocation().state as { de?: string } | null)?.de ?? '/';

  if (sessao) return <Navigate to="/" replace />;

  function enviar(e: FormEvent) {
    e.preventDefault();
    login.mutate({ email, senha }, { onSuccess: () => navegar(destino, { replace: true }) });
  }

  return (
    <form className="cartao" onSubmit={enviar}>
      <h1>Entrar</h1>
      <label>
        E-mail
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      <label>
        Senha
        <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
      </label>
      {login.error && <p role="alert" className="erro">{login.error.message}</p>}
      <button type="submit" disabled={login.isPending}>
        {login.isPending ? 'Entrando…' : 'Entrar'}
      </button>
      <p>
        Ainda não tem conta? <Link to="/cadastro">Criar conta</Link>
      </p>
    </form>
  );
}
