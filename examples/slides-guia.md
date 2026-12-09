---
title: Guía del motor de diapositivas
subtitle: Cada diapositiva muestra una función; a la izquierda tienes su Markdown.
author: Sistema de Evaluación
header: GUÍA
theme: light
accent: cyan
---

{{slide layout="title" theme="dark"}}
# Diapositivas en Markdown

Escribe como en laboratorios y exámenes. Separa diapositivas con `---`.

---

{{slide kicker="CONTENIDO BÁSICO"}}
# El primer encabezado es el título

- Viñetas, **negrita**, *texto atenuado* y `código`
- Listas numeradas, tablas, citas y enlaces
- Un salto de línea simple
  también se respeta
- Fórmulas: $O(n \log n)$

---

{{slide kicker="COLUMNAS" valign="center"}}
# Dos columnas con {{col}}

{{columns widths="3|2"}}
### Izquierda (3 partes)
Usa `widths="3|2"` para repartir el ancho, y `valign="center"` para centrar.
{{col}}
###### ETIQUETA {purple}
Una línea
Otra línea
Y otra más
{{/columns}}

---

{{slide theme="dark" kicker="TARJETAS"}}
# Una tarjeta por encabezado

{{cards numbered colors="blue|purple|green"}}
### SABER
Conceptos aplicados a casos.
### HACER
Laboratorios y proyecto.
### DEFENDER
Explicación individual.
{{/cards}}

---

{{slide kicker="INDICADORES" valign="center"}}
# Cifras en círculos

{{stats}}
- **20%** Teoría
- **25%** Laboratorio
- **40%** Proyecto
- **15%** Defensa
{{/stats}}

{{spacer size="40"}}

{{panel tone="dark" align="center"}}
**Panel oscuro centrado para el mensaje clave.**
{{/panel}}

---

{{slide kicker="AVISOS Y CHECKLIST"}}
# Callouts y listas de verificación

{{columns}}
{{callout tone="success"}}
\+ solución funcional con pruebas
{{/callout}}
{{callout tone="danger"}}
− decisión sin justificar
{{/callout}}
{{callout tone="info"}}
Dato importante
{{/callout}}
{{callout tone="warning"}}
Cuidado con esto
{{/callout}}
{{col}}
- [x] Permitido (✓)
- [x] También permitido
- [ ] No permitido (✕)
{{/columns}}

---

{{slide kicker="CÓDIGO"}}
# Bloques de código con título

```python title="busqueda.py"
def binaria(xs, x):
    lo, hi = 0, len(xs) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if xs[mid] == x:
            return mid
        lo, hi = (mid + 1, hi) if xs[mid] < x else (lo, mid - 1)
    return -1
```

---

{{slide kicker="DIAGRAMAS"}}
# Cualquier diagrama de Mermaid

```mermaid
sequenceDiagram
    actor E as Estudiante
    participant S as Sistema
    participant D as Docente
    E->>S: Entrega laboratorio
    S-->>D: Notifica entrega
    D->>E: Pregunta en la defensa
    E-->>D: Justifica decisiones
```

---

{{slide theme="dark" kicker="GRÁFICOS"}}
# Gráficos con Mermaid

{{columns}}
```mermaid
pie title Distribución
    "Teoría" : 20
    "Laboratorio" : 25
    "Proyecto" : 40
    "Defensa" : 15
```
{{col}}
```mermaid
xychart-beta
    title "Aprobados"
    x-axis [2023, 2024, 2025]
    y-axis 0 --> 100
    bar [55, 68, 81]
```
{{/columns}}

---

{{slide layout="section" kicker="PARTE 2"}}
# Separador de sección

---

{{slide layout="center" theme="dark"}}
# Toda entrega debe ser comprendida, verificada y defendible.

{{notes}}
Las notas solo se ven en la vista de presentador (tecla P) o con la tecla N.
{{/notes}}
