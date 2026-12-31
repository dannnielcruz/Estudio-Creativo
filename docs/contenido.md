# Contenido: redes sociales e íconos

Decisión y límites en [ADR 0007](adr/0007-contenido-y-kit-de-marca.md). Aquí, cómo se usa y dónde está cada cosa.

## Redes sociales

1. **Plataforma y formato** (Instagram, TikTok, Facebook, LinkedIn, X, YouTube, Pinterest; 15 formatos). El panel izquierdo muestra la galería de plantillas **en ese formato y con tu kit de marca**: Oferta, Cita, Anuncio, Evento, Consejos, Producto, Portada/miniatura y Testimonio.
2. **Textos**: edita cada texto de la mesa en el panel derecho (tamaño y color, con los colores de marca a un clic). Para mover o dibujar, «Afinar en Vector».
3. **Zonas seguras**: la superposición marca los márgenes seguros y lo que la interfaz de la plataforma tapa (perfil y botones en historias, duración en YouTube, foto de perfil en banners). No se exporta.
4. **Todos los tamaños**: marca los formatos y «Crear versiones»; cada uno es una mesa nueva con las mismas capas reacomodadas. Revísalas y afina.
5. **Carrusel**: ver abajo.
6. **Exportar**: esta mesa, todas o el carrusel; 1× o 2×; PNG o JPG. Una mesa sale como imagen; varias, en un `.zip` con carpetas por plataforma (`instagram/verano-1080x1350.png`).

## Carrusel ([ADR 0060](adr/0060-carrusel-como-tira.md))

- **Láminas** (2–20) pegadas en una tira dentro del mismo proyecto. Se reordenan arrastrando la miniatura (con el dedo, desde el asa), y se duplican o quitan desde la tira o el panel. El indicador n/N se renumera solo.
- **Cruza entre láminas**: banda, círculo, texto o logotipo, o cualquier capa marcada «Hacer que cruce». Se arrastra sobre la lámina y se ve en todas las que toca. Está anclado a la tira: no se mueve al reordenar.
- **Maestra y estilos**: una mesa común que se dibuja en cada lámina (se puede apagar en alguna), y los estilos de párrafo del proyecto para que los textos cambien juntos.
- **Publicación**: texto, hashtags y texto alternativo por lámina; se guardan en el `.estudio`.
- **Vista previa** (tecla `P`): se desliza con inercia y ajuste, con indicadores, en un marco genérico.
- **Exportar carrusel**: `nombre-01.jpg`, `nombre-02.jpg`… en PNG o JPG, en un `.zip` o archivo por archivo, y `nombre-caption.txt`.

## Perfil ([ADR 0062](adr/0062-perfil-maqueta.md))

Botón **Perfil**, junto a «Crear». Foto, nombre, usuario y biografía; cuadrícula de 3 columnas con imágenes importadas y borradores del proyecto (mesas y carruseles), que se reordena arrastrando (con el dedo, tras mantener pulsado) o con `Alt+←/→`. Cada publicación tiene tipo (foto, carrusel o reel) y recorte en la cuadrícula. Vistas Perfil, Feed y Vertical en un marco de teléfono propio, clara u oscura. «Exportar cuadrícula» genera un PNG de 1080 px de ancho.

## Calendario ([ADR 0063](adr/0063-calendario-de-contenido.md))

Botón **Calendario**. Vista de mes y de cola. Las publicaciones son las mismas del perfil; cada una tiene red, fecha, hora, estado (borrador, lista, programada, publicada), texto y recordatorio. Desde «Por programar» se toca un borrador para ponerlo en el día elegido.

El recordatorio suena a la hora elegida (o 10 min, 1 h o 1 día antes). En Mac y Windows necesita Estudio y el proyecto abiertos (en segundo plano sale además como notificación del sistema). En Android queda programado y suena con la app cerrada, con posible atraso de unos minutos. «Añadir a mi calendario (.ics)» deja el aviso en el calendario del sistema. Los avisos con más de un día de atraso no suenan; salen como «Atrasada» en la cola. «Exportar paquete para publicar» genera las imágenes, el texto y una ficha en un `.zip`. Estudio no publica en ninguna red.

