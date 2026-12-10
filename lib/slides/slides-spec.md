# Slides Markdown Specification v0.1

Formato de autoría de presentaciones (`/admin/slides`). Este documento es la
única referencia que un generador (humano o agente) necesita para producir un
`.md` válido. Ejemplos completos: `examples/slides-seminario-sample.md`,
`examples/slides-clase-interactiva.md` (clase en vivo con todas las
actividades) y `examples/slides-guia.md` (también en `/admin/slides/guide`,
con el Markdown al lado de cada diapositiva).

## Frontmatter (YAML, obligatorio)

```yaml
---
title: Seminario de Sistemas        # obligatorio
subtitle: Propuesta de evaluación   # portada y listado
author: Docente
date: 2026-03-10
header: SEMINARIO DE SISTEMAS        # prefijo del kicker en cada diapositiva
footer: UMSA · 2026                  # texto abajo a la izquierda
theme: light                          # light | dark (por defecto light)
accent: cyan                          # blue | purple | cyan | green | orange | pink | red | yellow
aspect: "16:9"                        # 16:9 | 16:10 | 4:3
numbering: true                       # número de diapositiva abajo a la derecha
tags: [evaluación, seminario]
---
```

## Diapositivas

Cada diapositiva se separa con una línea que contiene solo `---` (fuera de
bloques de código). Para una línea horizontal dentro de una diapositiva usa
`***`. El primer `#` o `##` de la diapositiva es su **título**.

Un salto de línea simple dentro de un párrafo se respeta (no hace falta
terminar la línea con dos espacios).

### `{{slide}}`: propiedades de la diapositiva

Va al inicio, en su propia línea (puede ocupar varias líneas, como
`{{answer}}` en laboratorios):

```md
{{slide layout="split" theme="dark" kicker="ARQUITECTURA" image="asset:clx..." side="left"}}
```

| Atributo | Valores | Por defecto |
|----------|---------|-------------|
| `layout` | `default` (contenido), `title` (portada), `section` (separador), `center` (frase centrada), `split` (imagen + texto, requiere `image`), `image` (imagen de fondo a sangre, requiere `background`), `blank` (sin encabezado ni título) | `default` |
| `theme` | `light`, `dark` | el del frontmatter |
| `kicker` | texto en mayúsculas sobre el título | — |
| `accent` | color de acento de la diapositiva | el del frontmatter |
| `background` | `asset:<id>`, URL `https://…` o color `#hex` | — |
| `image`, `side` | imagen lateral de `split`; `side="left"` la pone a la izquierda | `right` |
| `valign` | `top`, `center`, `bottom` | `center` en title/section/center/image, si no `top` |
| `number` | `"false"` oculta el número | — |

### Componentes

Cada uno abre y cierra en su propia línea. Se pueden anidar (p. ej.
`{{callout}}` dentro de `{{panel}}`). Atributos booleanos admiten la forma
corta: `{{cards numbered}}`.

| Componente | Uso | Atributos |
|------------|-----|-----------|
| `{{columns}} … {{col}} … {{/columns}}` | Columnas separadas por `{{col}}` | `widths="3\|2"`, `valign="top\|center\|bottom"` |
| `{{cards}} … {{/cards}}` | Una tarjeta por encabezado (`###`) | `numbered`, `cols="3"`, `colors="blue\|purple\|green"` |
| `{{stats}} … {{/stats}}` | Círculos con cifras: una lista `- **20%** Teoría` | `colors="…"`, `line="false"` |
| `{{panel}} … {{/panel}}` | Caja destacada | `tone="dark\|light\|accent\|muted\|none"`, `color`, `align="center"` |
| `{{callout}} … {{/callout}}` | Fila de aviso | `tone="success\|danger\|info\|warning\|neutral"` |
| `{{image src="asset:<id>"}}` | Imagen con opciones | `alt`, `caption`, `fit="contain\|cover"`, `width="60%"`, `height="320"` |
| `{{spacer size="40"}}` | Espacio vertical en px | `size` |
| `{{notes}} … {{/notes}}` | Notas del presentador (nunca en el enlace público) | — |

