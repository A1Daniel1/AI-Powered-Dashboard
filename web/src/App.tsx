import { ChatPanel } from './ChatPanel';
import { Dashboard } from './Dashboard';

export function App() {
  return (
    <>
      <header className="header">
        <img src="/rappi.svg" alt="Rappi" width="71" height="30" />
        <h1>Disponibilidad de tiendas</h1>
        <span className="prototype">Prototipo</span>
        <span className="muted">Prueba técnica, no es un sitio oficial. Datos del 1 al 11 de febrero de 2026</span>
      </header>
      <div className="layout">
        <main>
          <Dashboard />
        </main>
        <ChatPanel />
      </div>
    </>
  );
}