## Íconos

1. **Nuevo ícono** desde una plantilla: App iOS/iPadOS, App macOS, Android adaptable, Favicon y Glifo de interfaz 24. Trae cuadrícula (círculo, cuadrados, rectángulos), área segura y máscara de la plataforma.
2. **Dibujo** en Vector («Editar en Vector»). La cuadrícula es solo guía.
3. **Vista de píxeles** a tamaño real (los de 32 px o menos se amplían ×4 sin suavizar), con fondo claro u oscuro.
4. **Exportar**:
   - Un archivo: `.icns`, `.ico`, PNG o SVG.
   - Conjunto por plataforma en un `.zip`: iOS (`AppIcon.appiconset` + `Contents.json`, sin transparencia), macOS (`.iconset` + `AppIcon.icns`, con margen y esquina), Windows (`icon.ico` 16–256), Android (`mipmap-*` clásico, redondo y adaptable + XML + Play Store 512) y Web (`favicon.ico`, PNG, `apple-touch-icon`, `site.webmanifest`, `head.html`, `favicon.svg`), más `svg/sprite.svg` con todos los íconos del proyecto.

## Kit de marca (espacio Marca → «Kit de marca»)

Colores con rol (principal, secundario, acento, claro, oscuro), tipografía de títulos y de texto, y logotipos (PNG, JPG, WebP o SVG, hasta 4 MB; viajan dentro del `.estudio`). «Usar la paleta generada» copia la armonía de la pestaña Paleta. Lo usan las plantillas y los íconos nuevos, los puntos de color de Foto (texto y formas) y Vector (relleno sólido) y la lista de tipografías del texto de Foto.

## Código

- Modelo y lógica: `packages/document/src/content/` (`brand`, `formats`, `templates`, `social`, `icons`, `zip`, `text`). Pruebas: `packages/document/src/content.test.ts`.
- Interfaz: `apps/desktop/src/content/` (`ContentWorkspace`, `SocialView`, `IconView`, `export.ts`, `artboardRender.tsx`, `contentStore.ts`, `content.css`) y `workspaces/BrandKit.tsx`.
- E2E: `e2e/contenido.spec.ts` (exporta, descomprime y comprueba dimensiones, transparencia y cabeceras `.ico`/`.icns`) y la auditoría de estados en `e2e/estados.spec.ts`.

## Presentaciones y manual de marca (ADR 0103)

En Contenido → Crear → **Presentaciones y manual** (o «Manual de marca (PDF)» desde el kit). Se añaden láminas por
disposición, se editan sus textos e imagen a la derecha (o todo en «Editar en Vector»), se presentan a pantalla completa
(flechas, espacio, toque o deslizamiento; Esc sale) y se exportan a PDF, una página por lámina.

## Marcas guardadas, plantillas y elementos (ADR 0123–0125)

- **Marcas guardadas** (Marca → «Kit de marca»): guardar, usar en otro proyecto, actualizar y pasar por archivo `.estudio-marca`.
- **Plantillas de presentación** (Contenido → Presentaciones → «Desde plantilla») y **de video** (Video → Títulos).
- **Elementos** (Biblioteca → «Listos para usar»; también en el buscador).

## Documento multipágina (ADR 0051)

La pestaña **Documento** de Contenido arma textos largos y folletos con las mismas mesas y capas del proyecto:

- **Páginas**: cada página es una mesa; se agregan, duplican, reordenan y quitan desde el panel derecho. El PDF exporta todas (o solo la actual) en un solo archivo, con texto real.
- **Maestras**: una mesa marcada como maestra se dibuja detrás de las páginas. `{pagina}` y `{paginas}` en un texto de la maestra se sustituyen por el número y el total; el número inicial es configurable. Cada página puede usar otra maestra o ninguna.
- **Estilos de párrafo**: «Crear estilos básicos» los toma de la tipografía y los colores del kit de marca. Un texto vinculado cambia cuando cambia el estilo.
- **Tablas**: filas y columnas, encabezado, filas alternas y pegar datos desde una hoja de cálculo. La tabla se guarda como datos y se dibuja con capas agrupadas.
