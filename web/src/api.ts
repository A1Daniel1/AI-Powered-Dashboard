// Llama al API y convierte cualquier fallo en un Error con mensaje legible.
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `Error ${res.status} del servidor`);
  if (body === null) throw new Error('El servidor no respondió JSON');
  return body as T;
}
