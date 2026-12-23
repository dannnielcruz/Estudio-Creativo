import { defineCommands } from "../registry";
import { goSpace } from "./general";
import { cutOnBeats, setReelFormat, zoomClip } from "../../video/reelActions";
import { useVideo, type VideoPanel } from "../../video/videoStore";
import type { Command } from "../types";

const base = { space: "video" as const, needsDoc: true, group: "Espacio" as const };
const go = (then: () => void) => () => { goSpace("video"); then(); };
const panel = (p: VideoPanel) => go(() => useVideo.getState().set({ panel: p }));

defineCommands(<Command[]>[
  { id: "reel.formato", title: "Video vertical para reel (9:16)", ...base, keywords: "reel tiktok shorts vertical 1080x1920 historia formato preset", run: go(setReelFormat) },
  { id: "reel.subtitulos", title: "Subtítulos animados palabra por palabra", hint: "Selecciona un título o subtítulo", ...base, keywords: "captions karaoke palabra resaltada animar texto", run: panel("subs") },
  { id: "reel.punch", title: "Punch-in: acercamiento rápido", ...base, keywords: "zoom acercar golpe enfasis", run: go(() => zoomClip("golpe")) },
  { id: "reel.stickers", title: "Stickers y GIF", ...base, keywords: "sticker pegatina gif flecha estrella corazon emoji", run: panel("stickers") },
  { id: "reel.transiciones", title: "Transiciones de reel", ...base, keywords: "destello empuje remolino cortina iris transicion", run: panel("transitions") },
  { id: "reel.golpes", title: "Cortar el video al ritmo de la música", hint: "Primero detecta los golpes en el clip de audio", ...base, keywords: "beat sync ritmo golpes musica iman montaje", run: go(() => cutOnBeats(1)) },
  { id: "reel.guias", title: "Guías de zonas seguras", ...base, keywords: "safe zone margen tapado interfaz guia", run: go(() => useVideo.getState().set({ guides: "ig-story" })) },
]);
