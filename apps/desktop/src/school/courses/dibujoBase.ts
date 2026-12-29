import { setFont } from "../../canvasFont";
import { addLayer, newRasterLayer, type StudioDocument } from "@estudio/document";
import type { Step, Theory } from "../types";
import { strokes } from "../checks";
import { withPicture } from "../practice";
import { createCanvas } from "../../render";

/** Ayudantes de la ruta de Dibujo: papel de práctica con guías y pasos de trazos. */

type Draw = (x: CanvasRenderingContext2D, w: number, h: number) => void;

/** Lienzo de práctica: una capa «Guía» tenue y encima una capa «Dibujo» vacía, ya elegida. */
export const practice =
  (guide?: Draw) =>
  (doc: StudioDocument): StudioDocument => {
    let out = doc;
    if (guide) {
      const c = createCanvas(doc.width, doc.height);
      const x = c.getContext("2d")!;
      x.strokeStyle = "rgba(124,92,255,.45)";
      x.fillStyle = "rgba(124,92,255,.45)";
      x.lineWidth = 3;
      x.lineCap = "round";
      setFont(x, "22px sans-serif");
      guide(x, doc.width, doc.height);
      out = withPicture(out, "Guía (no la pintes)", c);
    }
    return addLayer(out, newRasterLayer(out, "Dibujo", null, { width: doc.width, height: doc.height }), null);
  };

export const paper = (name: string) => ({ name: `Dibujo: ${name}`, width: 1200, height: 800, background: "#ffffff" });

export const draw = (id: string, say: string, n: number, hint: string, why?: string): Step => ({
  id,
  say,
  why,
  hint: `${hint} Si algo sale mal: deshacer (Ctrl/⌘ Z) y repite.`,
  touch: `${hint} Toque con dos dedos para deshacer.`,
  done: strokes(n),
});

/** Autoevaluación al final: el alumno compara con criterios concretos. */
export const review = (criteria: string): Step => ({
  id: "review",
  say: `Revisa tu dibujo: ${criteria}`,
  hint: "No busques que sea perfecto. Elige una sola cosa para mejorar en la próxima repetición.",
  manual: true,
  done: () => false,
});

export const t = (title: string, body: string[], extra: Partial<Theory> = {}): Theory => ({ title, body, ...extra });
