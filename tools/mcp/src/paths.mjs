// El servidor solo toca las carpetas que se le indican al arrancar.
import { existsSync, lstatSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** Ruta real aunque el final no exista todavía (resuelve los enlaces de la parte que sí existe). */
function real(p) {
  if (existsSync(p)) return realpathSync(p);
  const parent = dirname(p);
  return parent === p ? p : join(real(parent), basename(p));
}

export function createSandbox(folders) {
  const roots = folders.map((f) => {
    mkdirSync(resolve(f), { recursive: true });
    return realpathSync(resolve(f));
  });
  const inside = (p) =>
    roots.some((r) => p === r || (!relative(r, p).startsWith(`..${sep}`) && relative(r, p) !== ".." && !isAbsolute(relative(r, p))));
  const locate = (p) => {
    const full = resolve(roots[0], p);
    // Un enlace que apunta a un sitio inexistente escaparía de la comprobación.
    let link = false;
    try {
      link = lstatSync(full).isSymbolicLink() && !existsSync(full);
    } catch {
      /* no existe */
    }
    const target = real(full);
    if (link || !inside(target)) throw new Error(`«${p}» está fuera de las carpetas permitidas (${roots.join(", ")}).`);
    return target;
  };
  return {
    roots,
    read(p) {
      const f = locate(p);
      if (!existsSync(f) || !statSync(f).isFile()) throw new Error(`No existe el archivo «${p}».`);
      return f;
    },
    write(p, overwrite) {
      const f = locate(p);
      if (existsSync(f) && !overwrite) throw new Error(`«${p}» ya existe. Elige otro nombre o pide expresamente sobrescribir.`);
      mkdirSync(dirname(f), { recursive: true });
      return f;
    },
    /** Nombre libre en la primera carpeta, para descargas que no pidieron ruta. */
    free(name) {
      const safe = basename(name).replace(/[\\/:*?"<>|]+/g, "-") || "archivo";
      const ext = extname(safe),
        stem = safe.slice(0, safe.length - ext.length);
      for (let i = 1; ; i++) {
        const f = join(roots[0], "salidas", i === 1 ? safe : `${stem}-${i}${ext}`);
        if (!existsSync(f)) {
          mkdirSync(dirname(f), { recursive: true });
          return locate(f);
        }
      }
    },
  };
}
