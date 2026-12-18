//! Menú nativo básico. Los elementos propios envían el evento `menu` con su id a la interfaz.

use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Wry};

pub const ID_NEW: &str = "file-new";
pub const ID_OPEN: &str = "file-open";
pub const ID_SAVE: &str = "file-save";
pub const ID_UNDO: &str = "edit-undo";
pub const ID_REDO: &str = "edit-redo";
pub const ID_UPDATES: &str = "help-updates";

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let nuevo = MenuItemBuilder::with_id(ID_NEW, "Nuevo proyecto").accelerator("CmdOrCtrl+N").build(app)?;
    let abrir = MenuItemBuilder::with_id(ID_OPEN, "Abrir…").accelerator("CmdOrCtrl+O").build(app)?;
    let guardar = MenuItemBuilder::with_id(ID_SAVE, "Guardar…").accelerator("CmdOrCtrl+S").build(app)?;
    // Deshacer/rehacer sin acelerador nativo: la app los atiende con su teclado para no
    // interferir con el deshacer del texto en campos de entrada.
    let deshacer = MenuItemBuilder::with_id(ID_UNDO, "Deshacer").build(app)?;
    let rehacer = MenuItemBuilder::with_id(ID_REDO, "Rehacer").build(app)?;
    let updates = MenuItemBuilder::with_id(ID_UPDATES, "Buscar actualizaciones…").build(app)?;

    let archivo = {
        let b = SubmenuBuilder::new(app, "Archivo").item(&nuevo).item(&abrir).item(&guardar);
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
    let ayuda = SubmenuBuilder::new(app, "Ayuda").item(&updates).build()?;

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
    mb.item(&archivo).item(&editar).item(&ventana).item(&ayuda).build()
}

pub fn emit(app: &AppHandle, id: &str) {
    let _ = app.emit("menu", id.to_string());
}
