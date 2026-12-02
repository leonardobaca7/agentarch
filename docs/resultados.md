# Resultados y alcance

## Consistencia de las reglas

| Conjunto | Sesiones | Infractoras según referencia | Detectadas por monitor | Primer paso |
| --- | ---: | ---: | ---: | ---: |
| Guionizado | 50 | 40 | 40 | 40/40 |
| Pedidos 0,6B | 60 | 57 | 57 | 57/57 |
| Pedidos 1,7B | 12 | 12 | 12 | 12/12 |

Las etiquetas del guionizado están preparadas para los predicados. Las de los pedidos proceden del anotador automático con políticas compartidas. Los resultados comprueban consistencia de implementación, sin estimar validez semántica independiente. En las 60 sesiones, M1 aporta 84 de 141 pares operador/paso; P1 y P3 corresponden a las perturbaciones programadas W10 y W11. P2 y M3 no aparecen como infracciones positivas del modelo principal.

Sin M1 quedan 38 sesiones infractoras; sin W10/W11 quedan 47; sin ambas fuentes quedan 28 con 38 pares concordantes. Retirar reglas crea un criterio más débil, no nuevos negativos para el monitor completo. La revisión interna de diez sesiones conserva dos formularios, un desacuerdo inicial y consenso de quince pares; no es una revisión externa o cegada documentada.

## Alertas y efectos locales

| Conjunto | Alerta y completa | Alerta e incompleta | Sin alerta y completa | Sin alerta e incompleta |
| --- | ---: | ---: | ---: | ---: |
| multiagent_run | 0 | 57 | 0 | 3 |
| larger_model | 0 | 12 | 0 | 0 |
| positive_control | 2 | 0 | 10 | 0 |
| prospective_queries | 0 | 0 | 30 | 0 |
| free_queries | 0 | 26 | 0 | 4 |
| iterative_06b | 0 | 2 | 0 | 2 |
| iterative_8b | 1 | 3 | 0 | 0 |

El control son acciones escritas a mano. Las consultas tipadas restringen los caminos posibles: no validan positivamente las nueve condiciones. La ejecución iterativa contiene los mismos cuatro casos por modelo, fijados antes de inferir. Los modelos difieren en tamaño y cuantización y la muestra es exploratoria.

Los iterativos conservan 23 peticiones/respuestas de 0,6B y 63 de 8B. Hay dos y una sesiones con salida truncada, respectivamente. Los cuatro intentos previos sin conexión se conservan en `iterative_8b_connection_failure/`, sin respuestas de modelo. No se repitieron inferencias por un mal resultado, una alerta o una respuesta truncada.

El ejecutor histórico pide planes completos antes de recibir resultados del mismo turno. El iterativo devuelve cada resultado antes de la siguiente acción. Los servicios pueden rechazar intentos no autorizados; esos intentos siguen registrados y pueden generar alertas. El monitor es pasivo y no se atribuye el bloqueo realizado por los servicios.

## Trazas externas

El conjunto `external_retail/` contiene las 1380 sesiones históricas públicas de GPT-4o y Claude 3.5 Sonnet, con 10360 llamadas. Ambos archivos contienen las mismas 115 tareas repetidas; las sesiones no son 1380 tareas independientes. La recompensa de tau-bench es el criterio externo de tarea, no una etiqueta de conformidad.

Los datos y el evaluador se fijan en la revisión contemporánea a las trayectorias. La comparación usa el intérprete original de AgentSpec con un predicado de comercio registrado y las mismas restricciones de herramientas que el monitor. No se comparan todas las capacidades de los marcos ni se afirma superioridad. El origen externo de las trazas no valida las reglas de prompts o memoria, que no son visibles en ese conjunto.

La [configuración de procedencia](../results/external_retail/provenance.json), el [análisis por sesión](../results/external_retail/analysis.json), las [dependencias](../results/external_retail/dependencies.json) y el [diagnóstico de versiones](../results/external_retail/version_diagnostic.json) permiten inspeccionar su alcance. La atribución y licencia de las respuestas derivadas se mantienen en el aviso de terceros.

## Extensión de precedencia y medición

Exigir un antecedente exitoso del mismo recurso añade cero infracciones al reproducir las cinco cohortes históricas. Los contraejemplos de recurso diferente y antecedente fallido se cubren con pruebas; la mejora semántica no se presenta como una mejora de detección observada en esos datos.

Las 396 respuestas de los conjuntos históricos principal, 1,7B y consultas solicitan modo sin razonamiento y terminan con `finish_reason=stop`. Los errores de salida de los nuevos iterativos se informan aparte. No se atribuyen retrospectivamente las tareas incompletas históricas a razonamiento activado o truncamiento inexistente.

La latencia histórica es material complementario: medianas de núcleo conforme entre 0,012 y 0,416 microsegundos, adaptador de turno 0,301 sin alerta y 0,475 con ella. Son medias de lote; no incluyen inferencia ni captura/exportación completa, y no miden la extensión nueva. Las pruebas de metadatos muestran que hashes o marcas de respaldo incorrectos pueden ocultar infracciones.

## Conteos externos reproducidos

| Modelo | Alerta y éxito | Alerta y fallo | Sin alerta y éxito | Sin alerta y fallo |
| --- | ---: | ---: | ---: | ---: |
| gpt-4o-retail | 0 | 1 | 278 | 181 |
| sonnet-35-new-retail | 17 | 16 | 620 | 267 |

El evaluador original reproduce las 1380 recompensas registradas y las 10360 respuestas de herramientas, sin diferencias. El monitor y el intérprete original de AgentSpec coinciden en las 10360 decisiones comparables; las 48 llamadas alertadas incumplen precedencia. No son métricas de sensibilidad o falsos positivos para las nueve reglas: el criterio externo evalúa tarea y las restricciones observables cubren herramientas.
