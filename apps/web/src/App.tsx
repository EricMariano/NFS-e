import { useEffect, useState } from 'react';

type Saude = {
  api: 'ok';
  dependencias: Record<string, { ok: boolean; detalhe?: string }>;
};

export function App() {
  const [saude, setSaude] = useState<Saude | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/saude')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setSaude)
      .catch((e: Error) => setErro(e.message));
  }, []);

  return (
    <main style={{ fontFamily: 'system-ui', maxWidth: 640, margin: '3rem auto', padding: '0 1rem' }}>
      <h1>NFS-e</h1>
      <h2>Saúde dos serviços</h2>
      {erro && <p>API indisponível: {erro}</p>}
      {!saude && !erro && <p>Consultando…</p>}
      {saude && (
        <ul>
          <li>API: ok</li>
          {Object.entries(saude.dependencias).map(([nome, s]) => (
            <li key={nome}>
              {nome}: {s.ok ? 'ok' : `indisponível${s.detalhe ? ` (${s.detalhe})` : ''}`}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
