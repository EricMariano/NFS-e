import { Link, Outlet } from 'react-router';
import { useLogout, useSessao } from '../api/sessao';

export function Layout() {
  const { data: sessao } = useSessao();
  const logout = useLogout();

  return (
    <>
      <header className="topo">
        <Link to="/" className="marca">
          NFS-e
        </Link>
        <nav>
          {sessao ? (
            <>
              <span className="conta">{sessao.conta.nome}</span>
              <button type="button" className="link" onClick={() => logout.mutate()} disabled={logout.isPending}>
                Sair
              </button>
            </>
          ) : (
            <>
              <Link to="/entrar">Entrar</Link>
              <Link to="/cadastro">Criar conta</Link>
            </>
          )}
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
