---
title: Búsqueda y ordenamiento
subtitle: Clase interactiva de ejemplo
author: Docente
header: ALGORITMOS
footer: Clase en vivo
theme: light
accent: purple
tags: [algoritmos, en-vivo]
---

{{slide layout="title" theme="dark"}}
# Búsqueda y ordenamiento

Clase interactiva: ten a mano tu celular o tu laptop.

{{notes}}
Inicia la sesión con «● En vivo» en el editor. En la proyección, la tecla J muestra el QR y el código.
Deja esta portada con el QR mientras llegan los estudiantes: al unirse queda registrada su asistencia.
{{/notes}}

---

{{slide kicker="PARA EMPEZAR"}}
# ¿Cómo te sientes con los algoritmos?

{{poll id="animo" time="30"}}
- 😎 Los domino
- 🙂 Voy bien
- 😐 Más o menos
- 😵 Necesito ayuda
{{/poll}}

{{notes}}
Calentamiento: 10 puntos por participar. Las barras se mueven en vivo.
{{/notes}}

---

{{slide kicker="REPASO"}}
# Búsqueda lineal vs. binaria

{{columns}}
###### LINEAL {orange}
- Recorre uno por uno
- Funciona con datos **desordenados**
- Peor caso: $O(n)$
{{col}}
###### BINARIA {green}
- Parte el rango a la mitad
- Requiere datos **ordenados**
- Peor caso: $O(\log n)$
{{/columns}}

---

{{slide kicker="PREGUNTA 1"}}
# ¿Cuál es el requisito de la búsqueda binaria?

{{quiz id="requisito" time="20" points="100"}}
- [ ] Que no haya elementos repetidos
- [x] Que los datos estén ordenados
- [ ] Que la lista tenga un tamaño par
- [ ] Que los datos sean números
{{/quiz}}

{{notes}}
Cuanto más rápido aciertan, más puntos. Al cerrar se ve la respuesta correcta y el ranking de la pregunta.
{{/notes}}

---

{{slide kicker="EJEMPLO"}}
# Búsqueda binaria en Python

```python title="binaria.py"
def binaria(xs, x):
    lo, hi = 0, len(xs) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if xs[mid] == x:
            return mid
        if xs[mid] < x:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1
```

---

{{slide kicker="PREGUNTA 2"}}
# ¿Cuántas comparaciones hace, como máximo, en una lista de 1024 elementos?

{{columns widths="2|3" valign="center"}}
{{panel tone="muted"}}
Pista: cada comparación descarta la mitad de lo que queda.
{{/panel}}
{{col}}
{{quiz id="comparaciones" time="30" points="150"}}
- [ ] 1024
- [ ] 512
- [x] 11
- [ ] 32
{{/quiz}}
{{/columns}}

---

{{slide kicker="PREGUNTA 3"}}
# ¿Qué algoritmos de ordenamiento son $O(n \log n)$ en el peor caso?

{{quiz id="nlogn" time="40" points="150"}}
Marca **todas** las correctas.

- [x] Merge sort
- [ ] Quicksort
- [x] Heapsort
- [ ] Insertion sort
{{/quiz}}

{{notes}}
Varias correctas: el estudiante debe marcar exactamente esas para sumar puntos.
Buen momento para discutir por qué quicksort es O(n²) en el peor caso.
{{/notes}}

---

{{slide kicker="LLUVIA DE IDEAS" theme="dark"}}
# ¿Dónde usarías búsqueda binaria fuera de una lista?

{{open id="usos" time="60" display="list" max-length="60"}}
{{/open}}

{{notes}}
display="list" muestra las respuestas como tarjetas (útil para frases). Ideas esperadas:
encontrar una versión con un bug (git bisect), raíz de una función, el menor valor que cumple algo.
{{/notes}}

---

{{slide kicker="RETO 1 · PYTHON"}}
# Implementa la búsqueda binaria

{{challenge id="reto-binaria" language="python" time="420" points="200"}}
La primera línea trae los números **ordenados**, separados por espacios; la segunda, el número a buscar.
Imprime su posición (desde 0) o `-1` si no está.

```python title="main.py"
xs = list(map(int, input().split()))
x = int(input())

# implementa la búsqueda binaria e imprime la posición
```

{{test input="1 3 5 7 9\n7" output="3"}}
{{test input="2 4 6\n5" output="-1"}}
{{test input="10\n10" output="0" hidden}}
{{test input="-5 -2 0 4 8 15 23\n-5" output="0" hidden}}
{{/challenge}}

{{notes}}
Los estudiantes pueden ejecutar con su propia entrada (Run) y luego «Enviar solución»: se corren las 4 pruebas.
Mientras resuelven puedes avanzar a otra diapositiva: el reto sigue abierto en sus dispositivos.
{{/notes}}

---

{{slide kicker="RETO 2 · JAVA"}}
# ¿Es palíndromo?

{{challenge id="reto-palindromo" language="java" time="300" points="150"}}
Lee una palabra e imprime `SI` si se lee igual al derecho y al revés, o `NO` si no.

```java title="Main.java"
import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String s = sc.nextLine().trim();
        // imprime SI o NO
    }
}
```

{{test input="reconocer" output="SI"}}
{{test input="java" output="NO"}}
{{test input="a" output="SI" hidden}}
{{/challenge}}

---

{{slide kicker="RESULTADOS" theme="dark"}}
# Ranking de la clase

{{leaderboard top="10"}}

{{notes}}
Al terminar, «Terminar sesión» en la vista de presentador. El reporte tiene la asistencia
y los puntos por actividad, y se puede exportar a CSV.
{{/notes}}

---

{{slide layout="center" theme="dark"}}
# Ordenar primero, buscar después: $O(n \log n) + O(\log n)$
