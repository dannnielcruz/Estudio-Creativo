import { useEffect, useRef } from "react";
import { create } from "zustand";
import { Icon } from "../components/Icon";
import { useApp } from "../store";

/** Qué capa se está renombrando en su listado (doble clic, doble toque o menú contextual). Solo interfaz. */
export const useRename = create<{ id: string | null; start(id: string): void; stop(): void }>((set) => ({
  id: null,
  start: (id) => set({ id }),
  stop: () => set({ id: null }),
}));

/** Aviso común cuando se deja un nombre en blanco. */
export const emptyNameToast = (kept: string) => useApp.getState().toast(`El nombre no puede quedar vacío; se conserva «${kept}».`);

/**
 * Nombre de una fila: texto normal o, al renombrar, un campo con confirmar y cancelar.
 * Enter, ✓ o pulsar fuera guardan; Esc o ✕ descartan.
 */
export function LayerName({ id, name, onRename, className = "lname", testId, inputTestId = "layer-rename" }: {
  id: string; name: string; onRename(name: string): void; className?: string; testId?: string; inputTestId?: string;
}) {
  const editing = useRename((s) => s.id === id);
  if (editing) return <NameEditor name={name} onRename={onRename} testId={inputTestId} />;
  return (
    <span className={className} data-rename={id} data-testid={testId} onDoubleClick={(e) => { e.stopPropagation(); useRename.getState().start(id); }}>{name}</span>
  );
}

function NameEditor({ name, onRename, testId }: { name: string; onRename(name: string): void; testId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const value = input.current?.value.trim() ?? "";
    useRename.getState().stop();
    if (!save) return;
    if (!value) emptyNameToast(name);
    else if (value !== name) onRename(value);
  };
  const latest = useRef(finish);
  latest.current = finish;
  useEffect(() => {
    done.current = false;
    input.current?.focus();
    input.current?.select();
    // Los lienzos no quitan el foco al pulsarlos: pulsar fuera también guarda.
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) latest.current(true); };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, []);
  const button = (label: string, icon: string, save: boolean) => (
    <button type="button" className="icon-btn sm" title={label} onPointerDown={(e) => e.preventDefault()} onClick={() => finish(save)}>
      <Icon name={icon} size={14} />
    </button>
  );
  return (
    <span className="rename-box" ref={box} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <input ref={input} className="lname-edit" aria-label="Nuevo nombre" defaultValue={name} data-testid={testId} maxLength={120}
        onBlur={() => finish(true)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); }} />
      {button("Guardar nombre", "check", true)}
      {button("Cancelar", "x", false)}
    </span>
  );
}
