//! Menú nativo básico. Los elementos propios envían el evento `menu` con su id a la interfaz.

use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use serde::Deserialize;
use tauri::{AppHandle, Emitter, Wry};

pub const ID_NEW: &str = "file-new";
pub const ID_OPEN: &str = "file-open";
pub const ID_SAVE: &str = "file-save";
pub const ID_SAVE_AS: &str = "file-save-as";
pub const ID_CLOUD_OPEN: &str = "file-cloud-open";
pub const ID_CLOUD_SAVE: &str = "file-cloud-save";
pub const ID_UNDO: &str = "edit-undo";
pub const ID_REDO: &str = "edit-redo";
pub const ID_UPDATES: &str = "help-updates";
pub const ID_SHORTCUTS: &str = "help-shortcuts";
pub const ID_SEARCH: &str = "help-search";

/// Un elemento de un menú propio del modo activo. Con `sep` es una línea separadora.
#[derive(Debug, Clone, Deserialize)]
pub struct EntryDef {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default = "yes")]
    pub enabled: bool,
    #[serde(default)]
    pub sep: bool,
}
fn yes() -> bool { true }

/// Un menú desplegable propio del modo activo (Capa, Filtro, Clip…). La interfaz decide su contenido.
#[derive(Debug, Clone, Deserialize)]
pub struct GroupDef {
    pub label: String,
    pub items: Vec<EntryDef>,
}

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    build_with(app, &[])
}

pub fn build_with(app: &AppHandle, extra: &[GroupDef]) -> tauri::Result<Menu<Wry>> {
    let nuevo = MenuItemBuilder::with_id(ID_NEW, "Nuevo proyecto").accelerator("CmdOrCtrl+N").build(app)?;
    let abrir = MenuItemBuilder::with_id(ID_OPEN, "Abrir…").accelerator("CmdOrCtrl+O").build(app)?;
    let guardar = MenuItemBuilder::with_id(ID_SAVE, "Guardar").accelerator("CmdOrCtrl+S").build(app)?;
    let guardar_como = MenuItemBuilder::with_id(ID_SAVE_AS, "Guardar como…").accelerator("CmdOrCtrl+Shift+S").build(app)?;
    let nube_abrir = MenuItemBuilder::with_id(ID_CLOUD_OPEN, "Abrir desde la nube…").build(app)?;
    let nube_guardar = MenuItemBuilder::with_id(ID_CLOUD_SAVE, "Guardar en la nube…").build(app)?;
    // Deshacer/rehacer sin acelerador nativo: la app los atiende con su teclado para no
    // interferir con el deshacer del texto en campos de entrada.
    let deshacer = MenuItemBuilder::with_id(ID_UNDO, "Deshacer").build(app)?;
    let rehacer = MenuItemBuilder::with_id(ID_REDO, "Rehacer").build(app)?;
    let updates = MenuItemBuilder::with_id(ID_UPDATES, "Buscar actualizaciones…").build(app)?;

    let archivo = {
        let b = SubmenuBuilder::new(app, "Archivo").item(&nuevo).item(&abrir).item(&nube_abrir).separator().item(&guardar).item(&guardar_como).item(&nube_guardar);
        #[cfg(not(target_os = "macos"))]
        let b = b.separator().item(&PredefinedMenuItem::quit(app, Some("Salir"))?);
        b.build()?
    };
    let editar = SubmenuBuilder::new(app, "Edición")
        .item(&deshacer)
        .item(&rehacer)
        .separator()
        .cut_with_text("Cortar")
        .copy_with_text("Copiar")
        .paste_with_text("Pegar")
        .select_all_with_text("Seleccionar todo")
        .build()?;
    let ventana = SubmenuBuilder::new(app, "Ventana")
        .minimize_with_text("Minimizar")
        .maximize_with_text("Zoom")
        .fullscreen_with_text("Pantalla completa")
        .build()?;
    let atajos = MenuItemBuilder::with_id(ID_SHORTCUTS, "Atajos de teclado").build(app)?;
    let buscar = MenuItemBuilder::with_id(ID_SEARCH, "Buscar una función…").build(app)?;
    let ayuda = SubmenuBuilder::new(app, "Ayuda").item(&buscar).item(&atajos).separator().item(&updates).build()?;

    let mb = MenuBuilder::new(app);
    #[cfg(target_os = "macos")]
    let mb = {
        let app_menu = SubmenuBuilder::new(app, "Estudio Creativo")
            .about_with_text("Acerca de Estudio Creativo", None)
            .separator()
            .services_with_text("Servicios")
            .separator()
            .hide_with_text("Ocultar Estudio Creativo")
            .hide_others_with_text("Ocultar otros")
            .show_all_with_text("Mostrar todo")
            .separator()
            .quit_with_text("Salir de Estudio Creativo")
            .build()?;
        mb.item(&app_menu)
    };
    let mut mb = mb.item(&archivo).item(&editar);
    for g in extra {
        let mut sb = SubmenuBuilder::new(app, &g.label);
        for e in &g.items {
            if e.sep {
                sb = sb.separator();
            } else if let (Some(id), Some(label)) = (&e.id, &e.label) {
                let item = MenuItemBuilder::with_id(id.as_str(), label.as_str()).enabled(e.enabled).build(app)?;
                sb = sb.item(&item);
            }
        }
        mb = mb.item(&sb.build()?);
    }
    mb.item(&ventana).item(&ayuda).build()
}

/// La interfaz pide el menú del modo activo: se reconstruye la barra con esos menús entre Edición y Ventana.
#[tauri::command]
pub fn set_mode_menus(app: AppHandle, menus: Vec<GroupDef>) -> Result<(), String> {
    let menu = build_with(&app, &menus).map_err(|e| e.to_string())?;
    app.set_menu(menu).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn emit(app: &AppHandle, id: &str) {
    let _ = app.emit("menu", id.to_string());
}
