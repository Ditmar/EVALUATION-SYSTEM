/**
 * Ready-made Markdown for the editor: the starter deck for a new
 * presentation, and the blocks offered by the "/" menu and the
 * "Nueva diapositiva" picker. `¦` marks where the cursor lands after insert.
 */

export const CURSOR_MARK = "¦";

export function starterPresentation(title = "Nueva presentación"): string {
  return `---
title: ${title}
subtitle: Subtítulo o materia
author: Docente
header: MI MATERIA
theme: light
accent: cyan
tags: []
---

{{slide layout="title" theme="dark"}}
# ${title}

Subtítulo o descripción breve de la clase.

---

{{slide kicker="INTRODUCCIÓN"}}
# Una idea por diapositiva

- Escribe en **Markdown**, igual que en laboratorios y exámenes
- Separa cada diapositiva con una línea \`---\`
- Escribe **/** al inicio de una línea para insertar bloques
- Pega o arrastra imágenes: se suben a tu biblioteca

{{notes}}
Notas del presentador: solo se ven en la vista de presentador (tecla N).
{{/notes}}

---

{{slide kicker="ARQUITECTURA"}}
# Los diagramas se escriben con Mermaid

\`\`\`mermaid
flowchart LR
    A[Cliente] -->|HTTP| B(API)
    B --> C[(Base de datos)]
    B --> D{{Cache}}
\`\`\`
`;
}

export interface BlockTemplate {
  id: string;
  label: string;
  description: string;
  group: "Diapositivas" | "Interactivas" | "Componentes" | "Contenido" | "Diagramas";
  /** Markdown inserted at the cursor; whole-slide templates start with a `---` separator. */
  text: string;
  /** True for templates that are a whole slide (offered in the "Nueva diapositiva" menu). */
  slide?: boolean;
  /** Special action handled by the editor instead of inserting `text`. */
  action?: "image";
}

const sep = "---\n\n";