### Actividades interactivas (clases en vivo)

Convierten una diapositiva en una actividad en la que los estudiantes
participan desde su celular o laptop. Se activan al presentar con
**● En vivo** (editor → `/admin/slides/<id>/live`); en el editor, el enlace
público y el PDF se ven como vista previa estática.

Reglas comunes:

- **Una actividad por diapositiva** (puede ir dentro de `{{columns}}`,
  `{{panel}}`…, pero no dentro de otra actividad).
- `id="..."`: identificador **único en la presentación** (letras, números,
  `-`, `_`; máx. 48). Si falta, se usa `slide-<n>`. Ponlo siempre si vas a
  reordenar diapositivas.
- `time="30"`: cronómetro en segundos (5–3600). Al llegar a cero la
  actividad se cierra sola. Sin `time`, el docente la cierra a mano.
- `points="100"`: puntos máximos (0–10000).
- Al **cerrar** cada actividad la proyección muestra los resultados y el
  ranking de **puntos obtenidos** (de la actividad y total acumulado); cada
  estudiante ve sus puntos y su puesto.
- Las respuestas correctas y las pruebas ocultas **nunca** se envían a los
  estudiantes (ni en la sesión en vivo ni en el enlace público).

| Directiva | Qué es | Atributos (por defecto) | Puntos |
|-----------|--------|-------------------------|--------|
| `{{quiz}} … {{/quiz}}` | Pregunta con respuesta correcta | `id`, `time`, `points` (100) | Si acierta: del 100% (al instante) al 50% (al final del tiempo); sin `time`, 100%. Una sola respuesta. |
| `{{poll}} … {{/poll}}` | Encuesta, sin respuesta correcta | `id`, `time`, `points` (10), `multiple` | Por participar. Puede cambiar su voto mientras esté abierta. |
| `{{open}} … {{/open}}` | Respuesta abierta corta | `id`, `time`, `points` (10), `display="cloud\|list"` (cloud), `max-length` (40, máx. 280) | Por participar. |
| `{{challenge}} … {{/challenge}}` | Reto de código con IDE y pruebas automáticas | `id`, `time`, `points` (100), `language="python\|java\|typescript"` (obligatorio), `entry`, `height` (300) | Proporcional a las pruebas aprobadas; cuenta el mejor envío. |
| `{{test input="…" output="…"}}` | Prueba de un `{{challenge}}` (solo dentro de él; 1 a 10) | `input`, `output` (obligatorio), `hidden` | — |
| `{{leaderboard}}` | Ranking acumulado de la sesión | `top` (10, máx. 30) | — |

**Quiz y encuesta.** El texto antes de la lista es el enunciado (opcional:
el título de la diapositiva ya suele ser la pregunta). La **última lista**
del bloque son las opciones (2 a 8). En `{{quiz}}`, `- [x]` marca las
correctas y `- [ ]` las demás; con varias correctas el estudiante debe
marcar exactamente esas.

```md
{{slide kicker="PREGUNTA"}}
# ¿Cuál es la complejidad de la búsqueda binaria?

{{quiz id="binaria" time="20" points="100"}}
- [ ] O(n)
- [x] O(log n)
- [ ] O(n log n)
{{/quiz}}
```

```md
{{poll id="temas" multiple time="30"}}
¿Qué temas quieres repasar?
- Recursión
- Árboles
- Grafos
{{/poll}}
```

**Respuesta abierta.** El contenido (opcional) es el enunciado. Las
respuestas iguales se agrupan sin importar mayúsculas; `display="cloud"`
las dibuja como nube de palabras y `display="list"` como tarjetas.

```md
{{open id="ideas" time="45" display="cloud" max-length="30"}}
{{/open}}
```

