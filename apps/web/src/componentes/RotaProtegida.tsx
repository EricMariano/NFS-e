import { Navigate, Outlet, useLocation } from 'react-router';
import { useSessao } from '../api/sessao';

/** Só deixa passar quem tem sessão; senão manda para o login. */
export function RotaProtegida() {
  const { data: sessao, isPending, error } = useSessao();
  const local = useLocation();

  if (isPending) return <p>Carregando…</p>;
  if (error) return <p role="alert">{error.message}</p>;
  if (!sessao) return <Navigate to="/entrar" replace state={{ de: local.pathname }} />;
  return <Outlet />;
}
