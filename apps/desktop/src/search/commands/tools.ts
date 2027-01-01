import { useApp, type ToolId } from "../../store";
import { TOOLS } from "../../components/Toolbar";
import { VECTOR_TOOLS } from "../../components/VectorToolbar";
import { defineCommands } from "../registry";
import type { Command } from "../types";
import { inSpace } from "../../workspaces";

/** Palabras extra por herramienta (nombres de Photoshop/Illustrator/Figma, usos habituales). */
const WORDS: Partial<Record<ToolId, string>> = {
  move: "mover move arrastrar seleccion reubicar posicion trasladar mover capa",
  marquee: "rectangulo elipse marquee caja seleccionar area recuadro",
  lasso: "lasso lazo seleccionar a mano alzada contorno libre recortar persona silueta",
  polyLasso: "polygonal lasso lazo poligonal puntos rectos seleccionar edificio caja contorno recto",
  magLasso: "magnetic lasso lazo magnetico pegarse al borde contorno automatico seleccionar silueta persona recortar iman",
  quickSelect: "quick selection seleccion rapida pintar para seleccionar sujeto bordes automatica",
  blurBrush: "blur desenfocar difuminar suavizar pincel de desenfoque piel",
  sharpenBrush: "sharpen enfocar nitidez afilar pincel de enfoque ojos",
  patch: "patch tool parche zona reparar textura",
  patternStamp: "pattern stamp sello de patron mosaico pintar textura repetida",
  historyBrush: "history brush pincel de historial volver atras restaurar parte version anterior",
  sponge: "sponge esponja saturar desaturar quitar color subir color",
  wand: "gama de colores color range seleccionar por color magic wand varita seleccionar por color quitar fondo fondo uniforme recortar persona seleccion automatica",
  brush: "pincel brush pintar dibujar brocha pintar a mano",
  bgEraser: "borrador de fondo background eraser quitar fondo recortar bordes pelo desaparecer color goma",
  magicEraser: "borrador magico magic eraser quitar fondo un clic borrar color similar recortar cielo fondo uniforme transparente",
  eraser: "borrador goma eraser borrar quitar pintura",
  clone: "clone stamp sello clonar retocar reparar tapar imperfecciones manchas parche heal healing spot content aware duplicar zona quitar objeto",
  spot: "curacion puntual spot healing quitar mancha grano acne imperfeccion lunar polvo sensor retocar piel un clic borrar punto",
  heal: "pincel corrector healing brush reparar mezclar textura retocar arruga cicatriz quitar objeto pequeno parche patch",
  redeye: "ojos rojos red eye flash pupilas corregir ojo rojo retrato",
  smudge: "dedo smudge difuminar manchar mezclar untar liquify licuar deformar empujar pixeles warp",
  dodge: "dodge burn esquivar quemar aclarar oscurecer zonas luces sombras",
  gradient: "degradado gradient fundido transicion de color gradiente",
  bucket: "bote de pintura paint bucket rellenar relleno fill color plano",
  eyedropper: "cuentagotas pipeta eyedropper tomar color muestra copiar color",
  text: "texto text escribir letras tipografia fuente titulo",
  shape: "formas shape rectangulo circulo elipse linea estrella poligono figura geometrica",
  crop: "recortar crop encuadrar cortar imagen reencuadrar",
  zoom: "zoom lupa acercar alejar ampliar",
  hand: "mano hand pan desplazar mover vista navegar",
  pen: "pluma pen bezier curvas trazado path dibujar contornos nodos",
  builder: "constructor de formas shape builder unir intersecciones regiones recortar partes borrar region combinar figuras superpuestas dividir formas pathfinder illustrator affinity shape builder tool",
  ruler: "regla ruler medir distancia angulo medida medicion measure tool longitud pixeles cuanto mide",
  pencil: "lapiz dibujo libre a mano alzada pencil freehand curvas dibujar con el raton blob brush garabato trazo libre",
  width: "anchura ancho variable grosor del trazo width tool afinar engrosar punta perfil caligrafia",
  direct: "seleccion directa direct selection editar nodos puntos de ancla anchor",
  artboard: "mesa de trabajo artboard frame pagina lienzo",
};

const mk = (space: "foto" | "vector", t: { id: ToolId; icon: string; label: string; key: string }): Command => ({
  id: `herramienta.${space}.${t.id}`, title: t.label, hint: `Herramienta de ${space === "foto" ? "Foto" : "Vector"}`, group: "Herramienta", space, needsDoc: true, icon: t.icon, shortcut: t.key,
  keywords: `herramienta tool ${WORDS[t.id] ?? ""}`,
  run: () => { const s = useApp.getState(); if (!inSpace(s.workspace, space)) s.switchWorkspace(space); useApp.getState().setTool(t.id); },
});

defineCommands([
  ...TOOLS.map((t) => mk("foto", t)),
  ...VECTOR_TOOLS.filter((t) => !TOOLS.some((x) => x.id === t.id)).map((t) => mk("vector", t)),
]);
