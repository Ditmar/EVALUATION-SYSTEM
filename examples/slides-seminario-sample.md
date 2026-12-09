---
title: Seminario de Sistemas
subtitle: Propuesta de evaluación
author: Docente
header: SEMINARIO DE SISTEMAS
theme: light
accent: cyan
tags: [evaluación, seminario]
---

{{slide layout="title" theme="dark"}}
# Seminario de Sistemas

Propuesta de evaluación: conocimiento, ejecución y criterio.

---

{{slide kicker="EJEMPLO"}}
# El laboratorio evalúa el resultado y el razonamiento

{{columns widths="3|2" valign="center"}}
{{panel tone="dark"}}
**LAB #03** · Diseño de una API

{{callout tone="success"}}
\+ solución funcional con pruebas
{{/callout}}

{{callout tone="danger"}}
− decisión importante sin justificar
{{/callout}}

{{callout tone="neutral"}}
**Docente: cambia esta restricción; ¿qué modificarías y por qué?**
{{/callout}}
{{/panel}}
{{col}}
###### ESTUDIANTE {blue}
Implementa
Documenta evidencia
Explica y corrige

{{spacer size="24"}}

###### DOCENTE {purple}
Pregunta
Cambia condiciones
Verifica dominio
{{/columns}}

{{notes}}
Mostrar que la nota no sale solo del código: el docente cambia una
restricción en vivo y evalúa la respuesta.
{{/notes}}

---

{{slide kicker="EVALUACIÓN PROPUESTA" valign="center"}}
# La nota medirá conocimiento, ejecución y criterio

{{stats colors="blue|blue|cyan|purple|purple|green|green|orange"}}
- **20%** Teoría
- **25%** Laboratorio
- **25%** Proyecto
- **15%** Review
- **15%** Defensa
- **60%** Individual
- **40%** Equipo
- **100%** Evidencia
{{/stats}}

{{spacer size="48"}}

{{panel tone="dark" align="center"}}
**Para aprobar: mínimo 51% en los componentes individuales y 51% en la nota final.**
{{/panel}}

---

{{slide theme="dark" kicker="QUÉ SE EVALÚA"}}
# Tres tipos de evidencia mostrarán aprendizaje real

{{cards numbered colors="blue|purple|green"}}
### SABER
Evaluaciones teórico-prácticas: conceptos aplicados a casos.

### HACER
Laboratorios, proyecto, PR, pruebas, review y QA.

### DEFENDER
Explicación individual, cambios en vivo y decisiones justificadas.
{{/cards}}

{{panel tone="none" align="center" color="cyan"}}
**20% teoría · 25% laboratorio · 40% proyecto y review · 15% defensa**
{{/panel}}

---

{{slide kicker="REGLAS DE EVIDENCIA"}}
# La IA acelera el trabajo; estas reglas protegen el aprendizaje

{{columns valign="center"}}
{{panel tone="dark"}}
###### PRINCIPIO {cyan}
### Toda entrega debe ser comprendida, verificada y defendible.

{{spacer size="40"}}

*Si no puedes explicar una solución, su calificación podrá limitarse al 50%.*
{{/panel}}
{{col}}
###### CONDICIONES {purple}
- [x] Laboratorios individuales y con tiempo limitado
- [x] Preguntas o modificaciones aleatorias
- [x] Evidencia de pruebas, decisiones y fuentes
- [x] Autoría y uso de IA declarados
- [x] Mínimo individual para aprobar
{{/columns}}

---

{{slide kicker="FLUJO DE ENTREGA"}}
# Del laboratorio a la defensa

```mermaid
flowchart LR
    A[Implementa] --> B[Pruebas + evidencia]
    B --> C[Pull Request]
    C --> D{Review}
    D -- Cambios --> A
    D -- Aprobado --> E[Defensa individual]
    E --> F((Nota))
```

---

{{slide kicker="EJEMPLO DE CÓDIGO"}}
# Un endpoint con su prueba

{{columns}}
```java title="UserController.java"
@GetMapping("/users/{id}")
public UserDto find(@PathVariable long id) {
    return service.find(id)
        .orElseThrow(NotFound::new);
}
```
{{col}}
```java title="UserControllerTest.java"
@Test
void returns404WhenMissing() throws Exception {
    mvc.perform(get("/users/99"))
       .andExpect(status().isNotFound());
}
```
{{/columns}}

{{callout tone="info"}}
La defensa pregunta **por qué** se eligió 404 y no 400.
{{/callout}}
