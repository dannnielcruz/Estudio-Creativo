import { useId, useState } from "react";
import { Icon } from "../components/Icon";

/** Bloque plegable con animación de altura/opacidad (mismo patrón que las secciones de los paneles). */
export function Collapse({ title, hint, children, defaultOpen = false }: { title: string; hint?: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="collapse" data-open={open}>
      <button className="collapse-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Icon name="chevron" size={14} stroke={2.5} /><h2>{title}</h2>{hint && <span>{hint}</span>}
      </button>
      <div className="side-collapse collapse-body" id={id} inert={!open}><div className="side-collapse-in">{children}</div></div>
    </section>
  );
}
