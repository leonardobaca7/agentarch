# Verificación de invariantes operacionales

La implementación evaluada es JavaScript. El identificador histórico `agentarch` se conserva en el paquete, las rutas y los atributos de las trazas para mantener compatibilidad. El nombre del repositorio no representa el benchmark empresarial homónimo. La implementación Python es histórica y no incluye la extensión de precedencia evaluada en esta edición.

## Modelo y procedencia

`B = <P, M, Pi>` agrupa configuración de prompts, memoria y herramientas. El núcleo [`index.js`](../src/agentarch/index.js) recibe eventos normalizados; [`otel_processor.js`](../src/agentarch/otel_processor.js) adapta tramos del SDK y mantiene un procesador por `traceId`. Al finalizar la sesión libera ese estado. `InvariantSpanProcessor` y `AgentArchSpanProcessor` exportan la misma clase.

| Familia | Condiciones | Evidencia y límite |
| --- | --- | --- |
| P1/P2/P3 | Cláusula obligatoria ausente, par incompatible en el mismo turno, SHA-256 diferente | Configuración declarada por el instrumentador; no comprensión del prompt |
| M1 | Escritura sin marca de respaldo verdadera | El ejecutor compara exactamente clave/valor con evidencia de servicios o entrada autorizada, sin equivalencia semántica; el monitor no verifica la verdad de manera independiente |
| M2/M3 | Cambio de valor sin permiso; lectura conocida posterior al TTL | Operaciones y tiempos registrados; una clave desconocida no activa M3 |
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
