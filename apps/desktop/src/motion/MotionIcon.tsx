const P: Record<string, string> = {
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14 M16 5v14",
  toStart: "M6 5v14 M19 5l-10 7 10 7z",
  toEnd: "M18 5v14 M5 5l10 7-10 7z",
  stepBack: "M15 5l-8 7 8 7z",
  stepFwd: "M9 5l8 7-8 7z",
  stopwatch: "M12 8v5l3 2 M9 3h6 M12 6a7.5 7.5 0 1 0 .01 0",
  chevron: "M9 6l6 6-6 6",
  loop: "M17 3l3 3-3 3 M4 11V9a3 3 0 0 1 3-3h13 M7 21l-3-3 3-3 M20 13v2a3 3 0 0 1-3 3H4",
  onion: "M12 3c3 3 5 6 5 9a5 5 0 0 1-10 0c0-3 2-6 5-9z M12 3v18",
  plus: "M12 5v14 M5 12h14",
  trash: "M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13",
  copy: "M8 8h11v12H8z M5 16V4h11",
  download: "M12 4v11 M7 11l5 5 5-5 M5 20h14",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 .01 0",
  eyeOff: "M3 3l18 18 M10 6.2A9 9 0 0 1 12 5c6 0 10 7 10 7a15 15 0 0 1-3 3.6 M6.3 6.4A15 15 0 0 0 2 12s4 7 10 7a9 9 0 0 0 4-1",
  curve: "M3 20C9 20 8 4 21 4",
  list: "M4 6h16 M4 12h16 M4 18h16",
  text: "M5 6V4h14v2 M12 4v16 M9 20h6",
  square: "M5 5h14v14H5z",
  circle: "M12 4a8 8 0 1 0 .01 0",
  image: "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9.5a1 1 0 1 0 .01 0",
  minus: "M5 12h14",
  fit: "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5",
  wand: "M5 19L17 7 M15 5l4 4 M6 5v3 M4.5 6.5h3 M18 15v3 M16.5 16.5h3",
};

export function MI({ name, size = 16, stroke = 1.9 }: { name: string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? ""} />
    </svg>
  );
}
