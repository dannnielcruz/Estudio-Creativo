import type { VTransitionType } from "@estudio/document";

export const TRANSITIONS: { id: VTransitionType; name: string; desc: string }[] = [
  { id: "dissolve", name: "Disolvencia cruzada", desc: "Un clip se funde con el otro; el audio cruza suavemente." },
  { id: "wipe", name: "Barrido", desc: "El clip nuevo aparece de izquierda a derecha." },
  { id: "slide", name: "Deslizar", desc: "El clip nuevo entra desde la derecha." },
  { id: "zoom", name: "Empuje", desc: "El clip nuevo llega grande y se asienta." },
  { id: "flash", name: "Destello", desc: "Un golpe de luz tapa el cambio." },
  { id: "giro", name: "Remolino", desc: "El clip nuevo entra girando." },
  { id: "cortina", name: "Cortina", desc: "Se abre desde el centro hacia los lados." },
  { id: "iris", name: "Iris", desc: "Se abre en círculo desde el centro." },
];
