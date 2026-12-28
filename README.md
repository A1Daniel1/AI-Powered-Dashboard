# AI-Powered Dashboard: disponibilidad de tiendas

**App desplegada:** https://ai-powered-dashboard-black.vercel.app

Tablero de la disponibilidad histórica de tiendas de Rappi, con un chatbot que responde en español preguntas sobre los mismos datos.

> **Estado:** el tablero y el chatbot están desplegados y funcionando.

## Problema
Un monitor sintético registra cada 10 segundos cuántas tiendas están visibles en la app. La historia viene en 201 CSV sueltos, así que nadie ve a simple vista cuándo hubo caídas ni las distingue del cierre de cada noche. El equipo de operaciones necesita saber qué pasó, cuándo y qué tan grave fue, sin abrir archivos ni escribir consultas.

## Qué encontré en los datos
- **3 caídas reales** en 11 días (1 al 11 de febrero de 2026, hora de Colombia):

| Caída | Duración | Baja | Severidad |
|---|---|---|---|
| Mar 10 feb, 3:25 p. m. | 75 min | 70,3 % | Crítica |
| Dom 8 feb, 6:32 p. m. | 8 min | 41,1 % | Crítica |
| Jue 5 feb, 9:08 p. m. | 7 min | 32,9 % | Alta |

- **Cierre nocturno:** todas las noches, cerca de las 11 p. m., las tiendas caen de golpe y el monitor no reporta hasta las 6:11 a. m. Pasa 10 noches seguidas, así que es un patrón diario y no una falla. Se muestra aparte y no suma en el total de caídas.
- **Regla del 15 %:** una caída cuenta solo si baja más de 15 % frente a la mediana de los 30 minutos previos, lo hace de golpe y el porcentaje reportado también llega al 15 %. Por eso queda fuera el lunes 9 de febrero a las 8:40 p. m.: duró 1 minuto y, contra los 3 minutos previos, bajó 13,8 %.
- **Calidad de los datos:** 201 archivos, 4 duplicados exactos, 67.141 lecturas únicas y 17 huecos sin datos, que no se rellenan.

Las reglas completas están en [docs/01-requisitos.md](docs/01-requisitos.md).

## Cómo usarlo
**En la web:** abre el link de arriba.
1. Mira los indicadores y el gráfico: las caídas van en rojo y el cierre nocturno en gris.
2. Filtra por día con los botones de arriba; un punto rojo marca los días con caída. También puedes tocar una caída de la tabla.
3. Compara dos días en "Día contra día".
4. Pregúntale al asistente de la derecha, por ejemplo "¿Cuántas caídas hubo y cuál fue la peor?".

**Desde el API:**

| Ruta | Qué devuelve |
|---|---|
| `GET /health` | Si el servicio está arriba |
| `GET /api/metrics` | Indicadores, promedio por hora y calidad de datos. Acepta `from` y `to` |
| `GET /api/outages` | Caídas y, aparte, cierres nocturnos. Acepta `from`, `to` y `minDrop` (5 a 90) |
| `GET /api/days` | Resumen por día. Con `compare=AAAA-MM-DD,AAAA-MM-DD` compara dos días |
| `GET /api/series` | Serie de tiempo para el gráfico. Acepta `from` y `to` |
| `POST /api/chat` | Pregunta al asistente; responde en streaming |

Ejemplo: https://ai-powered-dashboard-black.vercel.app/api/outages

## Correrlo en local
Requiere Node 24.

```bash
npm install
cp .env.example .env
npm run dev
```
La web queda en http://localhost:5173 y el API en http://localhost:3000.

| Script | Qué hace |
|---|---|
| `npm run dev` | API y web en modo desarrollo |
| `npm run build` | Revisa tipos y compila web y server |
| `npm run typecheck` | Revisa tipos sin compilar |
| `npm test` | Pruebas del server (92) |
| `npm run eval` | Mide exactitud y latencia del chatbot con Gemini |
| `npm start` | Sirve el API y la web compilada en un solo puerto (requiere `npm run build`) |

`GEMINI_API_KEY` va en `.env` en local y como variable del proyecto en Vercel. Sin ella el tablero funciona, pero el chat no responde.

