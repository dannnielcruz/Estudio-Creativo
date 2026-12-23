/** «¿Qué quieres lograr?»: cada meta lleva a una ruta y a una primera lección según la experiencia. */
export interface Goal {
  id: string;
  label: string;
  track: string;
  /** Lección de arranque si empiezas de cero o si ya practicas. */
  start: string;
  advanced: string;
}

export const GOALS: Goal[] = [
  { id: "dibujar", label: "Dibujar lo que imagino", track: "dibujo", start: "dib-trazo", advanced: "dib-solidos" },
  { id: "fotos", label: "Tomar y editar mejores fotos", track: "foto", start: "fot-exposicion", advanced: "rev-catalogo" },
  { id: "video", label: "Hacer videos y animaciones", track: "video", start: "video-cortes", advanced: "video-color" },
  { id: "web", label: "Diseñar sitios, apps y marcas", track: "diseno", start: "teoria-composicion", advanced: "ui-pantalla" },
  { id: "app", label: "Aprender a usar la app", track: "inicio", start: "espacios", advanced: "atajos-modos" },
];
