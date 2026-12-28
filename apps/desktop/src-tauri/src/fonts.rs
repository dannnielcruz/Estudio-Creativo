//! Lista de tipografías instaladas, leída de las carpetas del sistema (WKWebView y WebView2 no
//! ofrecen `queryLocalFonts`). Solo lee los nombres de familia; no expone rutas ni archivos.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

fn font_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    #[cfg(target_os = "macos")]
    {
        dirs.push("/System/Library/Fonts".into());
        dirs.push("/Library/Fonts".into());
        if let Some(h) = std::env::var_os("HOME") {
            dirs.push(Path::new(&h).join("Library/Fonts"));
        }
    }
    #[cfg(target_os = "windows")]
    {
        let root = std::env::var_os("WINDIR").map(PathBuf::from).unwrap_or_else(|| "C:\\Windows".into());
        dirs.push(root.join("Fonts"));
        if let Some(l) = std::env::var_os("LOCALAPPDATA") {
            dirs.push(Path::new(&l).join("Microsoft\\Windows\\Fonts"));
        }
    }
    #[cfg(target_os = "android")]
    {
        dirs.push("/system/fonts".into());
        dirs.push("/product/fonts".into());
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "android")))]
    {
        dirs.push("/usr/share/fonts".into());
        dirs.push("/usr/local/share/fonts".into());
        if let Some(h) = std::env::var_os("HOME") {
            dirs.push(Path::new(&h).join(".fonts"));
            dirs.push(Path::new(&h).join(".local/share/fonts"));
        }
    }
    dirs
}

fn walk(dir: &Path, depth: u8, out: &mut Vec<PathBuf>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            if depth > 0 {
                walk(&p, depth - 1, out);
            }
        } else if let Some(ext) = p.extension().and_then(|x| x.to_str()) {
            if matches!(ext.to_ascii_lowercase().as_str(), "ttf" | "otf" | "ttc" | "otc") {
                out.push(p);
            }
        }
    }
}

/// Familias de un archivo de tipografía (una por cara de una colección).
pub fn families_in(data: &[u8]) -> Vec<String> {
    let n = ttf_parser::fonts_in_collection(data).unwrap_or(1);
    let mut v = Vec::new();
    for i in 0..n {
        let Ok(face) = ttf_parser::Face::parse(data, i) else { continue };
        // Preferida (16) y, si no hay, la de familia clásica (1).
        for id in [16u16, 1] {
            let name = face
                .names()
                .into_iter()
                .filter(|n| n.name_id == id && n.is_unicode())
                .find_map(|n| n.to_string());
            if let Some(name) = name {
                v.push(name);
                break;
            }
        }
    }
    v
}

pub fn list() -> Vec<String> {
    let mut files = Vec::new();
    for d in font_dirs() {
        walk(&d, 3, &mut files);
    }
    let mut set = BTreeSet::new();
    for f in files {
        // Evita cargar archivos enormes (fuentes CJK completas) solo por el nombre.
        if std::fs::metadata(&f).map(|m| m.len() > 80_000_000).unwrap_or(true) {
            continue;
        }
        if let Ok(data) = std::fs::read(&f) {
            for fam in families_in(&data) {
                let fam = fam.trim().to_string();
                if !fam.is_empty() && !fam.starts_with('.') {
                    set.insert(fam);
                }
            }
        }
    }
    set.into_iter().collect()
}

/// Tipografías instaladas en el equipo (nombres de familia, sin duplicados).
#[tauri::command]
pub async fn system_fonts() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(list).await.unwrap_or_default()
}

/// Una cara de tipografía del sistema (para buscarla por familia y estilo).
struct FaceEntry {
    family: String,
    bold: bool,
    italic: bool,
    path: PathBuf,
    index: u32,
}

fn index() -> &'static Vec<FaceEntry> {
    static INDEX: OnceLock<Vec<FaceEntry>> = OnceLock::new();
    INDEX.get_or_init(|| {
        let mut files = Vec::new();
        for d in font_dirs() {
            walk(&d, 3, &mut files);
        }
        let mut out = Vec::new();
        for f in files {
            if std::fs::metadata(&f).map(|m| m.len() > 80_000_000).unwrap_or(true) {
                continue;
            }
            let Ok(data) = std::fs::read(&f) else { continue };
            let n = ttf_parser::fonts_in_collection(&data).unwrap_or(1);
            for i in 0..n {
                let Ok(face) = ttf_parser::Face::parse(&data, i) else { continue };
                for id in [16u16, 1] {
                    let name = face.names().into_iter().filter(|n| n.name_id == id && n.is_unicode()).find_map(|n| n.to_string());
                    if let Some(name) = name {
                        out.push(FaceEntry { family: name.trim().to_lowercase(), bold: face.is_bold(), italic: face.is_italic() || face.is_oblique(), path: f.clone(), index: i });
                    }
                }
            }
        }
        out
    })
}

/// Archivo y número de cara de una familia con ese estilo exacto (negrita y cursiva), si está instalada.
pub fn find_face(family: &str, bold: bool, italic: bool) -> Option<(PathBuf, u32)> {
    let fam = family.trim().to_lowercase();
    index().iter().find(|e| e.family == fam && e.bold == bold && e.italic == italic).map(|e| (e.path.clone(), e.index))
}

/// Bytes de una tipografía instalada para incrustarla en un PDF: los primeros 4 bytes son el número de cara
/// (little endian) y el resto, el archivo. Solo sirve archivos de las carpetas de tipografías del sistema.
#[tauri::command]
pub async fn font_file(family: String, bold: bool, italic: bool) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (path, idx) = find_face(&family, bold, italic).ok_or_else(|| "tipografía no encontrada".to_string())?;
        let len = std::fs::metadata(&path).map_err(|e| e.to_string())?.len();
        if len > 40_000_000 {
            return Err("tipografía demasiado grande".to_string());
        }
        let data = std::fs::read(&path).map_err(|e| e.to_string())?;
        let mut out = Vec::with_capacity(data.len() + 4);
        out.extend_from_slice(&idx.to_le_bytes());
        out.extend_from_slice(&data);
        Ok(tauri::ipc::Response::new(out))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_data_yields_no_families() {
        assert!(families_in(b"no es una tipografia").is_empty());
    }

    #[test]
    fn unknown_family_is_not_found() {
        assert!(find_face("Familia que no existe 123", false, false).is_none());
    }

    #[test]
    fn list_does_not_panic_and_is_sorted_unique() {
        let l = list();
        let mut s = l.clone();
        s.sort();
        s.dedup();
        assert_eq!(l, s);
    }
}
