/** Márgenes que el acomodo pide al «Ajustar» (tablet en vertical: píldoras y herramientas flotan sobre el lienzo). En el resto son cero. */
export function fitInset(el: Element) {
  const css = getComputedStyle(el);
  const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0;
  const box = { l: px("--fit-l"), t: px("--fit-t"), r: px("--fit-r"), b: px("--fit-b") };
  return { ...box, any: !!(box.l || box.t || box.r || box.b) };
}
