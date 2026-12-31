import { CommentSurface } from "./CommentSurface";
import { currentSpace } from "./reviewStore";
import "./review.css";

/** Lienzo con margen: también se puede señalar lo que queda justo fuera del proyecto. */
export function CanvasComments({ width, height, zoom, space }: { width: number; height: number; zoom: number; space?: string }) {
  const m = Math.round(Math.max(width, height) / 2);
  const box = { x: -m, y: -m, width: width + 2 * m, height: height + 2 * m };
  return <CommentSurface box={box} zoom={zoom} space={space ?? currentSpace()} style={{ left: box.x, top: box.y, width: box.width, height: box.height }} />;
}

/** UI / Web: su lienzo no tiene bordes, así que la superficie cubre una zona grande alrededor del origen. */
export function BoardComments({ zoom }: { zoom: number }) {
  const box = { x: -20000, y: -20000, width: 40000, height: 40000 };
  return <CommentSurface box={box} zoom={zoom} space="ui" style={{ left: box.x, top: box.y, width: box.width, height: box.height }} />;
}

/** Video: la superficie es el propio fotograma. */
export function FrameComments({ width, height, zoom }: { width: number; height: number; zoom: number }) {
  return <CommentSurface box={{ x: 0, y: 0, width, height }} zoom={zoom} space="video" />;
}
