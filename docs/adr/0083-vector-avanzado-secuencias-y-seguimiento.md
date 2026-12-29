# ADR 0083: envolturas, malla, pintura interactiva, EPS, secuencias, seguimiento y formas generativas (.estudio v48)

## Decisión

- **Envoltura, malla y pintura interactiva** guardan el original junto al resultado. El trazado siempre contiene el contorno ya calculado, así que dibujar y exportar no cambian. Si se editan los nodos a mano, la envoltura se desactiva sola.
- **EPS** se abre con un intérprete PostScript propio y pequeño (formas, color, degradados y texto) y se exporta como PostScript de nivel 3. No se ejecuta nada fuera de la app.
- **Secuencias anidadas**: una secuencia es otra lista de pistas; el clip `sequence` la dibuja aparte y luego la trata como una imagen. Al «abrirla» se intercambian las pistas y se guarda la ruta para volver. Máximo cuatro niveles.
- **Seguimiento**: coincidencia de plantilla local sobre fotogramas reducidos, sin IA. Solo posición. Se guarda por tiempo del medio, así que sobrevive a cortes y recortes. «Pegar al punto» escribe fotogramas clave normales.
- **Formas generativas**: fórmulas locales con tres parámetros y una velocidad. Mover y escalar conservan la animación; editar nodos o girar las deja fijas.

## Consecuencias

- Un EPS con texto en fuentes incrustadas como dibujo avisa y omite ese texto.
- El seguimiento no sigue giros ni cambios grandes de tamaño.
- Lottie recibe la forma generativa quieta, con aviso.