**Reto de código.** Se ejecuta en el mismo compilador (Piston) que las
preguntas `ide` de laboratorios y exámenes.

- Los bloques de código **en el lenguaje del reto** son la plantilla del
  IDE (el primero es el archivo principal; con varios, cada uno necesita
  `title="Archivo.ext"`). Cualquier otro bloque o texto es el enunciado.
- Cada `{{test}}` se ejecuta con `input` como entrada estándar y compara la
  salida con `output`, ignorando espacios al final de cada línea y líneas
  vacías al final. En los valores, `\n` es un salto de línea, `\t` un
  tabulador y `\\` una barra invertida.
- `hidden`: se evalúa, pero el estudiante no ve su entrada ni su salida.
  Las visibles se muestran como ejemplos.
- El estudiante puede **ejecutar** con su propia entrada y **enviar** cuantas
  veces quiera mientras esté abierto.
- Si el docente avanza a otra diapositiva, un reto abierto sigue disponible
  en los dispositivos de los estudiantes.

````md
{{challenge id="suma" language="python" time="300" points="100"}}
Lee dos enteros de una línea e imprime su suma.

```python title="main.py"
a, b = map(int, input().split())
# tu código aquí
```

{{test input="2 3" output="5"}}
{{test input="10 -4" output="6"}}
{{test input="0 0" output="0" hidden}}
{{/challenge}}
````

**Ranking.** `{{leaderboard top="10"}}` suma los puntos de las actividades
ya cerradas.

**Durante la clase.** Los estudiantes entran a `/live` con su cuenta y el
código de 6 dígitos (o el QR, tecla `J` en la proyección); sin cuenta no
pueden participar, y al unirse queda registrada su asistencia. `S` (o
▶ Iniciar) abre la actividad de la diapositiva actual; ■ Cerrar la cierra
antes de tiempo; ↻ Reabrir conserva las respuestas y ⟲ Reiniciar las borra.
La sesión se puede limitar a los inscritos de una materia y gestión; el
reporte (asistencia y puntos por actividad, exportable a CSV) lista también
a los ausentes. Las sesiones en vivo necesitan el servidor de `server.ts`
(`npm run dev` / `npm run start`), que sirve Next.js y Socket.IO en el
mismo puerto.

### Markdown con significado especial

- `###### TEXTO {purple}`: etiqueta pequeña en mayúsculas y color. Sin
  `{color}`, los colores rotan.
- `- [x] texto` → círculo ✓ de color; `- [ ] texto` → círculo ✕ rojo.
- `*énfasis*` se muestra en color atenuado.
- ` ```lenguaje title="Main.java" height=320 `: bloque de código con nombre
  de archivo y alto opcional.
- ` ```mermaid `: diagrama (flowchart, sequenceDiagram, classDiagram,
  erDiagram, stateDiagram-v2, gantt, pie, xychart-beta, mindmap, timeline,
  gitGraph…). Ocupa el espacio libre de la diapositiva; `height=400` lo fija.
  Usa la paleta de la presentación salvo que el diagrama traiga su propio
  `%%{init: …}%%`.
- `$…$` y `$$…$$`: ecuaciones LaTeX.
- `![alt](asset:<id>)` sola en un párrafo: imagen que ocupa el espacio libre.

### Imágenes

Las imágenes de la biblioteca (`/admin/media`) se guardan en R2 y se sirven
por el CDN. En las diapositivas se referencian como `asset:<id>`, nunca por
su URL: reemplazar o editar la imagen actualiza todas las presentaciones que
la usan. También se aceptan URLs `https://…`. No se aceptan SVG ni HTML.

### No soportado (error explícito)

HTML embebido, notas al pie, enlaces por referencia (`[texto][ref]`),
directivas o atributos desconocidos, URLs que no sean `asset:`, `http(s)` o
rutas `/…`.

Un borrador se puede guardar con errores; **publicar** exige que no haya
ninguno (el enlace público `/slides/<slug>` nunca debe romperse).
