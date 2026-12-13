# Exam JSON Specification

Formato de un examen: un objeto JSON con `metadata`, `settings` (opcional) y
`questions`. El esquema que lo valida es `lib/validation/exam-schema.ts`.

## `metadata` (todos obligatorios)

| Campo | Valor |
|-------|-------|
| `title` | Título visible para el estudiante |
| `career` | Carrera |
| `academicTerm` | Texto; se reemplaza por la gestión elegida al guardar |
| `subject` | Nombre de la materia |
| `examDate` | `YYYY-MM-DD` |
| `durationMinutes` | Entero positivo |
| `instructions` | Instrucciones generales |
| `evaluationType` | Texto libre: "Examen parcial", "Práctica"… |

## `settings` (opcional; por defecto entre paréntesis)

- `maxPenalties` (3): incidencias de supervisión permitidas.
- `onMaxPenalties` (`"auto_submit"`): `auto_submit`, `warn_only` o `lock_exam`.
- `trackFocusEvents` (true), `monitorExternalIps` (true).
- `differentIpPolicy` (`"off"`): `off` o `warn_only`.
- `allowAiCodeEvaluation` (true).
- `requireScreenCapture` (false), `screenCaptureIntervalMinutes` (1, de 1 a 60).

## `questions[]`

Comunes a todas: `id` (único en el examen), `type`, `statement`, `points` (> 0).

| `type` | Campos propios | Calificación |
|--------|----------------|--------------|
| `single_choice` | `options` (≥ 2, `{ "id", "text" }`), `correctAnswer` (id de una opción) | Automática |
| `multiple_choice` | `options` (≥ 2), `correctAnswers` (ids) | Automática, todo o nada |
| `code` | `language` (cualquier etiqueta: `java`, `bash`, `markdown`…), `expectedSolution`, `rubric`, `enableAiEvaluation` | Manual, con sugerencia de IA opcional. No se ejecuta |
| `ide` | `language` (`python`, `java`, `typescript`) y los de abajo, más `expectedSolution`, `rubric`, `enableAiEvaluation` | Manual, con sugerencia de IA opcional. El estudiante puede ejecutar el código |

No hay un tipo de texto libre: para una respuesta escrita usa `code` con
`"language": "markdown"`. `expectedSolution` y `rubric` nunca se muestran al
estudiante; una `rubric` concreta, con puntos por criterio, ayuda a calificar.

Campos opcionales de `ide`:

- `mode` (`"single"`): `single` (un archivo editable) o `multi`.
- `entry`: archivo que se ejecuta (`main.py`, `Main.java` o `main.ts`).
- `files`: `[{ "name", "content", "readonly"? }]`; debe incluir `entry`, editable.
- `allowNewFiles` (true en `multi`), `maxFiles` (10, máximo 20).
- `stdin`, `stdinEditable` (true), `run` (true), `runLimit` (sin límite).
- `autocomplete` (false), `height` (360, de 160 a 1200).

Solo biblioteca estándar y sin red. Java es la versión 15: no uses `record`,
`sealed` ni pattern matching en `switch`.
