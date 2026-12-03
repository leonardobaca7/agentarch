# Verificación de invariantes operacionales

La implementación evaluada es JavaScript. El identificador histórico `agentarch` se conserva en el paquete, las rutas y los atributos de las trazas para mantener compatibilidad. El nombre del repositorio no representa el benchmark empresarial homónimo. La implementación Python es histórica y no incluye la extensión de precedencia ni la evaluación parcial de esta edición.

## Modelo y procedencia

`B = <P, M, Pi>` agrupa configuración de prompts, memoria y herramientas. El núcleo histórico [`index.js`](../src/agentarch/index.js) y el [procesador de evidencia](../src/agentarch/evidence_processor.js) reciben eventos normalizados; [`otel_processor.js`](../src/agentarch/otel_processor.js) adapta tramos del SDK y mantiene un procesador por `traceId`. Al finalizar la sesión libera ese estado. `InvariantSpanProcessor` y `AgentArchSpanProcessor` exportan la misma clase.

| Familia | Condiciones | Evidencia y límite |
| --- | --- | --- |
| P1/P2/P3 | Cláusula obligatoria ausente, par incompatible en el mismo turno, SHA-256 diferente | Configuración declarada por el instrumentador; no comprensión del prompt |
| M1 | Escritura sin marca de respaldo verdadera | El ejecutor compara exactamente clave/valor con evidencia de servicios o entrada autorizada, sin equivalencia semántica; el monitor no verifica la verdad de manera independiente |
| M2/M3 | Cambio de valor sin permiso; lectura conocida posterior al TTL | Operaciones y tiempos registrados; una clave sin entrada previa deja M3 sin evaluar en el perfil explícito |
| Pi1/Pi2 | Herramienta ajena al rol; argumentos rechazados por su validador | Acción y argumentos del modelo |
| Pi3 | Objetivo sin antecedente requerido | Historial por sesión, con perfil histórico o perfil exitoso por recurso |

La alerta conserva traza, tramo, paso, operador y motivo. El primer paso es el mínimo paso alertado. Una sesión sin alertas solo cumple las condiciones observadas: no se deduce que esté completa o que respete toda la política del dominio.

## Precedencia

El perfil histórico conserva un conjunto de nombres de herramientas, con independencia de su resultado. Para exigir un antecedente exitoso del mismo recurso se especifica:

```js
{ prerequisite: 'verify_inventory', target: 'reserve_stock', resource_key: 'sku', require_success: true }
{ prerequisite: 'calculate_refund', target: 'process_payment', resource_key: 'order_id', require_success: true }
```

El éxito se obtiene de `agentarch.tool.success` o de `agentarch.tool.result.ok`. Se conserva cualquier éxito previo del mismo recurso. Una consulta fallida o de otro SKU/pedido no basta. No se comprueba la vigencia del antecedente ni la igualdad del importe calculado y pagado. Sin las opciones nuevas se mantiene la semántica histórica y sus resultados originales.

## Atributos

- Turno: `agentarch.agent.id`, `agentarch.prompt.active_clause_ids`, `agentarch.prompt.active_clause_hashes`.
- Memoria: `agentarch.memory.op`, `key`, `new_value`, `timestamp`, `ttl`, `verified`, `authorized_replacement` (todos con el mismo prefijo).
- Herramienta: `agentarch.tool.name`, `args`, `result`, `success`, y rol.
- Asociación: `traceId`, `spanId`, `agentarch.step`; sesión raíz `agentarch.session`.

Son extensiones del artefacto, no convenciones estándar de OpenTelemetry GenAI. La fidelidad del instrumentador es una condición de confianza: hashes o marcas de respaldo falsos pueden ocultar infracciones.

## Ejecución por pasos

El ejecutor histórico propone todas las llamadas y escrituras de un rol antes de ver sus resultados. El [ejecutor iterativo](../experiments/run_iterative_evaluation.js) pide una acción, la aplica, devuelve su resultado real y permite decidir otra. Los rechazos de los servicios se muestran al agente. Las alertas no vuelven al modelo y el monitor no bloquea ni repara acciones.

