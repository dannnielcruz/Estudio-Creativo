//! Objetos inteligentes vinculados a un archivo de imagen externo.
//!
//! La interfaz web nunca recibe acceso general al disco. Para que un vínculo siga funcionando después de
//! cerrar y volver a abrir la app, las rutas que la persona eligió en el selector nativo se guardan en una
//! lista permitida (`linked-files.json`, en la carpeta de datos de la app). Solo esas rutas se pueden consultar
//! (`link_stat`) o leer (`link_read`); no hay escritura. Una ruta entra en la lista únicamente si el plugin de
//! diálogo la acaba de añadir al alcance de `fs` (es decir, la eligió la persona) y es una imagen.

use std::fs;
use std::path::{Path, PathBuf};

use tauri::ipc::Response;
use tauri::{AppHandle, Manager};
use tauri_plugin_fs::FsExt;

use crate::cloud::{stat_of, Stat};

const FILE: &str = "linked-files.json";
/// Tope de archivos recordados y de tamaño legible (una imagen enorme no debe bloquear la app).
const MAX_LINKS: usize = 500;
const MAX_BYTES: u64 = 256 * 1024 * 1024;
const EXTENSIONS: [&str; 7] = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif"];

/// `true` si es una ruta absoluta de imagen con un nombre normal (sin ocultos).
pub fn is_image_path(p: &Path) -> bool {
    let ext_ok = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| EXTENSIONS.iter().any(|x| e.eq_ignore_ascii_case(x)))
        .unwrap_or(false);
    let name_ok = p.file_name().map(|n| !n.to_string_lossy().starts_with('.')).unwrap_or(false);
    p.is_absolute() && ext_ok && name_ok
}

/// Lee la lista guardada (vacía si no existe o está dañada).
pub fn load_list(file: &Path) -> Vec<PathBuf> {
    let Ok(text) = fs::read_to_string(file) else { return Vec::new() };
    serde_json::from_str::<Vec<String>>(&text).map(|v| v.into_iter().map(PathBuf::from).collect()).unwrap_or_default()
}

/// Guarda la lista escribiendo un temporal y reemplazando (un corte no deja el archivo a medias).
pub fn save_list(file: &Path, list: &[PathBuf]) -> Result<(), String> {
    let json = serde_json::to_string(&list.iter().map(|p| p.to_string_lossy().into_owned()).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = file.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, file).map_err(|e| e.to_string())
}

/// Añade una ruta (sin duplicar, con tope; se descarta la más antigua).
pub fn add_to_list(list: &mut Vec<PathBuf>, real: PathBuf) {
    list.retain(|p| p != &real);
    list.push(real);
    if list.len() > MAX_LINKS {
        let extra = list.len() - MAX_LINKS;
        list.drain(0..extra);
    }
}

fn list_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(FILE))
}

/// Ruta real de un vínculo ya registrado (o error).
fn authorized(app: &AppHandle, raw: &str) -> Result<PathBuf, String> {
    let real = PathBuf::from(raw).canonicalize().map_err(|_| "El archivo vinculado ya no existe.".to_string())?;
    if load_list(&list_file(app)?).contains(&real) {
        Ok(real)
    } else {
        Err("Ese archivo no está vinculado. Vuelve a elegirlo con el selector.".into())
    }
}

/// Registra el archivo que la persona acaba de elegir en el selector y devuelve su firma.
#[tauri::command]
pub fn link_register(app: AppHandle, path: String) -> Result<Stat, String> {
    let p = PathBuf::from(&path);
    if !is_image_path(&p) {
        return Err("Solo se pueden vincular imágenes (PNG, JPG, WebP, GIF, BMP, AVIF).".into());
    }
    let real = p.canonicalize().map_err(|_| "El archivo no existe.".to_string())?;
    if !(app.fs_scope().is_allowed(&p) || app.fs_scope().is_allowed(&real)) {
        return Err("Elige el archivo con el selector para poder vincularlo.".into());
    }
    let st = stat_of(&real).ok_or("No es un archivo.")?;
    if st.size > MAX_BYTES {
        return Err("La imagen es demasiado grande para vincularla.".into());
    }
    let file = list_file(&app)?;
    let mut list = load_list(&file);
    add_to_list(&mut list, real);
    save_list(&file, &list)?;
    Ok(st)
}

/// Firma actual del archivo vinculado (`None` si ya no existe o se movió).
#[tauri::command]
pub fn link_stat(app: AppHandle, path: String) -> Result<Option<Stat>, String> {
    match authorized(&app, &path) {
        Ok(real) => Ok(stat_of(&real)),
        Err(_) if !Path::new(&path).exists() => Ok(None),
        Err(e) => Err(e),
    }
}

/// Bytes del archivo vinculado.
#[tauri::command]
pub fn link_read(app: AppHandle, path: String) -> Result<Response, String> {
    let real = authorized(&app, &path)?;
    if stat_of(&real).map(|s| s.size > MAX_BYTES).unwrap_or(true) {
        return Err("No se pudo leer la imagen vinculada.".into());
    }
    fs::read(&real).map(Response::new).map_err(|e| format!("No se pudo leer la imagen vinculada: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("estudio-links-{}-{}", std::process::id(), name));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d.canonicalize().unwrap()
    }

    #[test]
    fn solo_imagenes_con_nombre_normal() {
        assert!(is_image_path(Path::new("/a/foto.PNG")));
        assert!(is_image_path(Path::new("/a/b/logo.webp")));
        assert!(!is_image_path(Path::new("/a/notas.txt")));
        assert!(!is_image_path(Path::new("/a/.oculta.png")));
        assert!(!is_image_path(Path::new("relativa/foto.png")));
        assert!(!is_image_path(Path::new("/a/proyecto.estudio")));
    }

    #[test]
    fn la_lista_sobrevive_al_reinicio() {
        let d = tmp("persist");
        let f = d.join("sub").join(FILE);
        let mut list = load_list(&f);
        assert!(list.is_empty());
        add_to_list(&mut list, d.join("a.png"));
        add_to_list(&mut list, d.join("b.png"));
        add_to_list(&mut list, d.join("a.png")); // sin duplicados
        save_list(&f, &list).unwrap();
        assert_eq!(load_list(&f), vec![d.join("b.png"), d.join("a.png")]);
    }

    #[test]
    fn archivo_danado_se_ignora_y_el_tope_descarta_lo_antiguo() {
        let d = tmp("dañado");
        let f = d.join(FILE);
        fs::write(&f, "no es json").unwrap();
        assert!(load_list(&f).is_empty());
        let mut list: Vec<PathBuf> = Vec::new();
        for i in 0..(MAX_LINKS + 5) {
            add_to_list(&mut list, d.join(format!("{i}.png")));
        }
        assert_eq!(list.len(), MAX_LINKS);
        assert_eq!(list[0], d.join("5.png"));
    }
}
