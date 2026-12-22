import { useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../components/Icon";

/** Nombre del proyecto en la tablet: en la barra no cabe el campo, así que un botón abre uno. */
export function NameButton({ name, onRename }: { name: string; onRename(v: string): void }) {
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const save = (v: string) => {
    setAt(null);
    if (v.trim() && v.trim() !== name) onRename(v.trim());
  };
  return (
    <>
      <button
        className="icon-btn"
        data-testid="rename-project"
        aria-label="Cambiar el nombre del proyecto"
        aria-haspopup="dialog"
        title={`Nombre del proyecto: ${name}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt(at ? null : { top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right - 120) });
        }}
      >
        <Icon name="pencil" size={18} />
      </button>
      {at &&
        createPortal(
          <form
            className="name-pop"
            role="dialog"
            aria-label="Nombre del proyecto"
            style={at}
            onSubmit={(e) => {
              e.preventDefault();
              save(new FormData(e.currentTarget).get("name") as string);
            }}
          >
            <input name="name" aria-label="Nombre del proyecto" autoFocus defaultValue={name} onFocus={(e) => e.target.select()} onKeyDown={(e) => e.key === "Escape" && setAt(null)} />
            <button className="btn primary" type="submit">
              Guardar
            </button>
            <button className="btn" type="button" onClick={() => setAt(null)}>
              Cancelar
            </button>
          </form>,
          document.querySelector(".app") ?? document.body,
        )}
    </>
  );
}
