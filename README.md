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
| `npm test` | Pruebas del server |
| `npm start` | Sirve el API y la web compilada en un solo puerto (requiere `npm run build`) |

## Estructura
- `server/`: API con Express y TypeScript. `GET /health` indica si está arriba. Los errores responden `{ "error": { "code", "message" } }`.
- `web/`: interfaz con React y Vite.
