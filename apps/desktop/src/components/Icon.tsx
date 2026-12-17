const P: Record<string, string> = {
  image: "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9.5a1 1 0 1 0 .01 0",
  pen: "M4 20l4-1 11-11-3-3L5 16z M14 7l3 3",
  sliders: "M5 6h14 M5 12h14 M5 18h14 M9 4v4 M15 10v4 M8 16v4",
  film: "M4 5h16v14H4z M8 5v14 M16 5v14 M4 9h4 M16 9h4 M4 15h4 M16 15h4",
  play: "M8 5l11 7-11 7z",
  layout: "M4 5h16v14H4z M4 10h16 M10 10v9",
  palette: "M12 4a8 8 0 1 0 0 16c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3c0-4-4-9-8-9z M8 11h.01 M11 8h.01 M15 9h.01",
  move: "M12 3v18 M3 12h18 M12 3l-3 3 M12 3l3 3 M12 21l-3-3 M12 21l3-3 M3 12l3-3 M3 12l3 3 M21 12l-3-3 M21 12l-3 3",
  marquee: "M5 5h4 M15 5h4 M5 19h4 M15 19h4 M5 5v4 M5 15v4 M19 5v4 M19 15v4",
  brush: "M18 4l2 2-9 9-3 1 1-3z M7 16c-2 0-3 1-3 4 3 0 4-1 4-3",
  eraser: "M4 16l9-9 6 6-6 6H8z M9 11l6 6 M13 19h7",
  text: "M5 6V4h14v2 M12 4v16 M9 20h6",
  shape: "M4 4h9v9H4z M13 11a5 5 0 1 0 .01 0",
  crop: "M7 3v14h14 M3 7h14v14",
  zoom: "M11 4a7 7 0 1 0 .01 0 M16 16l5 5 M8 11h6 M11 8v6",
  hand: "M8 12V6a1.5 1.5 0 0 1 3 0v5 M11 11V4.5a1.5 1.5 0 0 1 3 0V11 M14 11V6a1.5 1.5 0 0 1 3 0v8c0 4-2 6-5 6-3 0-4-2-6-5l-1-2a1.5 1.5 0 0 1 2.5-1.5L8 14",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 .01 0",
  eyeOff: "M3 3l18 18 M10 6.2A9 9 0 0 1 12 5c6 0 10 7 10 7a15 15 0 0 1-3 3.6 M6.3 6.4A15 15 0 0 0 2 12s4 7 10 7a9 9 0 0 0 4-1",
  lock: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3",
  plus: "M12 5v14 M5 12h14",
  trash: "M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13",
  copy: "M8 8h11v12H8z M5 16V4h11",
  up: "M12 19V5 M6 11l6-6 6 6",
  down: "M12 5v14 M6 13l6 6 6-6",
  undo: "M9 8L4 13l5 5 M4 13h10a6 6 0 0 1 6 6",
  redo: "M15 8l5 5-5 5 M20 13H10a6 6 0 0 0-6 6",
  home: "M4 11l8-7 8 7 M6 10v10h12V10",
  save: "M5 4h12l3 3v13H5z M8 4v6h8V4 M8 20v-6h8v6",
  open: "M3 7h6l2 2h10v10H3z",
  download: "M12 4v11 M7 11l5 5 5-5 M5 20h14",
  sun: "M12 8a4 4 0 1 0 .01 0 M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
  moon: "M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z",
  check: "M5 12l5 5 9-10",
  x: "M6 6l12 12 M18 6L6 18",
  swap: "M7 4L3 8l4 4 M3 8h14 M17 20l4-4-4-4 M21 16H7",
  upload: "M12 16V5 M7 9l5-5 5 5 M5 20h14",
  cloud: "M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z",
  sparkle: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z",
};

export function Icon({ name, size = 20, stroke = 1.8 }: { name: string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(P[name] ?? "").split(" M").map((d, i) => <path key={i} d={(i ? "M" : "") + d} />)}
    </svg>
  );
}
