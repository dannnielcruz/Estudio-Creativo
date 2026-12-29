import { Icon } from "../Icon";

const P: Record<string, string> = {
  frame: "M7 3v18 M17 3v18 M3 7h18 M3 17h18",
  rect: "M4 6h16v12H4z",
  ellipse: "M12 5a8 7 0 1 0 .01 0",
  line: "M5 19L19 5",
  arrow: "M5 19L19 5 M10 5h9v9",
  polygon: "M12 4l9 15H3z",
  star: "M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.6-3.2-5.6 3.2 1.3-6.2L3 9.5l6.3-.7z",
  type: "M5 6V4h14v2 M12 4v16 M9 20h6",
  component: "M12 3l3 3-3 3-3-3z M6 9l3 3-3 3-3-3z M18 9l3 3-3 3-3-3z M12 15l3 3-3 3-3-3z",
  instance: "M12 4l8 8-8 8-8-8z",
  image: "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9.5a1 1 0 1 0 .01 0",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  code: "M8 8l-5 4 5 4 M16 8l5 4-5 4 M14 5l-4 14",
  ruler: "M3 16L16 3l5 5L8 21z M7 12l2 2 M10 9l2 2 M13 6l2 2",
  cursor: "M5 3l13 8-6 1.5L9.5 19z",
  playBtn: "M8 5l11 7-11 7z",
  autolayout: "M4 4h16v16H4z M8 9v6 M12 9v6 M16 9v6",
  row: "M4 12h16 M8 8l-4 4 4 4 M16 8l4 4-4 4",
  column: "M12 4v16 M8 8l4-4 4 4 M8 16l4 4 4-4",
  dir: "M4 7h16 M4 12h16 M4 17h16",
  eyeOn: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 .01 0",
  eyeOff: "M3 3l18 18 M10 6.2A9 9 0 0 1 12 5c6 0 10 7 10 7a15 15 0 0 1-3 3.6 M6.3 6.4A15 15 0 0 0 2 12s4 7 10 7a9 9 0 0 0 4-1",
  lock: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3",
  unlock: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 7.5-2",
  chevron: "m9 6 6 6-6 6",
  swatch: "M12 3a9 9 0 1 0 0 18c2 0 2-2 1-3s0-3 2-3h3a3 3 0 0 0 3-3c0-5-4-9-9-9z",
  grid: "M4 4h16v16H4z M4 9.5h16 M4 14.5h16 M9.5 4v16 M14.5 4v16",
  page: "M6 3h9l4 4v14H6z M14 3v5h5",
  device: "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M11 18h2",
  copy: "M8 8h11v12H8z M5 16V4h11",
  detach: "M4 4l16 16 M9 15l-3 3a3 3 0 0 1-4-4l3-3 M15 9l3-3a3 3 0 0 1 4 4l-3 3",
  variant: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M15 14l2 2 3-3",
  back: "M9 8L4 13l5 5 M4 13h10a6 6 0 0 1 6 6",
  restart: "M4 12a8 8 0 1 1 3 6.2 M4 20v-4h4",
  fit: "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  trash: "M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13",
  x: "M6 6l12 12 M18 6L6 18",
};

export function UiIcon({ name, size = 18 }: { name: string; size?: number }) {
  if (!P[name]) return <Icon name={name} size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name].split(" M").map((d, i) => <path key={i} d={(i ? "M" : "") + d} />)}
    </svg>
  );
}
