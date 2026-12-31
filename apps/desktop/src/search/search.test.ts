import { beforeAll, describe, expect, it, vi } from "vitest";
import type { allCommands as AllCommands } from "./registry";
import type { search as Search } from "./engine";

// El registro importa el store de la app, que toca el DOM al cargarse: un doble mínimo basta (la búsqueda es pura).
const mem = new Map<string, string>();
vi.stubGlobal("document", { createElement: () => ({ getContext: () => null, style: {} }), documentElement: { dataset: {} }, addEventListener() {} });
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
vi.stubGlobal("window", { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: globalThis.localStorage });
vi.stubGlobal("navigator", { platform: "test", userAgent: "test" });

let allCommands: typeof AllCommands, search: typeof Search;
beforeAll(async () => {
  await import("./commands");
  ({ allCommands } = await import("./registry"));
  ({ search } = await import("./engine"));
});

const top = (q: string, n = 3) => search(q, allCommands(), { limit: n }).map((h) => h.cmd.id);

describe("buscador inteligente", () => {
  it("los ids son únicos y todo comando tiene título", () => {
    const ids = allCommands().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(allCommands().every((c) => c.title.trim().length > 0)).toBe(true);
  });

  const cases: [string, string][] = [
    ["quitar fondo", "ia.quitar-fondo"],
    ["quiero aprender con un tutorial", "escuela.abrir"],
    ["grabar una macro", "accion.grabar"],
    ["guardar seleccion como canal", "seleccion.guardar"],
    ["quitar mancha de la piel", "herramienta.foto.spot"],
    ["ojo rojo", "herramienta.foto.redeye"],
    ["bajorrelieve", "filtro.emboss"],
    ["pantalla verde", "video.croma"],
    ["rotoscoping", "video.rotoscopia"],
    ["quitar silencios", "video.quitar-silencios"],
    ["jump cut", "video.quitar-silencios"],
    ["reencuadre automatico", "video.vertical-auto"],
    ["rotoscopia automatica", "video.recortar-persona"],
    ["offset path", "vector.desplazar"],
    ["poner bandera en el video", "video.marcador"],
    ["secuencia anidada", "video.secuencia"],
    ["precomposicion", "video.secuencia"],
    ["quitar fondo", "capa.quitar-fondo"],
    ["png sin fondo", "capa.quitar-fondo"],
    ["quitar ruido de fondo del audio", "video.reducir-ruido"],
    ["trazado a seleccion", "seleccion.desde-capa"],
    ["relacion de aspecto", "imagen.recortar-proporcion"],
    ["seguir un punto en el video", "video.seguimiento"],
    ["motion tracking", "video.seguimiento"],
    ["grabar mi voz", "video.grabar-voz"],
    ["grabar la pantalla", "video.grabar-pantalla"],
    ["screencast", "video.grabar-pantalla"],
    ["mezclador de audio", "video.mezclador"],
    ["capa de ajuste en video", "video.capa-ajuste"],
    ["exportar a photoshop", "exportar.psd"],
    ["restaurar una version anterior", "archivo.versiones"],
    ["espirografo", "motion.forma-generativa"],
    ["formas generativas", "motion.forma-generativa"],
    ["dehaze", "revelado.local"],
    ["estirar la imagen", "imagen.transformacion-libre"],
    ["free transform", "imagen.transformacion-libre"],
    ["erosionar lineas", "filtro.minmax"],
    ["subir los graves del audio", "video.ecualizador"],
    ["parejar el volumen de la voz", "video.compresor"],
    ["dibujar a mano alzada", "herramienta.vector.pencil"],
    ["meter varias capas en una carpeta", "foto.agrupar-capas"],
    ["foto con el horizonte torcido", "foto.enderezar"],
    ["bloquear guias", "vista.guias-bloquear-foto"],
    ["relleno con lunares", "vector.motivos-relleno"],
    ["gradiente de rueda de color", "vector.degradado-conico"],
    ["abrir una foto raw de mi camara", "revelado.abrir-raw"],
    ["corregir distorsion de la lente", "revelado.lente"],
    ["dar estrellas a mis fotos", "revelado.catalogo"],
    ["aplicar los mismos ajustes a varias fotos", "revelado.sincronizar"],
    ["video temblado de camara en mano", "video.estabilizar"],
    ["simbolo reutilizable con instancias", "vector.simbolo-crear"],
    ["shape builder unir intersecciones", "herramienta.vector.builder"],
    ["pintar recintos entre lineas", "vector.pintura-interactiva"],
    ["deformar en bandera con envoltura", "vector.envoltura"],
    ["gradient mesh", "vector.malla-degradado"],
    ["marioneta", "imagen.marioneta"],
    ["lienzo infinito", "ui.pizarra"],
    ["componentes interactivos", "ui.estados"],
    ["rive", "motion.estados"],
    ["texto enlazado", "texto.enlazar"],
    ["puppet warp", "imagen.marioneta"],
    ["abrir un archivo postscript", "vector.importar-eps"],
    ["medir distancia y angulo", "herramienta.foto.ruler"],
    ["dividir figuras superpuestas y borrar partes", "herramienta.vector.builder"],
    ["pincel con estabilizador para lineas limpias", "foto.pinceles"],
    ["folleto con paginas maestras y tablas", "contenido.documento"],
    ["deslizar para ver el carrusel", "carrusel.vista-previa"],
    ["planear la cuadricula de mi cuenta", "perfil.abrir"],
    ["portada de reel recorte", "perfil.reel"],
    ["programar mis publicaciones por fecha", "calendario.abrir"],
    ["que me avise para publicar", "calendario.recordatorio"],
    ["hacer diapositivas para un cliente", "presentacion.nueva"],
    ["guia de marca en pdf", "marca.manual"],
    ["plantillas de presentacion para un pitch", "presentacion.plantillas"],
    ["guardar varias marcas de clientes", "marca.guardadas"],
    ["flechas e insignias", "archivo.elementos"],
    ["pasar diapositivas a pantalla completa", "presentacion.presentar"],
    ["subtitulos que se iluminan palabra por palabra", "reel.subtitulos"],
    ["cortar al ritmo de la musica", "reel.golpes"],
    ["pie de foto y hashtags", "carrusel.texto"],
    ["elemento continuo entre diapositivas", "carrusel.cruzar"],
    ["descargar diapositivas numeradas en zip", "carrusel.exportar"],
    ["exportar sitio web estatico responsive", "ui.exportar-html"],
    ["exportar rive del prototipo", "ui.exportar-rive"],
    ["importar lottie", "motion.importar-lottie"],
    ["huesos cinematica inversa", "motion.huesos"],
    ["exportar a react componentes", "ui.exportar-react"],
    ["compartir componentes entre proyectos", "ui.biblioteca"],
    ["smart animate entre pantallas", "ui.smart-animate"],
    ["oscurecer solo el cielo", "revelado.ajustes-locales"],
    ["cambiar el texto del boton en cada instancia", "tema.ui.propiedades"],
    ["hacer transparente el fondo", "ia.quitar-fondo"],
    ["recortar persona", "ia.quitar-fondo"],
    ["remove background", "ia.quitar-fondo"],
    ["content aware", "ia.rellenar"],
    ["liquify", "herramienta.foto.smudge"],
    ["desenfocar", "filtro.blur"],
    ["difuminar", "filtro.blur"],
    ["blure", "filtro.blur"],
    ["foto borrosa", "filtro.sharpen"],
    ["blanco y negro", "filtro.grayscale"],
    ["grayscale", "filtro.grayscale"],
    ["pinzel", "herramienta.foto.brush"],
    ["curvas bezier", "herramienta.vector.pen"],
    ["modo oscuro", "vista.tema-oscuro"],
    ["dark mode", "vista.tema-oscuro"],
    ["post instagram", "nuevo.ig-post"],
    ["premiere", "espacio.video"],
    ["figma", "espacio.ui"],
    ["lightroom", "espacio.revelado"],
    ["after effects", "espacio.motion"],
    ["illustrator", "espacio.vector"],
    ["camara lenta", "tema.video.velocidad"],
    ["exportar jpg", "exportar.jpg"],
    ["exportar webp calidad", "exportar.web"],
    ["espejo", "imagen.voltear-h"],
    ["imprenta cmyk", "color.cmyk"],
    ["capa de ajuste", "capa.ajuste"],
    ["ajustes del proyecto", "archivo.ajustes"],
    ["hacer mas grande la foto", "imagen.escalar2"],
    ["borrar objeto de la foto", "ia.rellenar"],
    ["foto muy oscura", "capa.ajuste"],
    ["visto bueno", "comentarios.ver"],
    ["carpetas por cliente", "proyectos.ver"],
    ["etiquetar", "proyectos.organizar"],
  ];
  for (const [q, id] of cases) {
    it(`«${q}» → ${id}`, () => { expect(top(q, 3)).toContain(id); });
  }

  it("una consulta sin sentido no devuelve resultados", () => { expect(top("xqzvwk jjjj")).toEqual([]); });
  it("sin acentos ni mayúsculas", () => { expect(top("DESENFOQUE gaussiano", 1)).toEqual(["filtro.blur"]); });
});
