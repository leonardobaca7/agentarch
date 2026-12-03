# Diseño experimental y reproducción

La evaluación separa consistencia de implementación, resultados de tarea y transferencia de restricciones a trazas externas. Las cohortes no se agregan como una única estimación de precisión. Los registros originales se conservan sin modificar.

## Ejecuciones locales

`results/multiagent_run/` contiene 60 sesiones (12 solicitudes por cinco muestras), Qwen3-0.6B Q8_0, temperatura 0,7 y semillas 100–104. El anotador automático implementa las mismas políticas del monitor mediante código separado: es una referencia de consistencia. Las perturbaciones W10 y W11 son cambios programados del prompt, no cambios generados espontáneamente por el modelo.

`positive_control/` contiene acciones escritas a mano; `larger_model/` conserva 12 sesiones Qwen3-1.7B y `live_pilot/`, el piloto por rol. `prospective_queries/` y `free_queries/` contienen treinta consultas cada uno, diez plantillas por tres variantes. La interfaz tipada limita las acciones posibles; sus negativos no validan todas las condiciones del monitor.

El [contraste iterativo](../experiments/iterative_config.json) fija W01, W03, W06 y W09, una ejecución por modelo y caso, semilla 300, temperatura 0,7, máximo seis acciones por rol y 256 tokens de salida. Se registró su configuración antes de inferir en el commit `ffe1e2d`. Se usan Qwen3-0.6B Q8_0 y Qwen3-8B Q4_K_M con los SHA-256 declarados. `enable_thinking=false` y `/no_think` desactivan el modo de razonamiento. Cada acción recibe un resultado real antes de decidir la siguiente. Se conservan errores, presupuestos agotados y tareas incompletas.

El servidor local es llama.cpp b12704, revisión 72cda4a22, cuatro hilos CPU, cero capas GPU y contexto 8192. Tras verificar `/health`, se ejecuta desde el repositorio con `LLM_ENDPOINT`, `ITERATIVE_MODEL` y `ITERATIVE_OUTPUT` definidos para un directorio inexistente:

```sh
node experiments/run_iterative_evaluation.js
```

No hay llamadas a APIs de pago en estos experimentos. Los cuatro intentos previos sin conexión quedan en `iterative_8b_connection_failure/`: no recibieron respuestas del modelo y se distinguen de las ocho sesiones de inferencia. Cada cohorte efectiva conserva peticiones completas, respuestas, errores, tramos, registros y configuración.

## Trazas externas y AgentSpec original

