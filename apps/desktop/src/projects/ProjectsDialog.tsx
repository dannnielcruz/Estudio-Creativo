import { useCallback, useEffect, useState } from "react";
import { visibleComments } from "@estudio/document";
import { Shell } from "../components/WarpDialogs";
import { Icon } from "../components/Icon";
import { useApp } from "../store";
import { deleteProject } from "../storage";
import type { CatalogEntry } from "./catalog";
import { NO_CLIENT, distinct, filterProjects, listProjects, type ProjectQuery } from "./actions";
import { useProjectInfo, useProjects } from "./projectsStore";
import "./projects.css";

export function ProjectsDialog() {
  return useProjects((s) => s.open) ? <Body /> : null;
}

const EMPTY: ProjectQuery = { text: "", client: "", folder: "", tag: "" };

function Body() {
  const [all, setAll] = useState<CatalogEntry[] | null>(null);
  const [q, setQ] = useState<ProjectQuery>(EMPTY);
  const [confirm, setConfirm] = useState<string | null>(null);
  const editing = useProjectInfo((s) => s.id);
  const close = () => useProjects.getState().show(false);
  const reload = useCallback(() => void listProjects().then(setAll), []);
  useEffect(() => { if (!editing) reload(); }, [editing, reload]);
  const items = filterProjects(all ?? [], q);
  const clients = distinct((all ?? []).map((e) => e.info?.client));
  const inClient = q.client ? filterProjects(all ?? [], { ...EMPTY, client: q.client }) : all ?? [];
  const folders = distinct(inClient.map((e) => e.info?.folder));
  const tags = distinct(inClient.flatMap((e) => e.info?.tags ?? []));
  const chip = (label: string, on: boolean, pick: () => void, testid: string) =>
    <button key={testid + label} className={"chip" + (on ? " on" : "")} aria-pressed={on} data-testid={testid} onClick={pick}>{label}</button>;
  const open = async (id: string) => { close(); await useApp.getState().openRecent(id); };
  return (
    <Shell title="Proyectos" id="projects-title" wide okLabel="Listo" onCancel={() => { if (!useProjectInfo.getState().id) close(); }} onOk={close}>
      <div className="pj-body" data-testid="projects">
        <input type="search" data-testid="projects-search" placeholder="Buscar por nombre, cliente, carpeta o etiqueta" aria-label="Buscar proyectos" value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} />
        {clients.length > 0 && (
          <div className="pj-row"><span>Cliente</span><div className="pj-chips">
            {chip("Todos", !q.client, () => setQ({ ...q, client: "", folder: "", tag: "" }), "client-all")}
            {clients.map((c) => chip(c, q.client === c, () => setQ({ ...q, client: c, folder: "", tag: "" }), "client-chip"))}
            {chip("Sin cliente", q.client === NO_CLIENT, () => setQ({ ...q, client: NO_CLIENT, folder: "", tag: "" }), "client-none")}
          </div></div>
        )}
        {folders.length > 0 && <div className="pj-row"><span>Carpeta</span><div className="pj-chips">{folders.map((f) => chip(f, q.folder === f, () => setQ({ ...q, folder: q.folder === f ? "" : f }), "folder-chip"))}</div></div>}
        {tags.length > 0 && <div className="pj-row"><span>Etiqueta</span><div className="pj-chips">{tags.map((t) => chip(t, q.tag === t, () => setQ({ ...q, tag: q.tag === t ? "" : t }), "tag-chip"))}</div></div>}
        {all && !items.length && <p className="hint">{all.length ? "Ningún proyecto coincide." : "Aún no hay proyectos en este equipo."}</p>}
        <ul className="pj-grid">
          {items.map((e) => {
            const notes = visibleComments(e.review, "open").length;
            return (
              <li key={e.id} data-testid="project-card" data-name={e.name}>
                <button className="pj-thumb" onClick={() => void open(e.id)} title={`Abrir «${e.name}»`} data-testid="project-open">
                  {e.thumb ? <img src={e.thumb} alt="" /> : <Icon name="image" size={24} />}
                </button>
                <strong title={e.name}>{e.name}</strong>
                <small>{[e.info?.client, e.info?.folder].filter(Boolean).join(" · ") || new Date(e.updatedAt).toLocaleDateString("es-MX")}</small>
                {(e.info?.tags?.length || notes > 0) && <small className="pj-tags">{e.info?.tags?.join(", ")}{notes > 0 && ` · ${notes} comentario${notes > 1 ? "s" : ""} sin resolver`}</small>}
                <div className="pj-actions">
                  <button className="btn sm" data-testid="project-organize" onClick={() => useProjectInfo.getState().show(e.id)}><Icon name="folders" size={13} /> Organizar</button>
                  <button className="btn sm" data-testid="project-delete" onClick={async () => { if (confirm !== e.id) return setConfirm(e.id); await deleteProject(e.id); useApp.setState({ recents: useApp.getState().recents.filter((r) => r.id !== e.id) }); reload(); }}>
                    <Icon name="trash" size={13} /> {confirm === e.id ? "Confirmar" : "Quitar"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="hint">Aquí están los proyectos abiertos o creados en este equipo. «Quitar» borra la copia guardada en la app; tus archivos .estudio no se tocan.</p>
      </div>
    </Shell>
  );
}
