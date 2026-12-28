# AI-Powered-Dashboard
Construye, visualiza y conversa con datos usando agentes de AI


Dashboard de disponibilidad de tiendas con un chatbot que responde preguntas sobre los datos. Por ahora contiene la base del proyecto: el tablero y el chat se agregan en los siguientes pasos.

## Requisitos
Node 22.12 o superior.

## Instalar y correr
```bash
npm install
cp .env.example .env
npm run dev
```
La web queda en http://localhost:5173 y el API en http://localhost:3000.

## Scripts
| Script | Qué hace |
|---|---|
| `npm run dev` | API y web en modo desarrollo |
| `npm run build` | Revisa tipos y compila web y server |
| `npm run typecheck` | Revisa tipos sin compilar |
| `npm test` | Pruebas del server |
| `npm start` | Sirve el API y la web compilada en un solo puerto (requiere `npm run build`) |

## Despliegue en Vercel
`vercel.json` define todo: Vercel publica la web compilada y ejecuta el API como una función (`api/index.ts`), con los CSV incluidos.

```bash
vercel          # versión de prueba
vercel --prod   # producción
```
La variable `GEMINI_API_KEY` se agrega en el proyecto de Vercel (por ahora es opcional).

## Estructura
- `server/`: API con Express y TypeScript. `GET /health` indica si está arriba; las demás rutas están en [docs/02-arquitectura.md](docs/02-arquitectura.md). Los errores responden `{ "error": { "code", "message" } }`.
- `api/`: entrada del API en Vercel; reutiliza `server/`.
- `server/data/caso/`: los 201 CSV del caso, sin modificar.
- `web/`: interfaz con React y Vite.
