import { useEffect, useState } from 'react';
import { api } from './api';

type ApiStatus = 'loading' | 'ok' | 'error';

const statusLabel: Record<ApiStatus, string> = {
  loading: 'Conectando con el API…',
  ok: 'API conectada',
  error: 'API sin conexión',
};

export function App() {
  const [status, setStatus] = useState<ApiStatus>('loading');

  useEffect(() => {
    api<{ status: string }>('/health')
      .then(() => setStatus('ok'))
      .catch(() => setStatus('error'));
  }, []);

  return (
    <>
      <header className="header">
        <h1>Disponibilidad de tiendas</h1>
        <span className={`status status-${status}`} role="status">
          {statusLabel[status]}
        </span>
      </header>
      <main className="layout">
        <section className="panel">
          <h2>Tablero</h2>
          <p>Aquí irán los gráficos de disponibilidad.</p>
        </section>
        <section className="panel">
          <h2>Chat</h2>
          <p>Aquí podrás hacer preguntas sobre los datos.</p>
        </section>
      </main>
    </>
  );
}
