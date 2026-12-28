# Requisitos

## Problema de negocio
Un monitor sintético registra cada 10 segundos cuántas tiendas están visibles en la app. Cuando ese número cae de golpe, los usuarios ven menos tiendas y se pueden perder pedidos. Hoy la historia está en 201 CSV sueltos: nadie ve a simple vista cuándo hubo caídas ni las distingue del cierre de cada noche.

## Quién lo usa
El equipo de **operaciones de Rappi**, que necesita saber qué pasó, cuándo y qué tan grave fue, sin abrir archivos ni escribir consultas.

## Datos disponibles
- Una sola serie: `synthetic_monitoring_visible_stores`, del 1 de febrero de 2026 a las 6:11 a. m. al 11 de febrero a las 3:00 p. m., hora de Colombia.
- 201 archivos, 4 duplicados exactos y 67.141 lecturas únicas.
- Cobertura del 74,96 %, con 17 huecos. En 10 de ellos el monitor no reporta desde cerca de la medianoche hasta las 6:11 a. m.
- **No hay** tienda, ciudad, categoría, causa ni pedidos.
- **Por confirmar con Rappi:** qué cuenta exactamente el valor, que llega a 6.198.472. Mostramos la métrica tal como viene, sin interpretarla como un porcentaje de disponibilidad.

## Casos de uso
| Id | Operaciones quiere… | Resultado |
|---|---|---|
| CU-1 | Ver el comportamiento general | Promedio, máximo, mínimo y serie de tiempo, con filtro por fechas |
| CU-2 | Encontrar las caídas | Lista con inicio, duración, porcentaje y severidad, marcadas en el gráfico |
| CU-3 | Comparar días y horas | Resumen por día y promedio por hora |
| CU-4 | Saber si puede confiar en los datos | Cobertura, huecos y duplicados |
| CU-5 | Preguntar en español | Respuesta con cifras exactas y la consulta que las produjo |

## Reglas de negocio
1. **Caída.** Se evalúa el promedio de cada minuto. Una posible caída empieza cuando se cumplen las dos condiciones:
   - está más de **15 %** por debajo de la mediana de los 30 minutos previos;
   - está más de 9 % (60 % del umbral) por debajo de la mediana de los 3 minutos previos. Así se descarta la bajada gradual de la noche.
2. **Fin de la caída.** Termina cuando el valor vuelve cerca del nivel previo o sube de golpe y recupera al menos la mitad de lo perdido. Dos caídas separadas por 3 minutos o menos son la misma.
3. **Porcentaje y severidad.** El porcentaje compara el punto más bajo con el nivel de los 3 minutos previos. Es crítica desde 40 %, alta desde 25 % y media desde 15 %. Cada caída pertenece al día en que empieza.
4. **Mínimo para contar.** Una caída cuenta solo si su **porcentaje reportado también llega al 15 %**. Hace falta esta regla porque la caída se detecta contra los 30 minutos previos, pero se reporta contra los últimos 3.
   - **Ejemplo que queda fuera:** lunes 9 de febrero, 8:40 p. m., 1 minuto. El promedio estuvo 15,04 % por debajo de la mediana de 30 minutos, pero el valor ya venía bajando: contra los 3 minutos previos la caída fue de **13,8 %**. No cuenta.
   - Al pedir un mínimo mayor (por ejemplo, 50 %) la detección sigue en 15 % y solo se filtra el porcentaje reportado. Al pedir uno menor, bajan los dos.
5. **Cierre nocturno.** Cerca de las **11 p. m.** el valor cae de golpe todas las noches. Es el patrón diario, **no una falla**: se muestra aparte y no suma en el total de caídas. Regla: empieza a la misma hora (±60 min) en al menos 3 días y en el 40 % de los días con datos.
6. **Hueco.** Más de 60 segundos sin lecturas es falta de datos, no una caída. No se rellena, y después de un hueco mayor a 5 minutos la referencia empieza de cero.
7. **Duplicados.** Los archivos idénticos y las lecturas repetidas cuentan una sola vez.
8. **Disponibilidad.** Es la cantidad de tiendas visibles, no un porcentaje. Al comparar dos días se usan solo los minutos que ambos tienen.
9. **Hora.** Todo se calcula y se muestra en hora de Colombia (UTC-5).

## Criterios de éxito
- Con el umbral de 15 %, los datos entregados dan **3 caídas y 10 cierres nocturnos**:

| Caída | Duración | Porcentaje | Severidad |
|---|---|---|---|
| Mar 10 feb, 3:25 p. m. | 75 min | 70,3 % | Crítica |
| Dom 8 feb, 6:32 p. m. | 8 min | 41,1 % | Crítica |
| Jue 5 feb, 9:08 p. m. | 7 min | 32,9 % | Alta |

- El tablero y el chatbot dan la misma cifra para la misma pregunta.
- El chatbot acierta al menos 9 de 10 preguntas de prueba con respuesta conocida, y rechaza todas las que los datos no permiten responder.
- La aplicación está disponible en una URL pública.

## Alcance del chatbot
| Puede | No puede |
|---|---|
| Responder sobre los datos cargados: valores, fechas, caídas, patrones, comparaciones y calidad | Responder temas ajenos |
| Decir qué consultó para llegar a la cifra | Inventar, estimar o pronosticar cifras |
| Decir "los datos no lo permiten" y sugerir otra pregunta | Hablar de tiendas, ciudades o causas |
| Explicar las reglas de este documento | Ejecutar acciones: modificar datos, enviar alertas o abrir casos |

## Fuera de alcance
Datos en vivo, alertas, usuarios y permisos, y carga de archivos desde la web.