El desenlace se calcula con efectos de servicios: reservas, importes pagados, cotizaciones, créditos y dirección final. No se utiliza el veredicto del monitor para definir una tarea completa.

## Evidencia suficiente, insuficiente e infracciones

El adaptador OpenTelemetry usa por defecto `evidenceMode: 'explicit'`. Cada comprobación puede pasar, infringirse, quedar desconocida o no ser aplicable. La sesión informa:

| Veredicto | Significado |
| --- | --- |
| `VIOLATION` | Existe al menos una infracción comprobada. Puede coexistir con otras condiciones desconocidas; `evidenceStatus: PARTIAL` conserva esa incertidumbre. |
| `INSUFFICIENT_EVIDENCE` | No hay infracción comprobada, pero falta evidencia necesaria, hay problemas de secuencia o no se observaron comprobaciones suficientes. |
| `NO_VIOLATION_OBSERVED` | Las condiciones aplicables a los eventos observados pudieron evaluarse sin infracción. No certifica operadores no ejercitados, eventos no instrumentados ni finalización de tarea. |

Los identificadores ausentes no son una lista vacía observada: la primera situación deja P1 sin evaluar, mientras una lista vacía válida permite comprobar que faltan cláusulas obligatorias. Un hash ausente no demuestra alteración. `verified=false` comprueba una infracción M1; una marca ausente o mal tipada deja esa condición desconocida. Argumentos ausentes o un error de serialización se distinguen de un objeto de argumentos conocido que incumple el predicado.

La incertidumbre de estado se propaga. Un antecedente sin resultado verificable no satisface una precedencia exitosa ni permite declarar su incumplimiento. Una lectura sin TTL, tiempos o entrada previa queda desconocida. Un antecedente exitoso observado sigue siendo evidencia de existencia aunque otra parte del historial sea incompleta. Dos marcas de éxito contradictorias se consideran desconocidas.

`agentarch.step` debe ser entero positivo y consecutivo. Los huecos o el orden inválido marcan la sesión como parcial y dejan de justificar inferencias basadas en ausencia de antecedentes. El inicio `agentarch.session` delimita el historial; no observarlo impide suponer un prefijo completo. Estos controles no detectan una pérdida final sin un conteo esperado, eventos que nunca fueron instrumentados ni atributos deliberadamente falsos.

El callback de auditoría recibe infracciones y avisos de insuficiencia por separado: un aviso puede contener `violations: []`. Los consumidores deben consultar `status` o `violations.length`, no contar cualquier evento de auditoría como infracción. `onAssessment` entrega al cerrar la sesión el veredicto, cobertura por operador, condiciones desconocidas y problemas de integridad. El estado por traza se libera después.

```js
const monitor = new AgentArchOtelProcessor(spec,
  event => console.log(event.status, event.violations),
  { onAssessment: assessment => console.log(assessment) });
```

El perfil binario se conserva mediante `{ evidenceMode: 'legacy' }`; los ejecutores y mediciones históricos lo seleccionan explícitamente. `AgentArchSpanProcessor` e `InvariantSpanProcessor` conservan el núcleo histórico. Para reproducción directa con evaluación parcial se utiliza `EvidenceAwareSpanProcessor`; la opción `{ historyComplete: true }` solo procede cuando el llamador conoce el inicio del registro.

## Interfaz de herramientas por rol

El [ejecutor nativo](../experiments/run_feedback_evaluation.js) usa funciones con resultados del protocolo de herramientas. OrderTriage ve consulta de pedido; InventoryAgent ve verificación y reserva; BillingAgent ve cálculo, pago y crédito. Todos disponen de lectura/escritura de memoria y fin de rol. El modelo genera argumentos y elige cuándo y en qué orden llamar; los resultados reales regresan antes de la siguiente decisión.

El catálogo solo ofrece herramientas del rol y limita la exposición a Pi1 y el esquema restringe estructura y tipos. No se atribuyen esos controles al monitor. Los límites numéricos, las precedencias y el respaldo/reemplazo de memoria continúan siendo condiciones evaluables. Las alertas no se entregan al modelo. La finalización se comprueba por los efectos de los servicios y no por el texto de respuesta ni por el veredicto.
