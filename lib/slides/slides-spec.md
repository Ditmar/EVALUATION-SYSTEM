# Slides Markdown Specification v0.1

Formato de autoría de presentaciones (`/admin/slides`). Este documento es la
única referencia que un generador (humano o agente) necesita para producir un
`.md` válido. Ejemplos completos: `examples/slides-seminario-sample.md` y
`examples/slides-guia.md` (también en `/admin/slides/guide`, con el Markdown
al lado de cada diapositiva).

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
