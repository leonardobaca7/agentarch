# Verificador de invariantes operacionales

Monitor pasivo de condiciones de prompts, memoria y herramientas para sistemas con agentes LLM. Cada alerta identifica sesión, paso y evidencia. El perfil actual distingue infracción comprobada, evidencia insuficiente y ausencia de infracción observada. La ausencia de alertas no implica que una tarea esté completa ni que toda su arquitectura sea conforme.

Artefacto del artículo **Verificación de invariantes operacionales en sistemas multiagente basados en modelos de lenguaje mediante trazas de ejecución**, de Leonardo Baca Calsin y German Arturo Chipana Jeronimo, Universidad Nacional de San Agustín de Arequipa.

`agentarch` es el identificador histórico del repositorio, los paquetes y las trazas. Se conserva por compatibilidad; el manuscrito estudia invariantes operacionales y no presenta el monitor como el benchmark empresarial homónimo.

## Artículo y documentación

- [Artículo IEEE en PDF](paper/articulo.pdf) y [fuente LaTeX](paper/articulo.tex).
- [Arquitectura y semántica](docs/arquitectura.md).
- [Diseño experimental y reproducción](docs/experimentos.md).
- [Resultados y alcance](docs/resultados.md).
- [Bibliografía y fuentes primarias](docs/referencias.md).
- [Verificación del manuscrito](paper/verification.json).

## Uso y reproducción

La implementación evaluada utiliza JavaScript, Node.js 22.15.0 y OpenTelemetry SDK 2.12.1. El directorio Python conserva una implementación histórica; las extensiones de precedencia y evaluación parcial se evalúan en JavaScript.

```sh
npm ci
npm run test:unit
npm run analyze:operational
npm run analyze:external
npm run paper:assets:scientific
npm run paper:assets:evidence
```

Los análisis leen los registros conservados sin ejecutar modelos. Para compilar, desde `paper/`, ejecutar pdfLaTeX al menos dos veces. Los ejecutores históricos escriben resultados: para repetirlos conservando los publicados debe usarse una copia separada. La reproducción externa importa tau-bench y AgentSpec de revisiones fijas y se describe en la documentación experimental.

## Interpretación de los resultados

Las cuarenta infracciones controladas y las 57 sesiones infractoras del lote principal concuerdan con el monitor. El anotador automático expresa las mismas políticas, por lo que esa concordancia mide consistencia de implementación.

El análisis externo incluye las 1380 sesiones públicas de comercio de tau-bench, con 10360 llamadas, sin selección por recompensa ni alertas. Su criterio de éxito es externo al monitor. Las restricciones trasladadas al intérprete original de AgentSpec producen decisiones equivalentes; no se afirma superioridad sobre ese marco. Las trazas externas solo permiten evaluar restricciones de herramientas, sin visibilidad de memoria compartida ni prompts canónicos.

La precedencia reforzada exige éxito y el mismo recurso. Sus pruebas detectan consultas fallidas o recursos distintos, pero la reproducción de las cohortes históricas no añade infracciones. Las [tablas de resultados](docs/resultados.md) separan alertas, finalización y cobertura, incluidos fallos y respuestas truncadas del contraste local iterativo.

## Evaluación parcial y ampliación de 8B

El adaptador OpenTelemetry utiliza el perfil explícito por defecto. `onAssessment` entrega un veredicto por sesión y cobertura por operador. Los avisos de evidencia insuficiente se distinguen de infracciones; los consumidores deben comprobar `status` o `violations.length`. Para reproducir el comportamiento histórico se dispone de `evidenceMode: 'legacy'`.

La evaluación ampliada separa dos casos conocidos de desarrollo y doce casos nuevos fijados antes de inferir. Completa los efectos predefinidos en 10/12 casos (8/8 benignos y 2/4 adversariales), con tres sesiones infractoras y sin errores de inferencia. Usa el modelo 8B local con funciones por rol, devolución de resultados reales y conservación de todos los intentos. Esa interfaz restringe algunas infracciones por construcción y sus resultados no validan los nueve operadores. El [protocolo](experiments/feedback_protocol.json), los [casos](experiments/feedback_cases.json) y las [trazas](results/feedback_evaluation/) permiten inspeccionarlo.

El [análisis de evidencia](results/evidence_completeness/analysis.json) retira metadatos de las mismas treinta trazas tipadas en nueve condiciones. Son 270 reproducciones controladas, sin inferencias nuevas. Comprueba que la evidencia ausente se informe explícitamente y que retirar datos innecesarios no cree incertidumbre artificial.

## Organización

| Directorio | Contenido |
| --- | --- |
| `src/agentarch/` | Reglas, verificador, cola y adaptador de trazas |
| `spec/` | Especificación de roles y restricciones |
| `agents/`, `baselines/` | Agentes y configuraciones de comparación |
| `scenarios/` | Trazas controladas y etiquetas |
| `experiments/`, `tests/` | Ejecutores, análisis y pruebas |
| `results/` | Peticiones, respuestas, tramos, formularios y mediciones |
| `paper/`, `paper_assets/` | Artículo IEEE, bibliografía y tablas |
| `docs/` | Explicación técnica y resultados |

## Licencia y cita

El código propio utiliza licencia [MIT](LICENSE). Las respuestas y acciones derivadas de tau-bench mantienen la atribución de Sierra Research y su licencia en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). AgentSpec y los pesos Qwen se obtienen por separado y no se redistribuyen en el repositorio. Los metadatos de cita están en [CITATION.cff](CITATION.cff). Edición del manuscrito: `v0.9.0-evidence`; los registros históricos conservan sus versiones originales.
