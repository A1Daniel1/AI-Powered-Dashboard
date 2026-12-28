import { useEffect, useState } from 'react';
import { api } from './api';

type State<T> = { url: string; data?: T; error?: string };

// Pide una URL y vuelve a pedirla si cambia. Mientras carga la nueva, conserva los datos anteriores.
export function useApi<T>(url: string) {
  const [state, setState] = useState<State<T>>({ url });

  useEffect(() => {
    const controller = new AbortController();
    api<T>(url, { signal: controller.signal })
      .then((data) => setState({ url, data }))
      .catch((error: Error) => {
        if (!controller.signal.aborted) setState({ url, error: error.message });
      });
    return () => controller.abort();
  }, [url]);

  return { data: state.data, error: state.url === url ? state.error : undefined, loading: state.url !== url || (!state.data && !state.error) };
}
