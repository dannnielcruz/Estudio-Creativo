import { anchorPoint, visibleComments } from "@estudio/document";
import { useApp } from "../store";
import { useUi } from "../uiStore";
import { useVideo } from "../video/videoStore";
import { useMotion } from "../motion/motionStore";
import { anchorAt, sameSurface, timed, useReview } from "./reviewStore";

/** Un rectángulo del proyecto (en sus coordenadas) sobre el que se ponen las marcas. */
export interface SurfaceBox { x: number; y: number; width: number; height: number }

/**
 * Marcas de comentarios sobre un lienzo. El contenedor ya está transformado como el proyecto; aquí solo se ponen
 * en porcentaje. Solo se ven con el panel abierto, nunca se exportan.
 */
export function CommentSurface({ box, zoom, style, space }: { box: SurfaceBox; zoom: number; style?: React.CSSProperties; space: string }) {
  const open = useReview((s) => s.open), placing = useReview((s) => s.placing), selected = useReview((s) => s.selected), point = useReview((s) => s.point), filter = useReview((s) => s.filter);
  const doc = useApp((s) => s.doc);
  const videoTime = useVideo((s) => (space === "video" ? s.time : 0));
  const motionTime = useMotion((s) => (space === "motion" ? s.t : 0));
  useUi((s) => (space === "ui" ? s.sel : null));
  if (!open || !doc) return null;
  const now = space === "video" ? videoTime : motionTime;
  const pins = visibleComments(doc.review, filter).map((c, i) => ({ c, n: i + 1 })).filter(({ c }) =>
    sameSurface(c.anchor.space, space) && (c.anchor.time === undefined || !timed(space) || c.id === selected || Math.abs(c.anchor.time - now) < 1));
  const place = (p: { x: number; y: number }) => ({ left: `${((p.x - box.x) / box.width) * 100}%`, top: `${((p.y - box.y) / box.height) * 100}%`, transform: `scale(${1 / zoom})` });
  const draft = point && sameSurface(point.space, space) ? anchorPoint(point, doc.layers) : null;
  return (
    <div className={"cm-surface" + (placing ? " placing" : "")} style={style} data-testid="comment-surface" data-direct-touch={placing || undefined}
      onPointerDown={placing ? (e) => {
        e.preventDefault(); e.stopPropagation();
        const el = e.currentTarget;
        // offsetX/Y ya vienen en el sistema propio del elemento, aunque el lienzo esté girado o ampliado.
        useReview.setState({
          placing: false,
          point: anchorAt(box.x + (e.nativeEvent.offsetX / el.offsetWidth) * box.width, box.y + (e.nativeEvent.offsetY / el.offsetHeight) * box.height),
        });
      } : undefined}
      onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => placing && e.stopPropagation()}>
      {pins.map(({ c, n }) => {
        const p = anchorPoint(c.anchor, doc.layers);
        if (!p) return null;
        return (
          <button key={c.id} className={"cm-pin" + (c.id === selected ? " on" : "") + (c.resolved?.done ? " done" : "")} style={place(p)} data-testid="comment-pin" data-comment={c.id}
            title={`${c.author}: ${c.deleted ? "comentario borrado" : c.text}`} aria-label={`Comentario ${n} de ${c.author}`}
            onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); useReview.setState({ selected: c.id }); }}>
            <span>{n}</span>
          </button>
        );
      })}
      {draft && <span className="cm-pin draft" style={place(draft)} data-testid="comment-pin-draft"><span>+</span></span>}
    </div>
  );
}
