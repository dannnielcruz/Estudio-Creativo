// Prototipo de UI/Web → Rive: cada pantalla es un grupo, la máquina de estados navega entre ellas
// y cada instancia con variantes tiene su propia capa. Las reglas son las del reproductor de la app.
import { flattenLayout, layoutRoot, type LNode, type Measurer } from "../ui/layout";
import { startPlay } from "../ui/prototype";
import { nodeInteractions, statefulInstances, statefulUi } from "../ui/states";
import { cornerRadii, shapePoints } from "../ui/shape";
import type { Interaction, Transition, UiData, UiNode } from "../ui/types";
import { isGradient, paintFallbackColor } from "../vector";
import type { Paint, Subpath } from "../types";
import type { Ease } from "../keyframes";
import { KEY, f } from "./writer";
import { Scene, type Anim, type RiveImage, type Track, type Transition as Step } from "./scene";

export interface RiveUiText { color: string; subpaths: Subpath[] }
export interface RiveUiHooks {
  measurer: Measurer;
  /** Contornos del texto en coordenadas del nodo; `null` si la tipografía no se puede leer. */
  text(node: LNode): Promise<RiveUiText[] | null>;
  /** La caja del nodo sola (sin hijos), como imagen, en coordenadas del nodo. */
  image(node: LNode): Promise<RiveImage | null>;
}

const FPS = 60;
const AWAY = 100_000;
const EASINGS: Record<Transition["easing"], Ease | "linear"> = {
  linear: "linear", ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1],
};
const hold = (target: number, prop: number, v: number): Track => ({ target, prop, keys: [{ frame: 0, v, ease: "hold" }] });
/** Un grupo visible en su sitio, o apartado (así tampoco recibe el puntero). */
const shown = (node: number, on: boolean): Track[] => [hold(node, KEY.x, on ? 0 : AWAY), hold(node, KEY.y, 0), hold(node, KEY.opacity, on ? 1 : 0)];

type Variant = Record<string, string>;
const variantKey = (v: Variant) => JSON.stringify(Object.entries(v).sort(([a], [z]) => a.localeCompare(z)));
const MAX_VARIANTS = 16;

