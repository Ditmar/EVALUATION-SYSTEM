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

{{slide layout="section" kicker="EN VIVO" theme="dark"}}
# Diapositivas interactivas

Encuestas, preguntas con puntos, nubes de palabras y retos de código. Se activan con «● En vivo»: los estudiantes participan desde /live con su cuenta.

{{notes}}
Aquí, en el editor y en el enlace público, se ven como vista previa. Al presentar en vivo:
J muestra el QR y el código para unirse; S inicia o cierra la actividad de la diapositiva.
Al cerrar cada actividad se muestran los resultados y los puntos que obtuvo cada estudiante.
{{/notes}}

---

{{slide kicker="QUIZ"}}
# ¿Cuál es la complejidad de la búsqueda binaria?

{{quiz id="guia-quiz" time="20" points="100"}}
- [ ] O(n)
- [x] O(log n)
- [ ] O(n log n)
- [ ] O(1)
{{/quiz}}

{{notes}}
Marca la correcta con - [x] (si marcas varias, el estudiante debe elegir todas).
Se responde una sola vez: acertar rápido da hasta 100% de los puntos, al final del tiempo 50%.
Los estudiantes nunca reciben la respuesta correcta antes de que cierres la pregunta.
{{/notes}}

---

{{slide kicker="ENCUESTA"}}
# ¿Qué temas quieres repasar?

{{poll id="guia-encuesta" multiple time="30"}}
- Recursión
- Árboles
- Grafos
- Programación dinámica
{{/poll}}

{{notes}}
Sin respuesta correcta: las barras se mueven en vivo en la proyección.
multiple permite elegir varias opciones. Da 10 puntos por participar (points="0" para no dar puntos).
{{/notes}}

---

{{slide kicker="RESPUESTA ABIERTA" theme="dark"}}
# Una palabra que asocies a «API REST»

{{open id="guia-nube" time="45" display="cloud" max-length="30"}}
{{/open}}

{{notes}}
display="cloud" arma una nube de palabras (las respuestas iguales se agrupan sin importar mayúsculas);
display="list" las muestra como tarjetas. max-length limita los caracteres.
{{/notes}}

---

{{slide kicker="QUIZ CON CÓDIGO"}}
# ¿Qué imprime este programa?

{{columns valign="center"}}
```python title="main.py"
xs = [3, 1, 2]
xs.sort()
print(xs[-1] * 2)
```
{{col}}
{{quiz id="guia-codigo" time="30"}}
- [ ] 4
- [x] 6
- [ ] 2
- [ ] Error
{{/quiz}}
{{/columns}}

---

{{slide kicker="RETO DE CÓDIGO"}}
# Suma de los pares

{{challenge id="guia-reto" language="python" time="300" points="100"}}
Lee `n` y luego `n` enteros, uno por línea. Imprime la suma de los que son pares.

```python title="main.py"
n = int(input())
nums = [int(input()) for _ in range(n)]
# tu código aquí
```

{{test input="4\n1\n2\n3\n4" output="6"}}
{{test input="3\n5\n7\n9" output="0"}}
{{test input="5\n10\n-2\n0\n3\n8" output="16" hidden}}
{{/challenge}}

{{notes}}
El bloque de código en el lenguaje del reto es la plantilla del IDE. Cada {{test}} se ejecuta en el
compilador (Piston) con su input como entrada estándar y compara la salida (usa \n para saltos de línea).
Las pruebas hidden se evalúan pero el estudiante no ve su entrada ni su salida esperada.
Los puntos son proporcionales a las pruebas aprobadas; cuenta el mejor envío.
{{/notes}}

---

{{slide kicker="RANKING" theme="dark"}}
# ¿Quién va ganando?

{{leaderboard top="8"}}

{{notes}}
Suma los puntos de las actividades ya cerradas. Ponlo después de varias preguntas o al final de la clase.
{{/notes}}

---

{{slide layout="center" theme="dark"}}
# Toda entrega debe ser comprendida, verificada y defendible.

{{notes}}
Las notas solo se ven en la vista de presentador (tecla P) o con la tecla N.
{{/notes}}