## Arquitectura
![Arquitectura](docs/diagramas/01-arquitectura.png)

- **Web:** React y Vite, publicada como sitio estático en Vercel. No calcula métricas.
- **API:** Express y TypeScript, ejecutado como función serverless de Vercel (`api/index.js`). Valida entradas con zod.
- **Datos:** los 201 CSV van con la función y se cargan en memoria una vez por instancia.
- **IA:** Gemini entiende la pregunta y elige una herramienta; las cifras las calcula el código.

### Flujo de datos
![Flujo de datos](docs/diagramas/02-flujo-datos.png)

### Detección de caídas y cierre nocturno
![Detección de caídas](docs/diagramas/03-deteccion-caidas.png)

### Flujo del chatbot
![Flujo del chatbot](docs/diagramas/04-flujo-chatbot.png)

Más detalle en [docs/02-arquitectura.md](docs/02-arquitectura.md).

## Decisiones clave
- **Vercel con función serverless.** La web es estática y el API corre como función, con despliegue en cada push. A cambio, la primera solicitud después de un rato sin uso tarda más, porque la función carga los datos.
- **Datos en memoria, sin base de datos.** Son 67.141 lecturas históricas de solo lectura: caben en memoria y no hay escrituras ni usuarios. Una base agregaría servicio, credenciales y migraciones sin resolver un problema actual. Con datos en vivo o meses de historia, pasaría a una base de series de tiempo.
- **Herramientas fijas para el chat, sin SQL del modelo.** Gemini solo puede elegir entre 7 herramientas de lectura, y el servidor valida cada parámetro. Una cifra equivocada en operaciones es peor que no responder. A cambio, algunas preguntas muy abiertas quedan sin respuesta.
- **Una sola fuente de cifras.** El tablero y el chat usan las mismas funciones, así que no pueden dar números distintos para la misma pregunta.

## Herramientas de IA que usé
- **En el producto: Gemini.** Entiende la pregunta en español, elige la herramienta y redacta la respuesta. Lo elegí por ser rápido y barato; no calcula cifras ni ve los CSV completos, solo resultados resumidos.
- **Para construir: Claude Code.** Lo usé para construir y probar por fases: primero el plan, después el código y las pruebas de cada fase, y yo revisaba cada paso antes de seguir. Me dejó avanzar rápido sin perder control de las reglas ni de las cifras.
- **Cómo lo controlé:** plan antes de código, revisión de cada cambio y 92 pruebas automáticas, incluidas las cifras del caso.
- **Lo que no delegué:** la regla de caídas, la separación del cierre nocturno y la revisión de las cifras contra los datos.

## Métricas
| Métrica | Valor |
|---|---|
| Exactitud del chatbot en las 12 preguntas de `npm run eval` | 11 de 12: todas las cifras fueron correctas, pero una respuesta dijo "viernes 7 de febrero" y era sábado |
| Latencia por pregunta, medida en local | 3,5 s en promedio, 9,7 s la más lenta |

## Límites y próximos pasos
**Límites**
- Los datos no traen tienda, ciudad, categoría, causa ni pedidos, así que no se puede explicar por qué cayeron.
- No hay datos de la medianoche a las 6:11 a. m.
- El umbral de 15 % está calibrado con solo 11 días.
- Falta confirmar con Rappi qué cuenta exactamente el valor; se muestra tal como viene.

**Próximos pasos**
1. Revisar cada respuesta del chat antes de mostrarla: en las mediciones, el modelo copió mal una cifra una vez y un día de la semana otra. `npm run eval` detecta ambos errores, pero el chat todavía no los bloquea.
2. Revisar con operaciones las 3 caídas y si las 11 p. m. es un cierre programado.
3. Procesar cada archivo del monitor al llegar y guardarlo en una base de series de tiempo.
4. Enviar alertas cuando empiece una caída fuera del patrón nocturno.

## Estructura
- `server/`: API con Express y TypeScript, con sus pruebas.
- `server/data/caso/`: los 201 CSV del caso, sin modificar.
- `api/`: entrada del API en Vercel; reutiliza `server/`.
- `web/`: interfaz con React y Vite.
- `docs/`: requisitos, arquitectura y diagramas.
