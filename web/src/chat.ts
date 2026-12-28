export type ChatMessage = { role: 'user' | 'model'; text: string };
type ChatEvent =
  | { type: 'tool'; name: string }
  | { type: 'text'; delta: string }
  | { type: 'done'; tools: string[] }
  | { type: 'error'; message: string };

type Handlers = { onTool: (name: string) => void; onText: (delta: string) => void; onDone: (tools: string[]) => void };

// Envía la pregunta y lee la respuesta a medida que llega (Server-Sent Events).
export async function askChat(question: string, history: ChatMessage[], handlers: Handlers, signal: AbortSignal) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history }),
    signal,
  });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error?.message ?? 'El asistente no respondió. Inténtalo de nuevo.');
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop()!; // el último puede estar incompleto
    for (const chunk of chunks) {
      const event = JSON.parse(chunk.replace(/^data: /, '')) as ChatEvent;
      if (event.type === 'tool') handlers.onTool(event.name);
      else if (event.type === 'text') handlers.onText(event.delta);
      else if (event.type === 'error') throw new Error(event.message);
      else {
        finished = true;
        handlers.onDone(event.tools);
      }
    }
  }
  if (!finished) throw new Error('La respuesta se cortó. Inténtalo de nuevo.');
}
