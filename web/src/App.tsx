import { ChatPanel } from './ChatPanel';
import { Dashboard } from './Dashboard';

export function App() {
  return (
    <>
      <header className="header">
        <h1>Disponibilidad de tiendas</h1>
        <span className="muted">Datos históricos, 1 al 11 de febrero de 2026</span>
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
