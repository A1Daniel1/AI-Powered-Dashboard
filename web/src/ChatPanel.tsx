import { useEffect, useRef, useState } from 'react';
import { askChat, type ChatMessage } from './chat';

const MAX_LENGTH = 500; // el mismo límite que valida el servidor
const MAX_HISTORY = 8;
const SUGGESTIONS = ['¿Cuántas caídas hubo y cuál fue la peor?', '¿A qué hora suele haber más tiendas?', '¿Qué día tuvo el mejor promedio?'];
const TOOL_LABELS: Record<string, string> = {
  resumen_datos: 'resumen de los datos',
  resumen_por_dia: 'resumen por día',
  estadistica: 'estadísticas',
  caidas: 'caídas',
  comparar_dias: 'comparación de días',
  patron_horario: 'patrón por hora',
  huecos: 'periodos sin datos',
};
const labelOf = (tool: string) => TOOL_LABELS[tool] ?? tool;

type Item = ChatMessage & { tools?: string[]; failed?: boolean };

export function ChatPanel() {
  const [items, setItems] = useState<Item[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<{ text: string; status: string } | null>(null);
  const request = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [items, pending]);

  async function send(question: string) {
    if (pending || !question.trim()) return;
    // Un intercambio que falló no aporta contexto y confundiría al modelo.
    const history = items.filter((item, i) => !item.failed && !items[i + 1]?.failed).slice(-MAX_HISTORY).map(({ role, text }) => ({ role, text }));
    const controller = new AbortController();
    request.current = controller;
    let text = '';
    setItems((all) => [...all, { role: 'user', text: question.trim() }]);
    setDraft('');
    setPending({ text, status: 'Pensando…' });
    try {
      await askChat(question, history, {
        onTool: (name) => {
          text = '';
          setPending({ text, status: `Consultando ${labelOf(name)}…` });
        },
        onText: (delta) => {
          text += delta;
          setPending({ text, status: '' });
        },
        onDone: (tools) => setItems((all) => [...all, { role: 'model', text: text.trim(), tools }]),
      }, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof TypeError ? 'No hay conexión con el servidor.' : (error as Error).message;
      setItems((all) => [...all, { role: 'model', text: message, failed: true }]);
    }
    setPending(null);
  }

  return (
    <aside className="chat" aria-label="Asistente">
      <h2>Asistente</h2>
      <div className="messages" ref={log} role="log" aria-live="polite">
        {items.length === 0 && !pending && (
          <>
            <p className="muted">Pregúntame por las tiendas visibles entre el 1 y el 11 de febrero de 2026.</p>
            {SUGGESTIONS.map((question) => (
              <button key={question} type="button" className="suggestion" onClick={() => send(question)}>{question}</button>
            ))}
          </>
        )}
        {items.map((item, i) => (
          <div key={i} className={`message ${item.role}${item.failed ? ' failed' : ''}`}>
            {item.text}
            {item.tools && item.tools.length > 0 && <small>Consultó: {item.tools.map(labelOf).join(', ')}</small>}
          </div>
        ))}
        {pending && <div className="message model" aria-busy="true">{pending.text || <span className="muted">{pending.status}</span>}</div>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_LENGTH} placeholder="Escribe tu pregunta" aria-label="Pregunta" />
        <button type="submit" disabled={!!pending || !draft.trim()}>Enviar</button>
      </form>
      {draft.length > MAX_LENGTH - 100 && <p className="muted counter">{draft.length} de {MAX_LENGTH} caracteres</p>}
    </aside>
  );
}
