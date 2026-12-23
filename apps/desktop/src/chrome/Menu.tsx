import { useEffect, useId, useRef, useState } from "react";

export interface MenuItem { label: string; onClick(): void; testid?: string; disabled?: boolean; /** Texto del atajo, solo informativo. */ keys?: string; /** Línea separadora (ignora el resto). */ sep?: boolean }

/** Menú por clic (no por hover): nace del botón y vuelve a él (anim/anim.css); Esc cierra, flechas navegan, clic fuera cierra. */
export function Menu({ trigger, items, className = "btn", testid, primary, label }: { trigger: React.ReactNode; items: MenuItem[]; className?: string; testid?: string; primary?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const focusAt = (i: number) => { const els = wrap.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)"); if (els?.length) els[(i + els.length) % els.length].focus(); };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away); return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useEffect(() => { if (open) requestAnimationFrame(() => focusAt(0)); }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); setOpen(false); btn.current?.focus(); return; }
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp") && e.target === btn.current) { e.preventDefault(); setOpen(true); return; }
    if (!open) return;
    const els = Array.from(wrap.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)") ?? []);
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === "Home") { e.preventDefault(); focusAt(0); }
    else if (e.key === "End") { e.preventDefault(); focusAt(-1); }
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div className="menu" ref={wrap} onKeyDown={onKey} data-open={open}>
      <button ref={btn} className={className + (primary ? " primary" : "")} aria-haspopup="menu" aria-expanded={open} aria-controls={id} aria-label={label} data-testid={testid} onClick={() => setOpen(!open)}>{trigger}</button>
      <div className="menu-pop" id={id} role="menu" data-open={open} hidden={!open} inert={!open}>
        {items.map((it, i) => it.sep ? <div key={"sep" + i} className="menu-sep" role="separator" /> : (
          <button key={it.label} role="menuitem" tabIndex={-1} disabled={it.disabled} data-testid={it.testid} onClick={() => { setOpen(false); btn.current?.focus(); it.onClick(); }}>{it.label}{it.keys && <kbd className="menu-kbd" aria-hidden>{it.keys}</kbd>}</button>
        ))}
      </div>
    </div>
  );
}
