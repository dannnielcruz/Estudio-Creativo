import { useEffect, useState } from "react";
import { Shell } from "../components/WarpDialogs";
import { distinct, listProjects, projectInfo, setProjectInfo } from "./actions";
import { useProjectInfo } from "./projectsStore";
import "./projects.css";

export function ProjectInfoDialog() {
  const id = useProjectInfo((s) => s.id);
  return id ? <Body key={id} id={id} /> : null;
}

function Body({ id }: { id: string }) {
  const close = () => useProjectInfo.getState().show(null);
  const [form, setForm] = useState<{ name: string; client: string; folder: string; tags: string } | null>(null);
  const [used, setUsed] = useState<{ clients: string[]; folders: string[]; tags: string[] }>({ clients: [], folders: [], tags: [] });
  useEffect(() => {
    void projectInfo(id).then((p) => setForm({ name: p?.name ?? "", client: p?.info?.client ?? "", folder: p?.info?.folder ?? "", tags: (p?.info?.tags ?? []).join(", ") }));
    void listProjects().then((all) => setUsed({ clients: distinct(all.map((e) => e.info?.client)), folders: distinct(all.map((e) => e.info?.folder)), tags: distinct(all.flatMap((e) => e.info?.tags ?? [])) }));
  }, [id]);
  const ok = async () => {
    if (form) await setProjectInfo(id, { client: form.client, folder: form.folder, tags: form.tags.split(",") });
    close();
  };
  const add = (tag: string) => form && setForm({ ...form, tags: [...form.tags.split(",").map((t) => t.trim()).filter(Boolean), tag].join(", ") });
  return (
    <Shell title="Cliente, carpeta y etiquetas" id="project-info-title" okLabel="Guardar" onCancel={close} onOk={() => void ok()}>
      {form && (
        <form className="pj-form" data-testid="project-info" onSubmit={(e) => { e.preventDefault(); void ok(); }}>
          <p className="hint">«{form.name}». Sirve para encontrarlo; no mueve ni renombra ningún archivo.</p>
          <label>Cliente<input data-testid="info-client" list="pj-clients" maxLength={80} value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} /></label>
          <label>Carpeta<input data-testid="info-folder" list="pj-folders" maxLength={80} placeholder="Campaña, temporada…" value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })} /></label>
          <label>Etiquetas (separadas por comas)<input data-testid="info-tags" maxLength={400} value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></label>
          {used.tags.length > 0 && <div className="pj-chips">{used.tags.slice(0, 20).map((t) => <button type="button" className="chip" key={t} onClick={() => add(t)}>+ {t}</button>)}</div>}
          <datalist id="pj-clients">{used.clients.map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="pj-folders">{used.folders.map((c) => <option key={c} value={c} />)}</datalist>
          <button type="submit" hidden />
        </form>
      )}
    </Shell>
  );
}
