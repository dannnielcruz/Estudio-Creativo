/**
 * Cobertura para agentes (ADR 0080). Toda función del buscador declara cómo llega un agente a ella, o por qué no.
 * Si esta prueba falla es porque hay una función nueva sin declarar (o una que ya no existe): ponla en su lista.
 * Las secciones nuevas del documento las vigila `packages/commands/src/edit.test.ts`.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { allCommands as AllCommands } from "./registry";

const mem = new Map<string, string>();
vi.stubGlobal("document", { createElement: () => ({ getContext: () => null, style: {} }), documentElement: { dataset: {} }, addEventListener() {} });
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
vi.stubGlobal("window", { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: globalThis.localStorage });
vi.stubGlobal("navigator", { platform: "test", userAgent: "test" });

let allCommands: typeof AllCommands;
beforeAll(async () => {
  await import("./commands");
  ({ allCommands } = await import("./registry"));
});

/** Solo navegan o enseñan: no cambian el proyecto. */
const NAVIGATION = ["escuela.", "espacio.", "tema."];

const COVERAGE: Record<string, { how: string; ids: string }> = {
  datos: {
    how: "su resultado son datos del proyecto: el agente lo consigue con doc.set, doc.insert y doc.remove",
    ids: `archivo.inter-de-la-app archivo.ajustes herramienta.foto.text herramienta.foto.shape herramienta.vector.direct herramienta.vector.pen herramienta.vector.pencil herramienta.vector.artboard capa.objeto-inteligente capa.ajuste capa.mascara-alternar capa.mascara-eliminar capa.recorte capa.alfa capa.referencia capa.duplicar capa.eliminar capa.nueva color.cmyk imagen.girar-der imagen.girar-izq imagen.transformacion-libre imagen.transformar imagen.lienzo texto.enlazar contenido.documento ui.pizarra ui.estados motion.estados ui.smart-animate vector.malla-degradado video.secuencia video.invertir video.remapeo video.volumen-envolvente video.insertar video.marcador video.ecualizador video.mezcla video.recorte-bordes video.rotoscopia video.croma motion.recortar-trazo revelado.ajustes-locales revelado.local foto.agrupar-capas foto.desagrupar-capas foto.enderezar vector.motivos-relleno vector.degradado-conico vector.pincel-arte video.reducir-ruido video.compresor revelado.lente revelado.catalogo revelado.sincronizar vector.simbolo-crear vector.simbolo-actualizar carrusel.duplicar-lamina carrusel.texto carrusel.cruzar carrusel.maestra perfil.reel calendario.cola presentacion.nueva reel.formato reel.punch reel.transiciones video.mezclador video.capa-ajuste`,
  },
  comando: {
    how: "la app maqueta el resultado: deck.manual, deck.create y deck.addSlide",
    ids: `marca.manual`,
  },
  exportar: {
    how: "project_export saca el mismo resultado",
    ids: `exportar.png exportar.jpg`,
  },
  pixeles: {
    how: "pinta, filtra o selecciona píxeles: falta un comando que lo calcule",
    ids: `filtro.blur filtro.motionBlur filtro.sharpen filtro.noise filtro.pixelate filtro.invert filtro.grayscale filtro.posterize filtro.threshold filtro.emboss filtro.edges filtro.swirl filtro.wave filtro.vignette filtro.radialBlur filtro.minmax filtro.median seleccion.todo seleccion.ninguna seleccion.mascara-rapida seleccion.invertir seleccion.ampliar seleccion.contraer seleccion.guardar seleccion.canal-luz seleccion.canal-rojo seleccion.canal-verde seleccion.canal-azul seleccion.desde-capa seleccion.sujeto seleccion.rellenar-entorno seleccion.mover-contenido seleccion.refinar seleccion.suavizar herramienta.foto.marquee herramienta.foto.lasso herramienta.foto.polyLasso herramienta.foto.magLasso herramienta.foto.quickSelect herramienta.foto.wand herramienta.foto.brush herramienta.foto.eraser herramienta.foto.bgEraser herramienta.foto.magicEraser herramienta.foto.clone herramienta.foto.spot herramienta.foto.heal herramienta.foto.redeye herramienta.foto.smudge herramienta.foto.dodge herramienta.foto.blurBrush herramienta.foto.sharpenBrush herramienta.foto.patch herramienta.foto.patternStamp herramienta.foto.historyBrush herramienta.foto.sponge herramienta.foto.gradient herramienta.foto.bucket capa.mascara-mostrar capa.mascara-ocultar capa.mascara-seleccion capa.mascara-invertir capa.mascara-aplicar capa.quitar-fondo foto.color-selectivo foto.reemplazar-color foto.rellenar-patron foto.niveles imagen.voltear-h imagen.voltear-v imagen.sesgar imagen.recortar-perspectiva imagen.deformar imagen.marioneta imagen.licuar imagen.escalar2 imagen.escalar4`,
  },
  calculo: {
    how: "la app calcula el resultado (geometría o análisis): falta un comando propio",
    ids: `herramienta.foto.crop imagen.recortar-proporcion imagen.tamano capa.vectorizar capa.rasterizar capa.rasterizar-objeto herramienta.vector.builder herramienta.vector.livepaint vector.mezclar vector.desplazar vector.simplificar vector.tijeras vector.contorno-trazo vector.envoltura vector.pintura-interactiva capa.repetidor motion.forma-generativa video.seguimiento video.estabilizar video.congelar reel.subtitulos reel.golpes video.quitar-silencios video.vertical-auto video.recortar-persona`,
  },
  archivos: {
    how: "entra o sale un archivo de un formato que el agente todavía no maneja",
    ids: `archivo.importar-fuente archivo.abrir exportar.psd video.grabar-voz exportar.lote exportar.web exportar.tiff exportar.pdf presentacion.pdf capa.reemplazar-contenido ui.exportar-html ui.exportar-rive vector.exportar-pdf vector.importar-eps vector.exportar-eps video.exportar-audio reel.stickers carrusel.exportar perfil.importar perfil.exportar calendario.recordatorio calendario.paquete calendario.ics revelado.abrir-raw color.perfil-icc`,
  },
  nuevoProyecto: {
    how: "crea un proyecto: los agentes parten de uno existente",
    ids: `nuevo.ig-post nuevo.ig-square nuevo.story nuevo.yt-thumb nuevo.fb-cover nuevo.linkedin nuevo.x-post nuevo.web-desktop nuevo.web-hd nuevo.web-tablet nuevo.og nuevo.banner nuevo.iphone nuevo.android nuevo.ipad nuevo.icon nuevo.a4 nuevo.letter nuevo.card nuevo.poster nuevo.a3 nuevo.a5 nuevo.legal nuevo.tabloid nuevo.hd nuevo.uhd nuevo.vertical nuevo.hd720 nuevo.qhd nuevo.vsquare nuevo.v45`,
  },
  interfaz: {
    how: "no cambia el proyecto (vista, navegación, portapapeles, preferencias o historial de la persona)",
    ids: `app.inicio archivo.versiones archivo.guardar archivo.guardar-como archivo.propuesta edicion.deshacer edicion.rehacer edicion.copiar edicion.cortar edicion.pegar ajustes.preferencias herramienta.foto.move herramienta.foto.eyedropper herramienta.foto.ruler herramienta.foto.zoom herramienta.foto.hand foto.definir-patron foto.pinceles color.prueba-cmyk accion.grabar carrusel.vista-previa perfil.abrir calendario.abrir presentacion.presentar video.scopes video.entrada video.salida video.sin-rango video.salir-secuencia reel.guias vista.tema-oscuro interfaz.tamano-90 interfaz.tamano-100 interfaz.tamano-115 interfaz.tamano-130 interfaz.alto-contraste vista.enfoque vista.panel vista.reglas vista.iman-borde vista.cuadricula vista.reglas-vector vista.reglas-ui vista.reglas-motion vista.guias-ocultar-foto vista.guias-bloquear-foto vista.guias-ocultar-vector vista.guias-bloquear-vector vista.guias-ocultar-ui vista.guias-bloquear-ui vista.guias-ocultar-motion vista.guias-bloquear-motion`,
  },
  ia: {
    how: "usa IA externa o de pago: fuera hasta que la persona lo autorice",
    ids: `ia.crear ia.quitar-fondo ia.rellenar ia.expandir ia.variaciones seleccion.sujeto-ia`,
  },
  soloPersona: {
    how: "graba lo que hay en el equipo: solo lo inicia la persona, con el permiso del sistema; nunca un agente",
    ids: `video.grabar-pantalla`,
  },
  fueraDelProyecto: {
    how: "toca cuentas o bibliotecas de fuera del proyecto: fuera",
    ids: `calendario.cuentas archivo.biblioteca capa.guardar-biblioteca ui.biblioteca`,
  },
};

const declared = Object.values(COVERAGE).flatMap((c) => c.ids.split(/\s+/).filter(Boolean));

describe("cobertura para agentes", () => {
  it("cada función está declarada una sola vez", () => {
    expect(declared.filter((id, i) => declared.indexOf(id) !== i)).toEqual([]);
    const real = allCommands().map((c) => c.id).filter((id) => !NAVIGATION.some((p) => id.startsWith(p)));
    expect(real.filter((id) => !declared.includes(id))).toEqual([]);
    expect(declared.filter((id) => !real.includes(id))).toEqual([]);
  });
});
