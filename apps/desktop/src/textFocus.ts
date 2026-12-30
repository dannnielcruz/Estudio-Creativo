/** Superficies donde se seleccionan letras para darles estilo. */
const SURFACE = "[data-testid=text-canvas-input],.styled-textarea textarea,.ui-text-editor";

/** Controles que forman parte de la escritura: usarlos no la cierra ni suelta las letras elegidas. */
export const TEXT_CONTROLS = "[data-text-style],[data-color-control],.color-window,.color-dropper";

export const writingText = () => !!document.activeElement?.matches(SURFACE);

/**
 * Para `onMouseDown` de botones de color: el foco se queda en el texto. Hace falta en cada botón porque en Mac
 * (WebKit) los botones no toman el foco y el cuadro lo perdería sin saber adónde fue.
 */
export function holdTextFocus(e: { target: EventTarget; preventDefault(): void }) {
  if (writingText() && !(e.target as Element).closest("input,select,textarea")) e.preventDefault();
}