export const BLOCK_TEMPLATES: BlockTemplate[] = [
  // --- Whole slides -------------------------------------------------------
  {
    id: "slide",
    label: "Diapositiva en blanco",
    description: "Título y viñetas",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide kicker="SECCIÓN"}}\n# ${CURSOR_MARK}Título de la diapositiva\n\n- Primer punto\n- Segundo punto\n`,
  },
  {
    id: "title",
    label: "Portada",
    description: "Título grande, subtítulo y autor",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide layout="title" theme="dark"}}\n# ${CURSOR_MARK}Título de la presentación\n\nSubtítulo o descripción breve\n`,
  },
  {
    id: "section",
    label: "Separador de sección",
    description: "Inicio de un bloque temático",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide layout="section" kicker="PARTE 2"}}\n# ${CURSOR_MARK}Nombre de la sección\n`,
  },
  {
    id: "statement",
    label: "Frase destacada",
    description: "Un mensaje centrado",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide layout="center" theme="dark"}}\n# ${CURSOR_MARK}Toda entrega debe ser comprendida, verificada y defendible.\n`,
  },
  {
    id: "two-columns",
    label: "Dos columnas",
    description: "Texto a cada lado",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide kicker="COMPARACIÓN"}}\n# ${CURSOR_MARK}Título\n\n{{columns}}\n###### ANTES {red}\n- Punto uno\n- Punto dos\n{{col}}\n###### DESPUÉS {green}\n- Punto uno\n- Punto dos\n{{/columns}}\n`,
  },
  {
    id: "cards-slide",
    label: "Tarjetas numeradas",
    description: "3 conceptos lado a lado",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide theme="dark" kicker="QUÉ SE EVALÚA"}}\n# ${CURSOR_MARK}Tres tipos de evidencia\n\n{{cards numbered}}\n### SABER\nEvaluaciones teórico-prácticas.\n### HACER\nLaboratorios, proyecto y pruebas.\n### DEFENDER\nExplicación individual y cambios en vivo.\n{{/cards}}\n`,
  },
  {
    id: "stats-slide",
    label: "Indicadores",
    description: "Porcentajes o cifras en círculos",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide kicker="EVALUACIÓN" valign="center"}}\n# ${CURSOR_MARK}Cómo se compone la nota\n\n{{stats}}\n- **20%** Teoría\n- **25%** Laboratorio\n- **40%** Proyecto\n- **15%** Defensa\n{{/stats}}\n`,
  },
  {
    id: "code-slide",
    label: "Código",
    description: "Bloque de código con título",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide kicker="EJEMPLO"}}\n# ${CURSOR_MARK}Título\n\n\`\`\`python title="main.py"\ndef saludar(nombre):\n    return f"Hola, {nombre}"\n\`\`\`\n`,
  },
  {
    id: "diagram-slide",
    label: "Diagrama",
    description: "Diagrama Mermaid a pantalla completa",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide kicker="FLUJO"}}\n# ${CURSOR_MARK}Título\n\n\`\`\`mermaid\nflowchart LR\n    A[Inicio] --> B{¿Válido?}\n    B -- Sí --> C[Procesar]\n    B -- No --> D[Rechazar]\n\`\`\`\n`,
  },
  {
    id: "split-slide",
    label: "Imagen + texto",
    description: "Imagen a un lado, contenido al otro",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide layout="split" image="asset:REEMPLAZAR" side="right"}}\n# ${CURSOR_MARK}Título\n\n- Punto uno\n- Punto dos\n`,
  },
  {
    id: "rules-slide",
    label: "Panel + checklist",
    description: "Principio destacado y condiciones",
    group: "Diapositivas",
    slide: true,
    text: `${sep}{{slide kicker="REGLAS"}}\n# ${CURSOR_MARK}Título\n\n{{columns valign="center"}}\n{{panel tone="dark"}}\n###### PRINCIPIO {cyan}\n### Una idea clave en una frase.\n{{/panel}}\n{{col}}\n###### CONDICIONES {purple}\n- [x] Condición cumplida\n- [x] Otra condición\n- [ ] Algo que no se permite\n{{/columns}}\n`,
  },

  // --- Interactive (live sessions) ----------------------------------------
  {
    id: "quiz-slide",
    label: "Pregunta con respuesta correcta",
    description: "Quiz con cronómetro y puntos por rapidez",
    group: "Interactivas",
    slide: true,
    text: `${sep}{{slide kicker="PREGUNTA"}}\n# ${CURSOR_MARK}¿Cuál es la complejidad de la búsqueda binaria?\n\n{{quiz id="busqueda-binaria" time="20" points="100"}}\n- [ ] O(n)\n- [x] O(log n)\n- [ ] O(n log n)\n- [ ] O(1)\n{{/quiz}}\n`,
  },
  {
    id: "poll-slide",
    label: "Encuesta",
    description: "Votación en vivo, sin respuesta correcta",
    group: "Interactivas",
    slide: true,
    text: `${sep}{{slide kicker="ENCUESTA"}}\n# ${CURSOR_MARK}¿Qué lenguaje usas más?\n\n{{poll id="lenguaje" time="30"}}\n- Python\n- Java\n- TypeScript\n- Otro\n{{/poll}}\n`,
  },
  {
    id: "open-slide",
    label: "Nube de palabras",
    description: "Respuestas abiertas cortas",
    group: "Interactivas",
    slide: true,
    text: `${sep}{{slide kicker="LLUVIA DE IDEAS"}}\n# ${CURSOR_MARK}Una palabra que asocies a «arquitectura limpia»\n\n{{open id="ideas" time="45" display="cloud" max-length="30"}}\n{{/open}}\n`,
  },
  {
    id: "challenge-slide",
    label: "Reto de código",
    description: "IDE + pruebas automáticas con Piston",
    group: "Interactivas",
    slide: true,
    text:
      `${sep}{{slide kicker="RETO"}}\n# ${CURSOR_MARK}Suma de dos números\n\n{{challenge id="suma" language="python" time="300" points="100"}}\nLee dos enteros de una línea y muestra su suma.\n\n` +
      "```python title=\"main.py\"\na, b = map(int, input().split())\n# tu código aquí\n```\n\n" +
      `{{test input="2 3" output="5"}}\n{{test input="10 -4" output="6"}}\n{{test input="0 0" output="0" hidden}}\n{{/challenge}}\n`,
  },
  {
    id: "leaderboard-slide",
    label: "Ranking",
    description: "Puntos acumulados de la sesión",
    group: "Interactivas",
    slide: true,
    text: `${sep}{{slide kicker="RANKING" theme="dark"}}\n# ${CURSOR_MARK}¿Quién va ganando?\n\n{{leaderboard top="10"}}\n`,
  },
  { id: "quiz", label: "Pregunta (quiz)", description: "- [x] marca la correcta", group: "Interactivas", text: `{{quiz time="20"}}\n${CURSOR_MARK}Pregunta\n- [x] Correcta\n- [ ] Incorrecta\n{{/quiz}}\n` },
  { id: "poll", label: "Encuesta", description: "{{poll}} con opciones", group: "Interactivas", text: `{{poll time="30"}}\n- ${CURSOR_MARK}Opción A\n- Opción B\n{{/poll}}\n` },
  { id: "open", label: "Respuesta abierta", description: "Nube de palabras o lista", group: "Interactivas", text: `{{open time="45" display="cloud"}}\n${CURSOR_MARK}\n{{/open}}\n` },
  { id: "leaderboard", label: "Ranking", description: "{{leaderboard}}", group: "Interactivas", text: `{{leaderboard top="10"}}\n${CURSOR_MARK}` },

  // --- Components ---------------------------------------------------------
  { id: "columns", label: "Columnas", description: "{{columns}} … {{col}} …", group: "Componentes", text: `{{columns}}\n${CURSOR_MARK}Columna izquierda\n{{col}}\nColumna derecha\n{{/columns}}\n` },
  { id: "cards", label: "Tarjetas", description: "Una por encabezado ###", group: "Componentes", text: `{{cards numbered}}\n### ${CURSOR_MARK}Primera\nDescripción.\n### Segunda\nDescripción.\n### Tercera\nDescripción.\n{{/cards}}\n` },
  { id: "stats", label: "Indicadores", description: "- **valor** etiqueta", group: "Componentes", text: `{{stats}}\n- **${CURSOR_MARK}60%** Individual\n- **40%** Equipo\n{{/stats}}\n` },
  { id: "panel", label: "Panel", description: "Caja oscura destacada", group: "Componentes", text: `{{panel tone="dark"}}\n${CURSOR_MARK}Contenido destacado\n{{/panel}}\n` },
  { id: "callout-success", label: "Aviso positivo", description: "Fila verde", group: "Componentes", text: `{{callout tone="success"}}\n${CURSOR_MARK}Solución funcional con pruebas\n{{/callout}}\n` },
  { id: "callout-danger", label: "Aviso negativo", description: "Fila roja", group: "Componentes", text: `{{callout tone="danger"}}\n${CURSOR_MARK}Decisión importante sin justificar\n{{/callout}}\n` },
  { id: "callout-info", label: "Aviso informativo", description: "Fila azul", group: "Componentes", text: `{{callout tone="info"}}\n${CURSOR_MARK}Dato importante\n{{/callout}}\n` },
  { id: "eyebrow", label: "Etiqueta", description: "Texto pequeño en mayúsculas y color", group: "Componentes", text: `###### ${CURSOR_MARK}ETIQUETA {purple}\n` },
  { id: "checklist", label: "Checklist", description: "✓ sí / ✕ no", group: "Componentes", text: `- [x] ${CURSOR_MARK}Permitido\n- [x] También permitido\n- [ ] No permitido\n` },
  { id: "spacer", label: "Espacio", description: "Separación vertical", group: "Componentes", text: `{{spacer size="40"}}\n${CURSOR_MARK}` },
  { id: "notes", label: "Notas del presentador", description: "Solo visibles al presentar", group: "Componentes", text: `{{notes}}\n${CURSOR_MARK}\n{{/notes}}\n` },

  // --- Content --------------------------------------------------------------
  { id: "image", label: "Imagen", description: "Desde tu biblioteca o subir nueva", group: "Contenido", text: "", action: "image" },
  { id: "code", label: "Código", description: "```lenguaje", group: "Contenido", text: "```java title=\"Main.java\"\n" + CURSOR_MARK + "\n```\n" },
  { id: "table", label: "Tabla", description: "Tabla GFM", group: "Contenido", text: `| ${CURSOR_MARK}Columna | Columna |\n|---------|---------|\n| Valor   | Valor   |\n` },
  { id: "math", label: "Ecuación", description: "LaTeX en bloque", group: "Contenido", text: `$$\n${CURSOR_MARK}E = mc^2\n$$\n` },
  { id: "quote", label: "Cita", description: "> texto", group: "Contenido", text: `> ${CURSOR_MARK}Cita o idea destacada\n` },

  // --- Diagrams -------------------------------------------------------------
  { id: "flowchart", label: "Diagrama de flujo", description: "flowchart", group: "Diagramas", text: "```mermaid\nflowchart TD\n    A[" + CURSOR_MARK + "Inicio] --> B{¿Condición?}\n    B -- Sí --> C[Acción]\n    B -- No --> D[Fin]\n```\n" },
  { id: "sequence", label: "Diagrama de secuencia", description: "sequenceDiagram", group: "Diagramas", text: "```mermaid\nsequenceDiagram\n    actor U as Usuario\n    participant A as API\n    participant D as BD\n    U->>A: " + CURSOR_MARK + "POST /login\n    A->>D: buscar usuario\n    D-->>A: usuario\n    A-->>U: 200 + token\n```\n" },
  { id: "class", label: "Diagrama de clases", description: "classDiagram", group: "Diagramas", text: "```mermaid\nclassDiagram\n    class " + CURSOR_MARK + "Animal {\n        +String nombre\n        +hablar() void\n    }\n    class Perro\n    Animal <|-- Perro\n```\n" },
  { id: "er", label: "Entidad-relación", description: "erDiagram", group: "Diagramas", text: "```mermaid\nerDiagram\n    " + CURSOR_MARK + "ESTUDIANTE ||--o{ INSCRIPCION : tiene\n    MATERIA ||--o{ INSCRIPCION : recibe\n```\n" },
  { id: "state", label: "Diagrama de estados", description: "stateDiagram-v2", group: "Diagramas", text: "```mermaid\nstateDiagram-v2\n    [*] --> " + CURSOR_MARK + "Borrador\n    Borrador --> Publicado\n    Publicado --> Archivado\n    Archivado --> [*]\n```\n" },
  { id: "gantt", label: "Cronograma (Gantt)", description: "gantt", group: "Diagramas", text: "```mermaid\ngantt\n    title " + CURSOR_MARK + "Cronograma\n    dateFormat YYYY-MM-DD\n    section Proyecto\n    Análisis :a1, 2026-02-01, 14d\n    Desarrollo :after a1, 30d\n```\n" },
  { id: "pie", label: "Gráfico de torta", description: "pie", group: "Diagramas", text: "```mermaid\npie title " + CURSOR_MARK + "Distribución de la nota\n    \"Teoría\" : 20\n    \"Laboratorio\" : 25\n    \"Proyecto\" : 40\n    \"Defensa\" : 15\n```\n" },
  { id: "bars", label: "Gráfico de barras", description: "xychart-beta", group: "Diagramas", text: "```mermaid\nxychart-beta\n    title \"" + CURSOR_MARK + "Aprobados por gestión\"\n    x-axis [2023, 2024, 2025, 2026]\n    y-axis \"Estudiantes\" 0 --> 100\n    bar [45, 60, 72, 80]\n```\n" },
  { id: "mindmap", label: "Mapa mental", description: "mindmap", group: "Diagramas", text: "```mermaid\nmindmap\n  root((" + CURSOR_MARK + "Tema))\n    Idea A\n      Detalle\n    Idea B\n    Idea C\n```\n" },
  { id: "timeline", label: "Línea de tiempo", description: "timeline", group: "Diagramas", text: "```mermaid\ntimeline\n    title " + CURSOR_MARK + "Historia\n    1970 : Unix\n    1991 : Linux\n    2008 : GitHub\n```\n" },
  { id: "git", label: "Ramas de Git", description: "gitGraph", group: "Diagramas", text: "```mermaid\ngitGraph\n    commit id: \"" + CURSOR_MARK + "init\"\n    branch feature\n    commit\n    checkout main\n    merge feature\n```\n" },
];

/** Splits a template at the cursor mark: text to insert and the cursor offset inside it. */
export function resolveCursor(text: string): { text: string; cursor: number } {
  const at = text.indexOf(CURSOR_MARK);
  if (at === -1) return { text, cursor: text.length };
  return { text: text.slice(0, at) + text.slice(at + CURSOR_MARK.length), cursor: at };
}
