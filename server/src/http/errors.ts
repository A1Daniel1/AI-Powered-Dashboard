import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';

// Error con estado HTTP y mensaje apto para mostrar al cliente.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, 'not_found', `No existe ${req.method} ${req.path}`));
};

// Express reconoce el manejador de errores por sus cuatro parámetros.
export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  if (err instanceof ZodError) {
    const message = err.issues
      .map((issue) => (issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
      .join('; ');
    res.status(400).json({ error: { code: 'validation', message } });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'invalid_json', message: 'El cuerpo no es un JSON válido' } });
    return;
  }
  // Otros errores 4xx de Express (cuerpo muy grande, URL mal codificada, etc.).
  if (err?.status >= 400 && err?.status < 500) {
    res.status(err.status).json({ error: { code: 'bad_request', message: 'Solicitud inválida' } });
    return;
  }

  console.error(err);
  res.status(500).json({ error: { code: 'internal', message: 'Error interno del servidor' } });
};
