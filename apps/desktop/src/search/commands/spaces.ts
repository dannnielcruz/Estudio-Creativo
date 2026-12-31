import { defineCommands } from "../registry";
import { goSpace } from "./general";
import { useVideo } from "../../video/videoStore";

/**
 * Funciones de los espacios que no tienen un comando propio (todavía): se llega al espacio correcto buscándolas.
 * Cuando una función gane un comando directo, quítala de aquí y regístrala con `defineCommands` donde corresponda.
 */
const topics: { id: string; title: string; hint: string; space: Parameters<typeof goSpace>[0]; keywords: string }[] = [
  { id: "video.cortar", title: "Cortar y recortar clips", hint: "Edición de video", space: "video", keywords: "split dividir trim recortar clip video cuchilla premiere final cut" },
  { id: "video.transiciones", title: "Transiciones de video", hint: "Disolvencia y fundidos entre clips", space: "video", keywords: "transition dissolve fade fundido disolvencia corte suave" },
  { id: "video.velocidad", title: "Velocidad del clip", hint: "Cámara lenta o acelerar", space: "video", keywords: "speed slow motion camara lenta rapido acelerar ralentizar retime" },
  { id: "video.guion", title: "Guion y voz", hint: "Frases, voz por frase y música bajo la voz", space: "video", keywords: "guion voz narracion locucion voice over ducking bajar musica consentimiento reel tiktok" },
  { id: "video.subtitulos", title: "Subtítulos", hint: "Automáticos, a mano o desde un .srt", space: "video", keywords: "subtitles captions srt texto en pantalla letras dialogo subtitular transcribir transcripcion automaticos voz a texto" },
  { id: "video.lut", title: "Color y LUT del video", hint: "Corrección de color de clips", space: "video", keywords: "lut grading etalonaje look color grade cinematico filtro de color" },
  { id: "video.exportar", title: "Exportar video (MP4 / WebM)", space: "video", hint: "Renderiza tu edición", keywords: "render export mp4 webm sacar video final" },
  { id: "motion.keyframes", title: "Animar con fotogramas clave", hint: "Keyframes y curvas de suavizado", space: "motion", keywords: "keyframes animar easing curvas suavizado after effects movimiento propiedades" },
  { id: "motion.mates", title: "Mates y máscaras de pista", hint: "Recortar una capa con otra", space: "motion", keywords: "track matte mate mascara alpha luma recorte animado" },
  { id: "motion.exportar", title: "Exportar animación (Lottie, Rive, GIF, APNG, MP4)", space: "motion", hint: "Formatos de animación", keywords: "export lottie rive riv maquina de estados interactiva gif apng mp4 webm animacion web" },
  { id: "ui.autolayout", title: "Auto layout", hint: "Capas que se acomodan solas", space: "ui", keywords: "auto layout figma flex flexbox espaciado alineacion automatica wrap restricciones constraints" },
  { id: "ui.componentes", title: "Componentes y variantes", hint: "Reutiliza elementos de diseño", space: "ui", keywords: "components instances variants simbolos reutilizar botones sistema de diseno design system overrides" },
  { id: "ui.propiedades", title: "Propiedades de componente", hint: "Mostrar/ocultar, texto e intercambio por instancia", space: "ui", keywords: "component properties boolean text instance swap props exponer propiedad cambiar texto del boton ocultar icono intercambiar icono slot" },
  { id: "ui.prototipo", title: "Prototipo interactivo", hint: "Enlaza pantallas y reprodúcelo", space: "ui", keywords: "prototype interacciones flujos clic navegacion reproducir presentar" },
  { id: "ui.css", title: "Inspeccionar CSS", hint: "Código de los elementos", space: "ui", keywords: "css inspect codigo desarrollador handoff dev mode estilos copiar codigo" },
  { id: "ui.modos", title: "Modos de color (claro/oscuro) en UI", space: "ui", hint: "Variables con varios modos", keywords: "variables modes tema oscuro claro tokens" },
  { id: "marca.paleta", title: "Crear paleta de colores", hint: "Armonías y colores de marca", space: "marca", keywords: "palette generar paleta armonia complementarios colores combinar swatches coolors" },
  { id: "marca.kit", title: "Kit de marca", hint: "Logo, colores y tipografías", space: "marca", keywords: "brand kit identidad logos fuentes guia de estilo" },
  { id: "contenido.redes", title: "Publicaciones para redes sociales", space: "contenido", hint: "Posts, historias y carruseles", keywords: "instagram tiktok facebook linkedin stories carrusel post plantilla marketing" },
  { id: "contenido.iconos", title: "Ícono de app", space: "contenido", hint: "Ícono en todos los tamaños", keywords: "app icon icono ios android todos los tamanos exportar iconos" },
  { id: "revelado.ajustes", title: "Revelar foto: luz y color", space: "revelado", hint: "Exposición, curvas, balance de blancos", keywords: "develop lightroom exposicion contraste altas luces sombras temperatura tinte vibrance curvas hsl preajustes presets corregir foto oscura" },
  { id: "vector.booleanos", title: "Operaciones booleanas de formas", space: "vector", hint: "Unir, restar, intersectar", keywords: "boolean union subtract intersect exclude pathfinder unir restar combinar formas" },
  { id: "vector.texto-trazado", title: "Texto sobre un trazado", space: "vector", hint: "Texto que sigue una curva", keywords: "text on path texto curvo texto en curva circular" },
  { id: "vector.efectos", title: "Efectos de vector (sombra, desenfoque)", space: "vector", hint: "Efectos en objetos vectoriales", keywords: "effects drop shadow sombra blur glow resplandor" },
];

defineCommands(topics.map((t) => ({
  id: `tema.${t.id}`, title: t.title, hint: t.hint + " · te lleva al espacio", group: "Espacio" as const, space: t.space, keywords: t.keywords, run: () => { goSpace(t.space); if (t.id === "video.subtitulos") useVideo.getState().set({ panel: "subs" }); if (t.id === "video.guion") useVideo.getState().set({ panel: "voice" }); },
})));
