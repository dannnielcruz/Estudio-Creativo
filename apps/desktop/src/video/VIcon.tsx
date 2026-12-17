import { Icon } from "../components/Icon";

/** Íconos propios del espacio de Video; si no existe aquí, cae a los íconos compartidos. */
const V: Record<string, string> = {
  pause: "M8 5v14 M16 5v14",
  playFill: "M8 5l11 7-11 7z",
  skipStart: "M6 5v14 M18 5l-9 7 9 7z",
  skipEnd: "M18 5v14 M6 5l9 7-9 7z",
  stepBack: "M15 5l-8 7 8 7z",
  stepFwd: "M9 5l8 7-8 7z",
  scissors: "M6 6a2.5 2.5 0 1 0 .01 0 M6 18a2.5 2.5 0 1 0 .01 0 M8 7.5L20 18 M8 16.5L20 6",
  razor: "M5 19L19 5 M9 5l10 10 M4 15l5 5",
  magnet: "M6 4v8a6 6 0 0 0 12 0V4 M6 8h4 M14 8h4",
  volume: "M4 9v6h4l5 4V5L8 9z M16 9a4 4 0 0 1 0 6 M18.5 6.5a8 8 0 0 1 0 11",
  mute: "M4 9v6h4l5 4V5L8 9z M17 9l5 6 M22 9l-5 6",
  music: "M9 18V6l10-2v12 M9 18a2.5 2.5 0 1 1-.01 0 M19 16a2.5 2.5 0 1 1-.01 0",
  title: "M5 6V4h14v2 M12 4v16 M9 20h6",
  ripple: "M4 6h6v12H4z M14 6h6v12h-6z M11 12h2",
  fit: "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5",
  zoomIn: "M11 4a7 7 0 1 0 .01 0 M16 16l5 5 M8 11h6 M11 8v6",
  zoomOut: "M11 4a7 7 0 1 0 .01 0 M16 16l5 5 M8 11h6",
  cursor: "M5 3l13 8-6 1.5L9.5 19z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  dissolve: "M4 5h9v14H4z M11 5h9v14h-9z",
  wipe: "M4 5h16v14H4z M12 5v14 M4 9h8 M4 14h8",
  slide: "M4 5h10v14H4z M14 5h6v14h-6z M16 12h2",
};

export function VIcon({ name, size = 18, stroke = 1.8 }: { name: string; size?: number; stroke?: number }) {
  const d = V[name];
  if (!d) return <Icon name={name} size={size} stroke={stroke} />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.split(" M").map((p, i) => <path key={i} d={(i ? "M" : "") + p} />)}
    </svg>
  );
}
