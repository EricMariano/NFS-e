import { Route, Routes } from 'react-router';
import { Layout } from './componentes/Layout';
import { RotaProtegida } from './componentes/RotaProtegida';
import { Cadastro } from './paginas/Cadastro';
import { Inicio } from './paginas/Inicio';
import { Login } from './paginas/Login';
import { Prestadores } from './paginas/Prestadores';
import { Servicos } from './paginas/Servicos';
import { Tomadores } from './paginas/Tomadores';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/entrar" element={<Login />} />
        <Route path="/cadastro" element={<Cadastro />} />
        <Route element={<RotaProtegida />}>
          <Route index element={<Inicio />} />
          <Route path="/prestadores" element={<Prestadores />} />
          <Route path="/servicos" element={<Servicos />} />
          <Route path="/tomadores" element={<Tomadores />} />
        </Route>
      </Route>
    </Routes>
  );
}
