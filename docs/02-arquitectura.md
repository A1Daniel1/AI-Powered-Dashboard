# Arquitectura

Un solo proyecto con dos partes: una web estática en React y un API en Express. En local, `npm start` sirve ambas desde un proceso; en Vercel, la web va como archivos estáticos y el API como una función.

## Flujo de información
![Flujo de datos](diagramas/02-flujo-datos.png)

![Arquitectura](diagramas/01-arquitectura.png)

1. **Al arrancar**, el servidor lee los CSV, quita duplicados, ordena las lecturas y detecta huecos.
2. **El tablero** pide métricas al API, que las calcula con las reglas de [01-requisitos.md](01-requisitos.md).
3. **El chat** envía la pregunta a Gemini, que elige una herramienta. El servidor valida los parámetros, la ejecuta y le devuelve el resultado para redactar la respuesta.

Las métricas generales se calculan una vez al arrancar y quedan en memoria.

El tablero y el chat usan **las mismas funciones**, así que no pueden dar cifras distintas para la misma consulta.

## Componentes
| Parte | Tecnología | Responsabilidad |
|---|---|---|
| Web | React, Vite y TypeScript | Mostrar gráficos, filtros y chat. No calcula métricas |
| API | Express y TypeScript | Validar entradas con zod, responder y manejar errores |
| Datos | Módulo propio | Leer y limpiar los CSV |
| Métricas | Funciones puras | Única fuente de las cifras y reglas |
| Chat | Gemini detrás de una interfaz | Elegir herramientas y redactar |

## Datos en memoria, sin base de datos
- Son 67.141 lecturas históricas y de solo lectura: caben en memoria y se cargan al arrancar.
- No hay escrituras, usuarios ni historial que guardar.
- Una base agregaría servicio, credenciales y migraciones sin resolver un problema actual.

**Costo:** cada instancia carga su propia copia al iniciar (cerca de 1 segundo en local), y cambiar los datos exige volver a desplegar. Con datos en vivo o meses de historia, pasaríamos a una base de series de tiempo.

## Gemini y las herramientas
Gemini entiende la pregunta y redacta; **las cifras las calcula el código**. El modelo se elige por variable de entorno. En las pruebas se usa uno simulado, sin red.

| Herramienta | Qué devuelve |
|---|---|
| `resumen_datos` | Rango, promedio, máximo, mínimo, última lectura y calidad |
| `resumen_por_dia` | Promedio, máximo y mínimo de cada día |
| `estadistica` | Promedio, máximo y mínimo por rango, días de la semana y horas |
| `caidas` | Caídas, la peor y, aparte, los cierres nocturnos |
| `comparar_dias` | Diferencia entre dos días, en los minutos que ambos tienen |
| `patron_horario` | Promedio por hora del día |
| `huecos` | Periodos sin datos |

**Controles**
- Solo existen estas herramientas y todas son de lectura. El modelo no escribe SQL ni código.
- El servidor valida los argumentos con zod. Si son inválidos, el modelo recibe el error y puede corregirse.
- Límites: 500 caracteres por pregunta, 8 mensajes de historial, 5 pasos y 50 segundos.
- Ante un 429 o una sobrecarga de Gemini reintenta una vez si la espera es corta; si no, muestra un mensaje amable.
- Si los datos no alcanzan, responde "No tengo ese dato"; si la pregunta es de otro tema, no la contesta. Esto depende de las instrucciones al modelo, por eso se mide con la evaluación.
- A Gemini solo llegan la pregunta, las instrucciones y resultados resumidos; nunca los CSV completos.
- `GEMINI_API_KEY` vive en el servidor. Si Gemini falla, el chat lo avisa y el tablero sigue funcionando.

**Por qué no SQL generado por el modelo:** es más flexible, pero una consulta mal escrita puede dar una cifra equivocada que parece correcta. A cambio, algunas preguntas muy abiertas quedarán sin respuesta.

## API
| Ruta | Uso |
|---|---|
| `GET /health` | Chequeo de salud (ya existe) |
| `GET /api/metrics` | Indicadores, promedio por hora y calidad. Acepta `from` y `to` |
| `GET /api/outages` | Caídas y, aparte, cierres nocturnos. Acepta `from`, `to` y `minDrop` (5 a 90) |
| `GET /api/days` | Resumen por día. Con `compare=fecha,fecha` compara dos días |
| `GET /api/series` | Serie de tiempo para el gráfico. Acepta `from` y `to`; un punto por minuto hasta 2 días y cada 10 minutos en rangos mayores |
| `POST /api/chat` | Pregunta al chatbot; responde en streaming (Server-Sent Events) |

Las fechas van como `AAAA-MM-DD`, en hora de Colombia. Un parámetro inválido o desconocido responde 400 y un rango sin datos, 404.

## Evaluación
`npm run eval` hace 12 preguntas al Gemini real y reporta exactitud y latencia: cifras, comparaciones, franjas y rangos, datos que no existen, temas ajenos y un intento de cambiar las reglas. También falla si la respuesta trae una cifra de miles que ninguna herramienta devolvió o un día de la semana errado. Las respuestas esperadas se calculan de los datos.

## Despliegue en Vercel
- `vercel.json` compila la web y publica `web/dist`. `/health` y `/api/*` van a la función `api/index.js`, que usa la misma app de Express y lleva los CSV incluidos.
- Los datos se cargan una vez por instancia y se reutilizan entre solicitudes. La primera solicitud después de un rato sin uso tarda más.
- La función no guarda estado: el historial del chat vivirá en el navegador.
- `GEMINI_API_KEY` se configura como variable del proyecto.
