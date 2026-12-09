import { Route, Routes } from 'react-router';
import { Layout } from './componentes/Layout';
import { RotaProtegida } from './componentes/RotaProtegida';
import { AliquotaEfetivaPagina } from './paginas/AliquotaEfetiva';
import { Cadastro } from './paginas/Cadastro';
import { Inicio } from './paginas/Inicio';
import { NotaDetalhe } from './paginas/NotaDetalhe';
import { Notas } from './paginas/Notas';
import { NovaNota } from './paginas/NovaNota';
import { Recorrencias } from './paginas/Recorrencias';
import { Login } from './paginas/Login';
import { Prestadores } from './paginas/Prestadores';
import { Simulador } from './paginas/Simulador';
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
          <Route path="/notas" element={<Notas />} />
          <Route path="/notas/nova" element={<NovaNota />} />
          <Route path="/notas/:id" element={<NotaDetalhe />} />
          <Route path="/recorrencias" element={<Recorrencias />} />
          <Route path="/prestadores" element={<Prestadores />} />
          <Route path="/aliquota-efetiva" element={<AliquotaEfetivaPagina />} />
          <Route path="/simulador" element={<Simulador />} />
          <Route path="/servicos" element={<Servicos />} />
          <Route path="/tomadores" element={<Tomadores />} />
        </Route>
      </Route>
    </Routes>
  );
}
