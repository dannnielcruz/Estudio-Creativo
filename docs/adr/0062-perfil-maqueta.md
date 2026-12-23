# ADR 0062: la maqueta de perfil vive en `content.profile`

## Decisión

- Contenido tiene vistas (Crear, Perfil y, en el siguiente bloque, Calendario) en una sola barra; «Redes sociales / Íconos / Documento» pasan a un selector dentro de Crear.
- `content.profile` guarda nombre, usuario, biografía, foto y la cuadrícula en orden. Cada publicación apunta a una imagen importada (asset), una mesa o un carrusel; no se copia nada.
- `fx`/`fy` guardan qué parte se ve al recortar a 3:4.
- No hay conexión con ninguna red ni se copian interfaces, íconos o nombres de otras apps.
- Entra en `.estudio` v37 junto con el carrusel (aún sin publicar).

## Límites

- Los reels se representan por su portada (imagen o mesa vertical); no se importa el video.