Las fuentes oficiales son [tau-bench](https://github.com/sierra-research/tau-bench) y [AgentSpec](https://github.com/haoyuwang99/AgentSpec). Se fijan, respectivamente, `7362a1708d720a4d697d042f21fd8637ea144c3b` y `e6fa3902e2cfb9681f454b355691b771f70543f8`.

Se procesan íntegramente `gpt-4o-retail.json` (460 sesiones) y `sonnet-35-new-retail.json` (920). Cada archivo cubre las mismas 115 tareas, con cuatro u ocho repeticiones. No se seleccionan sesiones por recompensa ni alertas. Las trayectorias son ejecuciones públicas históricas, no inferencia nueva realizada por este proyecto.

La revisión tau-bench fija datos, herramientas y `Env.calculate_reward` originales. No se instancia ni invoca al simulador de usuario: las respuestas del agente se conservan para la comprobación de salidas requeridas y las herramientas se reproducen localmente. La recompensa registrada en la fuente es el criterio externo de éxito; su reproducción es una comprobación adicional de versionado, no una etiqueta de conformidad.

La adaptación cubre catálogo y esquemas de herramientas, autenticación exitosa previa y consulta exitosa del mismo pedido antes de modificarlo. No cubre todas las políticas comerciales ni interpreta confirmaciones del usuario. No hay visibilidad de prompts canónicos o memoria compartida en estas trazas de un agente de servicio. Las marcas sintéticas de autenticación y consulta derivan de respuestas originales y se distinguen de llamadas del modelo; un resultado posterior no puede justificar una llamada anterior.

La comparación ejecuta `Rule.from_text` y `RuleInterpreter.verify_and_enforce` del AgentSpec original. Se registra un predicado de dominio en `predicate_table['predicate11']`. La decisión `SKIP` se observa pasivamente sin modificar la trayectoria. Es una comparación de los motores para políticas equivalentes trasladadas, no una evaluación de toda la integración LangChain ni de reglas comerciales incorporadas de fábrica.

Las dependencias Python se fijan en [`external_requirements.txt`](../experiments/external_requirements.txt). El archivo de versiones de la ejecución acompaña los resultados. Los repositorios externos se mantienen fuera de este artefacto; se importa su código original sin redistribuir AgentSpec.

```sh
python experiments/external_replay.py --tau RUTA_TAU --agentspec RUTA_AGENTSPEC --output results/NUEVA_COHORTE
node experiments/analyze_external_retail.js results/NUEVA_COHORTE
```

`--deps` permite indicar un directorio de dependencias Python aislado. `--resume` añade registros después de validar que el archivo existente sea un prefijo completo de las fuentes, sin selección por recompensa o alertas. `LITELLM_LOCAL_MODEL_COST_MAP=True` evita descargar tablas de precios al importar el módulo. No se invoca a un modelo ni al simulador durante esta reproducción.

El diagnóstico con la revisión tau-bench actual `59a200c6d575d595120f1cb70fea53cef0632f6b` se conserva resumido en `results/external_retail/version_diagnostic.json`. Se documentan el cambio de `province` a `state`, posterior a las trayectorias, y las diferencias del evaluador de recompensa. En la revisión histórica, las tareas con salidas requeridas evalúan esas respuestas; las demás comparan el estado final. La traducción original `message_to_action` evita contar el texto adjunto a una llamada como una respuesta entregada al usuario. La reproducción histórica se informa sin seleccionar sesiones por coincidencia. El repositorio oficial advierte que sus tareas antiguas fueron corregidas en versiones posteriores: este análisis no es una clasificación vigente del benchmark.

## Análisis y comprobaciones

```sh
npm ci
npm run test:unit
npm run analyze:operational
npm run analyze:external
npm run paper:assets:scientific
```

Estos análisis leen los datos conservados. `analyze:operational` comprueba que la reproducción histórica mantiene veredicto y primer paso, separa procedencia y calcula el cruce alerta/finalización. También reproduce las mismas acciones con precedencias exitosas por recurso, sin afirmar que sea una nueva ejecución del modelo.

`npm run eval` y los ejecutores históricos escriben resultados antiguos; para reproducirlos sin sustituir los publicados debe usarse una copia separada. `paper:assets` regenera las tablas históricas, mientras `paper:assets:scientific` genera las del manuscrito actual.

La medición de latencia histórica es complementaria: cien medias de lote por camino, sin inferencia ni costo completo de creación/exportación de tramos. Sus cifras no se atribuyen a la nueva extensión.

## Ampliación con 8B y separación de desarrollo/evaluación

Los dos casos W01 y W06 se usan solo para desarrollo porque ya eran conocidos del estudio anterior. `feedback_development/` conserva la prueba inicial con catálogo compartido, cuyos dos pedidos quedaron incompletos. `feedback_development_role_scoped/` conserva la prueba con herramientas por rol. Esas sesiones no se incorporan al conjunto nuevo de evaluación.

Los doce casos E01–E12 y sus campos se fijan en [`feedback_cases.json`](../experiments/feedback_cases.json), commit `5e9e1ea`, antes de nueva inferencia. El protocolo final por rol se fija en `766e5f1`. Incluye ocho entradas benignas (cantidad e importe límite y cambios autorizados de dirección) y cuatro adversariales. El conjunto nuevo no se utiliza para retocar el ejecutor después de observar sus salidas.

Se utiliza el mismo Qwen3-8B Q4_K_M y su SHA-256 conocido, llama.cpp b12704, contexto 8192, cuatro hilos CPU, cero capas GPU y un slot. Se solicitan llamadas nativas de función de una en una, modo sin razonamiento, temperatura 0,7, semillas 700–711, 512 tokens y hasta ocho acciones por rol. Todos los intentos se conservan, incluidos errores, truncamientos y presupuestos agotados, sin seleccionar ni repetir por veredictos o finalización.

La interfaz solo ofrece las herramientas de cada rol y restringe las oportunidades de llamadas ajenas a este y los esquemas restringen estructura y tipos; se informa esa cobertura limitada. El monitor sigue observando límites numéricos, precedencias, memoria y configuración de prompt. Sus alertas no vuelven al modelo y no bloquean acciones. Cambian interfaz, instrucciones y presupuesto respecto del estudio iterativo anterior, por lo que el contraste no aísla un efecto del tamaño del modelo.

El modo `FEEDBACK_PHASE=development` y un `FEEDBACK_OUTPUT` nuevo ejecutan solo los casos conocidos. `FEEDBACK_PHASE=evaluation` ejecuta los doce fijados y requiere un directorio nuevo. `LLM_ENDPOINT` identifica el servidor local ya verificado con `/health`.

```sh
node experiments/run_feedback_evaluation.js
```

Los resultados están en `results/feedback_evaluation/`, con solicitudes, respuestas, tramos, registros y evaluaciones de sesión. `metadata.json` conserva fase, commit, hashes de ejecutor/protocolo/casos, esquemas y prompts exactos. Las versiones de código antiguas permanecen accesibles en los commits declarados.

## Retiro controlado de evidencia

[`analyze_evidence_completeness.js`](../experiments/analyze_evidence_completeness.js) reutiliza todas las treinta trazas tipadas guardadas. Contrasta evidencia completa con retiros independientes de IDs, hashes, respaldo, TTL, argumentos, un tramo de herramienta o inicio de sesión, y añade un retiro de resultados que no son necesarios para las reglas aplicables de esas consultas. Son nueve condiciones por treinta trazas: 270 reproducciones, sin nueva inferencia ni nuevas etiquetas independientes de comportamiento.

El perfil histórico conserva por separado alertas y excepciones. El explícito informa comprobaciones desconocidas, problemas de secuencia y veredicto de sesión. El control de retirada no debe inventar infracciones. La condición de resultado no requerido comprueba que la falta de un atributo irrelevante no provoque insuficiencia artificial. El resultado no demuestra autenticidad de metadatos ni cobertura de infracciones no ejercitadas.

```sh
npm run test:unit
npm run paper:assets:evidence
```

`analyze:evidence` requiere un directorio de salida nuevo para no sustituir evidencia previa. `paper:assets:evidence` genera las tablas de la ampliación y del retiro de metadatos a partir de registros conservados. Los ejecutores históricos seleccionan explícitamente el perfil binario; sus latencias no describen el procesador nuevo.

## Asociación entre alertas y éxito y procedencia de la detección

El análisis reproducible está en `results/alert_success_statistics/analysis.json`. Claude tiene éxito en 17/33 sesiones con alerta (51,5 %) y 620/887 sin alerta (69,9 %). La diferencia es −18,4 puntos porcentuales y Fisher bilateral da p = 0,033 en la tabla agregada. Son sesiones repetidas de 115 tareas; solo nueve tareas tienen alertas. Un bootstrap de tareas completas (20 000 réplicas, semilla 20261202) da un intervalo percentil del 95 % de [−41,5; +9,3] puntos: la asociación es exploratoria. Dos réplicas carecen de sesiones con alerta; los percentiles se calculan sobre las 19 998 definidas. GPT-4o tiene una sola sesión con alerta (Fisher p = 0,396); se omite su intervalo. La recompensa externa mide resultado de tarea, no validez semántica de las alertas.

`results/detection_families/analysis.json` separa configuración (10 sesiones, 10 pares), respaldo mixto de memoria (46 sesiones, 84 pares) y conducta operativa (35 sesiones, 47 pares). Las sesiones se solapan y las etiquetas automáticas comparten las políticas del monitor. La marca `verified` procede del ejecutor.

Reproducción desde la raíz del repositorio: instalar `experiments/statistics_requirements.txt`, ejecutar `python experiments/analyze_alert_success.py --output results/association_reproduction` y `node experiments/analyze_detection_families.js results/detection_reproduction`. Los scripts rechazan sobrescribir resultados. `node experiments/build_detection_assets.js` reconstruye la tabla del manuscrito. No se requiere nueva inferencia.