export async function exportRiveUi(ui: UiData, startId: string | null, hooks: RiveUiHooks): Promise<{ bytes: Uint8Array; warnings: string[] }> {
  const warnings: string[] = [];
  const warn = (m: string) => { if (!warnings.includes(m)) warnings.push(m); };
  const start = startId && ui.nodes[startId] ? startId : startPlay(ui)?.current;
  if (!start) throw new Error("Crea al menos una pantalla para exportar el prototipo.");
  const layoutOf = (from: UiData, id: string) => layoutRoot(from, id, hooks.measurer);

  /** Todas las interacciones de una pantalla: las propias de cada elemento y las del frame. */
  const spotsOf = (frameId: string) => {
    const l = layoutOf(ui, frameId);
    if (!l) return [];
    const stateful = new Set(statefulInstances(ui, frameId));
    return flattenLayout(l)
      .filter((n) => n.id === frameId || !n.rn.inInstance || n.rn.inInstance === n.id)
      .map((n) => ({ id: n.id, name: n.node.name, box: { x: n.ax - l.ax, y: n.ay - l.ay, w: n.w, h: n.h }, list: ui.nodes[n.id] ? nodeInteractions(ui, n.id) : n.node.interactions, stateful: stateful.has(n.id) }))
      .filter((s) => s.list.length || s.stateful)
      // Lo de más arriba primero: gana al fondo y a la pantalla.
      .reverse();
  };

  // Pantallas alcanzables desde la primera, por orden de distancia.
  const screens = [start], cameFrom = new Map<string, { from: string; transition: Transition }[]>();
  for (let i = 0; i < screens.length; i++) {
    const here = screens[i];
    for (const spot of spotsOf(here)) for (const it of spot.list) {
      if (it.action !== "navigate" || !it.target || !ui.nodes[it.target] || it.target === here) continue;
      if (!screens.includes(it.target)) screens.push(it.target);
      cameFrom.set(it.target, [...(cameFrom.get(it.target) ?? []), { from: here, transition: it.transition }]);
    }
  }
  const layouts = new Map(screens.map((id) => [id, layoutOf(ui, id)!]));
  const first = layouts.get(start)!;
  const W = Math.max(1, Math.round(first.w)), H = Math.max(1, Math.round(first.h));
  if (screens.some((id) => Math.round(layouts.get(id)!.w) !== W || Math.round(layouts.get(id)!.h) !== H)) {
    warn("Las pantallas tienen tamaños distintos: en Rive todas usan el de la primera.");
  }
  const scene = new Scene(ui.nodes[start].name, W, H);

  /** Un nodo y sus hijos. Lo que se declara primero se ve encima. */
  const draw = async (l: LNode, parent: number, at: { x: number; y: number }, skip: (id: string) => ((group: number) => Promise<void>) | undefined, top: boolean) => {
    const n: UiNode = l.node;
    if (!n.visible) return;
    const special = top ? undefined : skip(l.id);
    const group = scene.node(parent, [f(KEY.x, at.x), f(KEY.y, at.y), n.opacity < 1 && f(KEY.opacity, n.opacity)]);
    if (special) return special(group);
    const effects = n.effects.filter((e) => (e.kind === "shadow" && !e.inner) || e.kind === "blur");
    if (n.effects.some((e) => e.kind === "shadow" && e.inner)) warn(`“${n.name}”: la sombra interior no se exporta a Rive.`);
    if (effects.some((e) => e.kind === "blur") && l.children.length) warn(`“${n.name}”: el desenfoque no alcanza a sus elementos internos en Rive.`);
    const oddPaint = [n.fill, n.stroke].some((p) => p && typeof p !== "string" && !isGradient(p));

    if (n.type === "text") {
      if (effects.length) warn(`“${n.name}”: los efectos de un texto no se exportan a Rive.`);
      const parts = await hooks.text(l);
      if (!parts) return warn(`“${n.name}”: el texto no se pudo exportar (falta el archivo de su tipografía).`);
      if (![400, 700].includes(n.fontWeight)) warn(`“${n.name}”: el grosor ${n.fontWeight} del texto sale como ${n.fontWeight >= 600 ? "negrita" : "normal"}.`);
      for (const part of parts) {
        if (!part.subpaths.length) continue;
        const sh = scene.shape(group);
        for (const sub of part.subpaths) scene.path(sh, sub);
        scene.fill(sh, part.color, { x: 0, y: 0, width: l.w, height: l.h });
      }
      return;
    }

    if (l.children.length) {
      const kids = scene.node(group);
      for (const c of [...l.children].reverse()) await draw(c, kids, { x: c.x, y: c.y }, skip, false);
      if (n.clip) {
        // El contorno de recorte no se pinta: solo aporta la forma.
        const mask = scene.shape(group);
        scene.rect(mask, 0, 0, l.w, l.h, n.corners ? cornerRadii(n, l.w, l.h) : Math.min(n.radius, Math.min(l.w, l.h) / 2));
        scene.clip(kids, mask);
      }
    }

    if (n.type === "image" || effects.length || oddPaint) {
      const img = await hooks.image(l);
      if (img) {
        scene.image(group, img);
        if (n.type !== "image") warn(`“${n.name}”: tiene ${effects.length ? "efectos" : "un motivo de relleno"}; su fondo sale como imagen para que se vea igual.`);
        return;
      }
      warn(`“${n.name}”: no se pudo preparar la imagen.`);
    }
    const fill: Paint | null = n.fill && typeof n.fill !== "string" && !isGradient(n.fill) ? paintFallbackColor(n.fill) : n.fill;
    const stroke = n.strokeWidth > 0 ? n.stroke : null;
    if (!fill && !stroke) return;
    const sh = scene.shape(group), box = { x: 0, y: 0, width: l.w, height: l.h };
    if (n.type === "ellipse") scene.ellipse(sh, 0, 0, l.w, l.h);
    else if (n.type === "rect" && n.shape) {
      scene.path(sh, { closed: true, nodes: shapePoints(n.shape, l.w, l.h).map(([x, y]) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 })) });
    } else scene.rect(sh, 0, 0, l.w, l.h, n.corners ? cornerRadii(n, l.w, l.h) : Math.min(n.radius, Math.min(l.w, l.h) / 2));
    if (fill) scene.fill(sh, fill, box);
    if (stroke) scene.stroke(sh, stroke, n.strokeWidth, box);
  };

  // ---------- Pantallas e instancias ----------
  const groups = new Map<string, number>();
  interface Instance { id: string; name: string; variants: Map<string, { v: Variant; group: number }>; persisted: Variant[] }
  const instances: Instance[] = [];
  const zones: { screen: string; id: string; name: string; zone: number; list: Interaction[]; stateful: boolean }[] = [];

  // Las más lejanas se declaran antes: quedan encima al avanzar.
  for (const screen of [...screens].reverse()) {
    const l = layouts.get(screen)!;
    const group = scene.node(0);
    groups.set(screen, group);
    const spots = spotsOf(screen);
    // Las zonas sensibles van encima de todo lo de su pantalla.
    for (const s of spots) zones.push({ screen, id: s.id, name: s.name, list: s.list, stateful: s.stateful, zone: scene.hitArea(group, s.box.x, s.box.y, s.box.w, s.box.h) });
    const stateful = new Set(spots.filter((s) => s.stateful).map((s) => s.id));
    const drawInstance = (id: string) => (stateful.has(id) ? async (holder: number) => {
      // Lo que se queda (clic o tiempo) y, encima, lo momentáneo (cursor o presión).
      const persisted: Variant[] = [{}], seen = new Set([variantKey({})]);
      const variants = new Map<string, Variant>();
      for (let i = 0; i < persisted.length; i++) {
        const base = persisted[i], list = nodeInteractions(statefulUi(ui, { [id]: base }), id).filter((x) => x.action === "variant");
        const hover = list.find((x) => x.trigger === "hover")?.variant, press = list.find((x) => x.trigger === "press")?.variant;
        for (const v of [base, { ...base, ...hover }, { ...base, ...hover, ...press }, { ...base, ...press }]) variants.set(variantKey(v), v);
        for (const x of list) {
          if (x.trigger !== "click" && x.trigger !== "after") continue;
          const next = x.variant ?? {};
          if (!seen.has(variantKey(next)) && persisted.length < MAX_VARIANTS) { seen.add(variantKey(next)); persisted.push(next); }
        }
      }
      const inst: Instance = { id, name: ui.nodes[id]?.name ?? id, variants: new Map(), persisted };
      instances.push(inst);
      for (const [key, v] of variants) {
        const whole = layoutOf(statefulUi(ui, { [id]: v }), screen);
        const node = whole && flattenLayout(whole).find((x) => x.id === id);
        if (!node) continue;
        const own = scene.node(holder);
        inst.variants.set(key, { v, group: own });
        await draw(node, own, { x: 0, y: 0 }, () => undefined, true);
      }
    } : undefined);
    const holder = scene.node(group);
    await draw(l, holder, { x: 0, y: 0 }, drawInstance, true);
  }

  const triggers = new Map<string, number>();
  const trigger = (zone: (typeof zones)[number], kind: "click" | "enter" | "exit" | "down" | "up") => {
    const key = `${zone.zone}:${kind}`;
    let input = triggers.get(key);
    if (input === undefined) {
      const label = { click: "clic", enter: "entra", exit: "sale", down: "presiona", up: "suelta" }[kind];
      input = scene.input(`${zone.name} · ${label}${[...triggers.keys()].length ? ` ${triggers.size + 1}` : ""}`);
      triggers.set(key, input);
      scene.listeners.push({ target: zone.zone, kind, input });
    }
    return input;
  };
  const anim = (a: Omit<Anim, "fps" | "loop">) => { scene.anims.push({ ...a, fps: FPS, loop: false }); return scene.anims.length - 1; };
  const framesFor = (ms: number) => Math.max(1, Math.round((ms / 1000) * FPS));

  // ---------- Capa de pantallas ----------
  {
    const states: { anim: number; on: Step[] }[] = [];
    const rest = (screen: string, ms: number) => anim({ name: ui.nodes[screen].name, duration: framesFor(ms) + 1, tracks: screens.flatMap((s) => shown(groups.get(s)!, s === screen)) });
    const indexOf = new Map<string, number>();
    for (const screen of screens) {
      const delays = zones.filter((z) => z.screen === screen).flatMap((z) => z.list.filter((i) => i.trigger === "after" && i.action !== "variant").map((i) => i.delay));
      indexOf.set(screen, states.length);
      states.push({ anim: rest(screen, Math.max(0, ...delays)), on: [] });
    }
    const moves = new Map<string, number>();
    /** El estado que anima el paso de una pantalla a otra (o la de destino si es instantáneo). */
    const move = (from: string, to: string, t: Transition): number => {
      if (t.type === "instant" || !t.duration) return indexOf.get(to)!;
      const key = `${from}>${to}:${t.type}:${t.duration}:${t.easing}`;
      let index = moves.get(key);
      if (index !== undefined) return index;
      if (t.type === "smart") warn("Smart Animate no existe en Rive: esas transiciones salen como fundido.");
      const n = framesFor(t.duration), ease = EASINGS[t.easing] ?? EASINGS.ease;
      const a = groups.get(from)!, z = groups.get(to)!;
      const go = (target: number, prop: number, v0: number, v1: number): Track => ({ target, prop, keys: [{ frame: 0, v: v0, ease }, { frame: n, v: v1, ease: "linear" }] });
      // Encima está la que se declaró antes: la más lejana de la primera.
      const onTop = screens.indexOf(to) > screens.indexOf(from);
      const tracks = screens.filter((s) => s !== from && s !== to).flatMap((s) => shown(groups.get(s)!, false));
      const slide = { "slide-left": [KEY.x, W, 1], "slide-right": [KEY.x, W, -1], "slide-up": [KEY.y, H, 1], "slide-down": [KEY.y, H, -1] } as const;
      if (t.type === "dissolve" || t.type === "smart") {
        tracks.push(hold(a, KEY.x, 0), hold(a, KEY.y, 0), hold(z, KEY.x, 0), hold(z, KEY.y, 0));
        tracks.push(onTop ? go(z, KEY.opacity, 0, 1) : hold(z, KEY.opacity, 1), onTop ? hold(a, KEY.opacity, 1) : go(a, KEY.opacity, 1, 0));
      } else {
        const [prop, size, sign] = slide[t.type as keyof typeof slide], other = prop === KEY.x ? KEY.y : KEY.x;
        tracks.push(hold(a, other, 0), hold(z, other, 0), hold(a, KEY.opacity, 1), hold(z, KEY.opacity, 1));
        // Si la de destino queda debajo, es la actual la que sale entera para descubrirla.
        if (onTop) tracks.push(go(z, prop, sign * size, 0), go(a, prop, 0, -0.3 * sign * size));
        else tracks.push(go(z, prop, 0.3 * sign * size, 0), go(a, prop, 0, -sign * size));
      }
      index = states.length;
      moves.set(key, index);
      states.push({ anim: anim({ name: `${ui.nodes[from].name} → ${ui.nodes[to].name}${moves.size > 1 ? ` ${moves.size}` : ""}`, duration: n, tracks }), on: [{ to: indexOf.get(to)!, atEnd: true }] });
      return index;
    };
    const REVERSE: Partial<Record<Transition["type"], Transition["type"]>> = { "slide-left": "slide-right", "slide-right": "slide-left", "slide-up": "slide-down", "slide-down": "slide-up" };
    for (const zone of zones) {
      const from = zone.screen;
      for (const it of zone.list) {
        if (it.action === "variant") continue;
        let to: string, transition = it.transition;
        if (it.action === "back") {
          const origins = cameFrom.get(from) ?? [];
          if (!origins.length) continue;
          if (new Set(origins.map((o) => o.from)).size > 1) warn(`“${ui.nodes[from].name}”: en Rive «Atrás» vuelve siempre a “${ui.nodes[origins[0].from].name}”.`);
          to = origins[0].from;
          transition = { ...transition, type: REVERSE[transition.type] ?? transition.type };
        } else {
          if (!it.target || !groups.has(it.target) || it.target === from) continue;
          to = it.target;
        }
        const dest = move(from, to, transition), state = states[indexOf.get(from)!];
        if (it.trigger === "after") state.on.push({ to: dest, afterMs: Math.max(0, Math.round(it.delay)) });
        else if (it.trigger === "press") warn(`“${zone.name}”: «al presionar» solo cambia estados; esa navegación no se exporta.`);
        else state.on.push({ to: dest, trigger: trigger(zone, it.trigger === "hover" ? "enter" : "click") });
      }
    }
    scene.layers.push({ name: "Pantallas", states });
  }

  // ---------- Una capa por instancia con estados ----------
  for (const inst of instances) {
    const zone = zones.find((z) => z.id === inst.id)!;
    const states: { anim: number; on: Step[] }[] = [], index = new Map<string, number>();
    interface Spec { base: Variant; phase: "rest" | "hover" | "press"; on: Step[] }
    const specs: Spec[] = [];
    const at = (base: Variant, phase: Spec["phase"]) => {
      const key = `${variantKey(base)}:${phase}`;
      let i = index.get(key);
      if (i !== undefined) return i;
      i = specs.length;
      index.set(key, i);
      specs.push({ base, phase, on: [] });
      return i;
    };
    at({}, "rest");
    for (let i = 0; i < specs.length; i++) {
      const { base, phase, on } = specs[i];
      const list = nodeInteractions(statefulUi(ui, { [inst.id]: base }), inst.id).filter((x) => x.action === "variant");
      const of = (t: Interaction["trigger"]) => list.find((x) => x.trigger === t);
      const click = of("click"), hover = of("hover"), press = of("press"), after = of("after");
      const known = (v: Variant | undefined) => inst.persisted.some((p) => variantKey(p) === variantKey(v ?? {}));
      if (click && known(click.variant)) on.push({ to: at(click.variant ?? {}, "rest"), trigger: trigger(zone, "click") });
      if (phase === "rest") {
        if (hover) on.push({ to: at(base, "hover"), trigger: trigger(zone, "enter") });
        if (press) on.push({ to: at(base, "press"), trigger: trigger(zone, "down") });
      } else if (phase === "hover") {
        if (press) on.push({ to: at(base, "press"), trigger: trigger(zone, "down") });
        on.push({ to: at(base, "rest"), trigger: trigger(zone, "exit") });
      } else {
        on.push({ to: at(base, hover ? "hover" : "rest"), trigger: trigger(zone, "up") });
        on.push({ to: at(base, "rest"), trigger: trigger(zone, "exit") });
      }
      if (after && known(after.variant)) on.push({ to: at(after.variant ?? {}, "rest"), afterMs: Math.max(0, Math.round(after.delay)) });
    }
    for (const [i, spec] of specs.entries()) {
      const list = nodeInteractions(statefulUi(ui, { [inst.id]: spec.base }), inst.id).filter((x) => x.action === "variant");
      const find = (t: Interaction["trigger"]) => list.find((x) => x.trigger === t)?.variant;
      const v = spec.phase === "rest" ? spec.base : spec.phase === "hover" ? { ...spec.base, ...find("hover") } : { ...spec.base, ...find("hover"), ...find("press") };
      const want = inst.variants.has(variantKey(v)) ? variantKey(v) : variantKey({});
      const delay = list.find((x) => x.trigger === "after")?.delay ?? 0;
      states.push({ anim: anim({ name: `${inst.name} ${i + 1} · ${inst.id}`, duration: framesFor(delay) + 1, tracks: [...inst.variants].flatMap(([k, x]) => shown(x.group, k === want)) }), on: spec.on });
    }
    if (nodeInteractions(ui, inst.id).filter((x) => x.action === "variant").some((x) => x.transition.type !== "instant")) warn("Los cambios de estado entre variantes son instantáneos en Rive.");
    scene.layers.push({ name: inst.name, states });
  }

  return { bytes: scene.build(), warnings };
}
