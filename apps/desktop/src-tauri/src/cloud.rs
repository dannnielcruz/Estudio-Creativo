//! Nube "por carpeta": abrir y guardar proyectos `.estudio` en las carpetas que ya sincronizan
//! iCloud Drive, OneDrive, Dropbox y Google Drive (clientes de escritorio). No hay OAuth ni red:
//! el cliente de cada proveedor sube y baja los archivos; aquí solo se detectan las carpetas y se
//! lee/escribe con seguridad.
//!
//! * **Detección** (`detect`): rutas conocidas en macOS y Windows; función pura que se prueba con
//!   carpetas temporales.
//! * **Autorización** (`authorize`): el frontend nunca recibe acceso general al disco. Un comando
//!   solo actúa sobre rutas `.estudio` que estén dentro de una carpeta de nube detectada o dentro
//!   del alcance de `fs` (rutas elegidas por la persona en un diálogo o entregadas por el sistema).
//! * **Guardado atómico** (`atomic_write`): se escribe un temporal en la misma carpeta, se
//!   sincroniza a disco, se comprueba que el archivo destino no cambió desde que se abrió y
//!   se reemplaza con un `rename`. Un corte a mitad deja el archivo anterior intacto.
//! * **Conflictos**: la firma de un archivo es (mtime en microsegundos, tamaño). Si al guardar la
//!   firma actual no coincide con la que se vio al abrir, no se escribe y se devuelve `conflict`.

use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::AppHandle;
use tauri_plugin_fs::FsExt;

use crate::opener::is_project_path;

// ---------------------------------------------------------------------------------------------
// Detección de carpetas
// ---------------------------------------------------------------------------------------------

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct CloudFolder {
    pub id: String,
    /// `icloud` | `onedrive` | `dropbox` | `gdrive`
    pub provider: String,
    pub label: String,
    pub path: String,
}

/// Todo lo que la detección necesita saber del sistema (inyectable para pruebas).
#[derive(Default, Clone, Debug)]
pub struct Probe {
    pub home: PathBuf,
    /// Rutas de variables de entorno de Windows (`OneDrive`, `OneDriveConsumer`, `OneDriveCommercial`).
    pub onedrive_env: Vec<PathBuf>,
    /// Archivos `info.json` de Dropbox (`%APPDATA%\Dropbox`, `%LOCALAPPDATA%\Dropbox`, `~/.dropbox`).
    pub dropbox_info: Vec<PathBuf>,
    /// Raíces de unidades de Windows donde buscar la unidad virtual de Google Drive (`G:\`).
    pub drive_roots: Vec<PathBuf>,
}

impl Probe {
    /// Datos reales del sistema actual.
    pub fn system() -> Option<Probe> {
        let home = home_dir()?;
        let env_path = |k: &str| std::env::var_os(k).map(PathBuf::from).filter(|p| !p.as_os_str().is_empty());
        let onedrive_env = ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"].iter().filter_map(|k| env_path(k)).collect();
        let mut dropbox_info = vec![home.join(".dropbox").join("info.json")];
        for k in ["APPDATA", "LOCALAPPDATA"] {
            if let Some(p) = env_path(k) {
                dropbox_info.push(p.join("Dropbox").join("info.json"));
            }
        }
        let drive_roots = if cfg!(windows) { ('D'..='Z').map(|c| PathBuf::from(format!("{c}:\\"))).collect() } else { Vec::new() };
        Some(Probe { home, onedrive_env, dropbox_info, drive_roots })
    }
}

fn home_dir() -> Option<PathBuf> {
    let k = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    std::env::var_os(k).map(PathBuf::from).filter(|p| p.is_absolute())
}

fn child_dirs(dir: &Path) -> Vec<(String, PathBuf)> {
    let mut v: Vec<(String, PathBuf)> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_dir())
        .map(|e| (e.file_name().to_string_lossy().into_owned(), e.path()))
        .collect();
    v.sort();
    v
}

/// `Dropbox-Empresa` → `Empresa`; `OneDrive - Contoso` → `Contoso`; sin sufijo → `None`.
fn suffix_after(name: &str, prefix: &str) -> Option<String> {
    let rest = name.strip_prefix(prefix)?;
    let rest = rest.trim_matches(['-', ' ', '_', '(', ')']);
    if rest.is_empty() || rest.eq_ignore_ascii_case("personal") { None } else { Some(rest.to_string()) }
}

fn label(base: &str, suffix: Option<String>) -> String {
    match suffix {
        Some(s) => format!("{base} · {s}"),
        None => base.to_string(),
    }
}

/// Nombre que Google Drive para escritorio da a la unidad personal, según el idioma.
const MY_DRIVE: [&str; 2] = ["My Drive", "Mi unidad"];

/// Encuentra las carpetas de nube existentes. Sin duplicados (se comparan rutas canónicas).
pub fn detect(p: &Probe) -> Vec<CloudFolder> {
    let mut found: Vec<(String, String, PathBuf)> = Vec::new(); // (provider, label, path)
    let home = &p.home;
    let mut add = |provider: &str, label: String, path: PathBuf| {
        if path.is_dir() {
            found.push((provider.to_string(), label, path));
        }
    };

    // iCloud Drive
    add("icloud", "iCloud Drive".into(), home.join("Library/Mobile Documents/com~apple~CloudDocs"));
    add("icloud", "iCloud Drive".into(), home.join("iCloudDrive"));
    add("icloud", "iCloud Drive".into(), home.join("iCloud Drive"));

    // OneDrive
    for path in &p.onedrive_env {
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        add("onedrive", label("OneDrive", suffix_after(&name, "OneDrive")), path.clone());
    }
    // Carpetas de CloudStorage (macOS moderno) y de la raíz del perfil (Windows y macOS antiguo).
    let cloud_storage = home.join("Library/CloudStorage");
    for (name, path) in child_dirs(&cloud_storage) {
        if name.starts_with("OneDrive") {
            add("onedrive", label("OneDrive", suffix_after(&name, "OneDrive")), path);
        } else if name.starts_with("Dropbox") {
            add("dropbox", label("Dropbox", suffix_after(&name, "Dropbox")), path);
        } else if name.starts_with("GoogleDrive") {
            add("gdrive", label("Google Drive", suffix_after(&name, "GoogleDrive")), path);
        }
    }
    for (name, path) in child_dirs(home) {
        if name.starts_with("OneDrive") {
            add("onedrive", label("OneDrive", suffix_after(&name, "OneDrive")), path);
        } else if name.starts_with("Dropbox") {
            add("dropbox", label("Dropbox", suffix_after(&name, "Dropbox")), path);
        } else if name == "Google Drive" || name == "GoogleDrive" {
            add("gdrive", "Google Drive".into(), path);
        } else if let Some(prefix) = MY_DRIVE.iter().find(|d| name == **d || name.starts_with(&format!("{d} ("))) {
            // Google Drive en modo «duplicar archivos»: carpeta real en el perfil (una por cuenta).
            add("gdrive", label("Google Drive", suffix_after(&name, prefix)), path);
        }
    }

    // Dropbox: info.json indica la carpeta real aunque se haya movido.
    for info in &p.dropbox_info {
        if let Ok(text) = fs::read_to_string(info) {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
                for (key, name) in [("personal", None), ("business", Some("Empresa"))] {
                    if let Some(path) = v.get(key).and_then(|x| x.get("path")).and_then(|x| x.as_str()) {
                        add("dropbox", label("Dropbox", name.map(String::from)), PathBuf::from(path));
                    }
                }
            }
        }
    }

    // Google Drive para escritorio en Windows: unidad virtual con "My Drive" / "Mi unidad".
    for root in &p.drive_roots {
        if MY_DRIVE.iter().any(|d| root.join(d).is_dir()) {
            add("gdrive", "Google Drive".into(), root.clone());
        }
    }

    let rank = |p: &str| ["icloud", "onedrive", "dropbox", "gdrive"].iter().position(|x| *x == p).unwrap_or(9);
    found.sort_by_key(|(provider, label, _)| (rank(provider), label.clone()));
    let mut seen: Vec<PathBuf> = Vec::new();
    let mut out: Vec<CloudFolder> = Vec::new();
    for (provider, label, path) in found {
        let real = path.canonicalize().unwrap_or_else(|_| path.clone());
        if seen.contains(&real) {
            continue;
        }
        seen.push(real);
        let n = out.iter().filter(|f| f.provider == provider).count();
        out.push(CloudFolder { id: format!("{provider}-{n}"), provider, label, path: path.to_string_lossy().into_owned() });
    }
    out
}

// ---------------------------------------------------------------------------------------------
// Firmas y archivos
// ---------------------------------------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Stat {
    /// Fecha de modificación en microsegundos desde 1970.
    pub mtime: u64,
    pub size: u64,
}

pub fn stat_of(path: &Path) -> Option<Stat> {
    let m = fs::metadata(path).ok()?;
    if !m.is_file() {
        return None;
    }
    let mtime = m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_micros() as u64;
    Some(Stat { mtime, size: m.len() })
}

/// Qué firma debe tener hoy el archivo para poder reemplazarlo.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Expect {
    /// El archivo no debe existir (guardar un archivo nuevo).
    Absent,
    /// Debe seguir igual a como se leyó/escribió por última vez.
    Same(Stat),
    /// Reemplazar sin comprobar (la persona ya eligió sobrescribir).
    Force,
}

#[derive(Serialize, Debug, PartialEq, Eq)]
#[serde(tag = "status", rename_all = "lowercase")]
pub enum WriteOutcome {
    Ok { stat: Stat },
    /// El archivo cambió, apareció o desapareció desde la firma esperada. `current` = estado actual.
    Conflict { current: Option<Stat> },
}

fn temp_sibling(target: &Path) -> PathBuf {
    let name = target.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "proyecto".into());
    let nanos = std::time::SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    target.with_file_name(format!(".{name}.{}-{nanos}.tmp", std::process::id()))
}

fn conflict(expect: Expect, current: Option<Stat>) -> bool {
    match expect {
        Expect::Force => false,
        Expect::Absent => current.is_some(),
        Expect::Same(s) => current != Some(s),
    }
}

/// Escritura atómica con detección de conflicto. Ver la documentación del módulo.
pub fn atomic_write(target: &Path, bytes: &[u8], expect: Expect) -> std::io::Result<WriteOutcome> {
    // Comprobación previa barata: evita escribir un temporal enorme si ya hay conflicto.
    if conflict(expect, stat_of(target)) {
        return Ok(WriteOutcome::Conflict { current: stat_of(target) });
    }
    let tmp = temp_sibling(target);
    let written = (|| -> std::io::Result<()> {
        let mut f = fs::OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        Ok(())
    })();
    if let Err(e) = written {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    // Segunda comprobación justo antes de reemplazar (el sincronizador pudo tocar el archivo mientras escribíamos).
    let now = stat_of(target);
    if conflict(expect, now) {
        let _ = fs::remove_file(&tmp);
        return Ok(WriteOutcome::Conflict { current: now });
    }
    if let Err(e) = fs::rename(&tmp, target) {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    #[cfg(unix)]
    if let Some(dir) = target.parent() {
        if let Ok(d) = fs::File::open(dir) {
            let _ = d.sync_all();
        }
    }
    match stat_of(target) {
        Some(stat) => Ok(WriteOutcome::Ok { stat }),
        None => Err(std::io::Error::other("el archivo guardado no se puede leer")),
    }
}

// ---------------------------------------------------------------------------------------------
// Autorización
// ---------------------------------------------------------------------------------------------

/// `true` si `path` (ya canónica) está dentro de alguna de las raíces (también canónicas).
pub fn inside_roots(roots: &[PathBuf], path: &Path) -> bool {
    roots.iter().any(|r| path.starts_with(r))
}

fn canonical_roots() -> Vec<PathBuf> {
    Probe::system()
        .map(|p| detect(&p))
        .unwrap_or_default()
        .into_iter()
        .filter_map(|f| resolve(Path::new(&f.path)))
        .collect()
}

/// Quita el prefijo «verbatim» (`\\?\`) que Windows añade al canonizar: la interfaz compara las
/// rutas como texto con la de la carpeta de nube (migas de pan).
fn plain(path: PathBuf) -> PathBuf {
    let Some(s) = path.to_str() else { return path };
    if let Some(share) = s.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{share}"));
    }
    match s.strip_prefix(r"\\?\") {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => PathBuf::from(rest),
        _ => path,
    }
}

/// Para sistemas de archivos virtuales que no admiten canonizar (la unidad de Google Drive en
/// Windows): acepta la ruta tal cual solo si existe, es absoluta, sin `..` y sin enlaces.
fn literal(path: &Path) -> Option<PathBuf> {
    if !path.is_absolute() || path.components().any(|c| c == Component::ParentDir) {
        return None;
    }
    fs::symlink_metadata(path).ok()?;
    if path.ancestors().any(|a| fs::symlink_metadata(a).is_ok_and(|m| m.file_type().is_symlink())) {
        return None;
    }
    Some(path.components().collect())
}

/// Ruta real de algo que existe.
fn resolve(path: &Path) -> Option<PathBuf> {
    path.canonicalize().ok().or_else(|| literal(path)).map(plain)
}

/// Canónica de una ruta que puede no existir aún: se resuelve el directorio y se añade el nombre.
fn canonical_target(path: &Path) -> Option<PathBuf> {
    if let Some(real) = resolve(path) {
        return Some(real);
    }
    if fs::symlink_metadata(path).is_ok() {
        return None; // existe pero no se puede resolver (p. ej. un enlace roto)
    }
    let name = path.file_name()?;
    Some(resolve(path.parent()?)?.join(name))
}

fn bad_name(path: &Path) -> bool {
    path.file_name().map(|n| n.to_string_lossy().starts_with('.')).unwrap_or(true)
}

/// Resuelve y autoriza un archivo de proyecto. Devuelve la ruta real a usar.
pub(crate) fn authorize_file(app: &AppHandle, raw: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(raw);
    if !path.is_absolute() || !is_project_path(&path) || bad_name(&path) {
        return Err("Ruta no válida: solo archivos .estudio.".into());
    }
    let real = canonical_target(&path).ok_or("La carpeta no existe.")?;
    if inside_roots(&canonical_roots(), &real) || app.fs_scope().is_allowed(&path) || app.fs_scope().is_allowed(&real) {
        Ok(real)
    } else {
        Err("Esa ruta no está permitida. Elige el archivo con el selector.".into())
    }
}

/// Autoriza una carpeta: solo dentro de una carpeta de nube detectada.
fn authorize_dir(raw: &str) -> Result<PathBuf, String> {
    let real = resolve(Path::new(raw)).ok_or("La carpeta no existe.")?;
    if real.is_dir() && inside_roots(&canonical_roots(), &real) {
        Ok(real)
    } else {
        Err("Esa carpeta no está dentro de una carpeta de nube.".into())
    }
}

// ---------------------------------------------------------------------------------------------
// Listados
// ---------------------------------------------------------------------------------------------

#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub stat: Option<Stat>,
    /// iCloud: el archivo existe en la nube pero aún no se descargó a este equipo.
    pub placeholder: bool,
}

/// Contenido de una carpeta: subcarpetas y archivos `.estudio` (sin ocultos ni enlaces simbólicos).
pub fn list_dir(dir: &Path) -> Vec<Entry> {
    let mut out: Vec<Entry> = Vec::new();
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_symlink() {
            continue;
        }
        let path = e.path();
        let mut name = e.file_name().to_string_lossy().into_owned();
        if ft.is_dir() {
            if !name.starts_with('.') {
                out.push(Entry { name, path: path.to_string_lossy().into_owned(), is_dir: true, stat: None, placeholder: false });
            }
        } else if ft.is_file() {
            // iCloud deja ".Nombre.estudio.icloud" hasta descargar el archivo.
            let placeholder = name.starts_with('.') && name.ends_with(".estudio.icloud");
            let mut p = path.clone();
            if placeholder {
                name = name[1..name.len() - ".icloud".len()].to_string();
                p = path.with_file_name(&name);
            } else if name.starts_with('.') {
                continue;
            }
            if !is_project_path(Path::new(&name)) {
                continue;
            }
            let stat = if placeholder { None } else { stat_of(&path) };
            out.push(Entry { name, path: p.to_string_lossy().into_owned(), is_dir: false, stat, placeholder });
        }
    }
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    out
}

/// Proyectos `.estudio` bajo `root` (profundidad ≤ 4), más recientes primero, máximo `limit`.
pub fn scan(root: &Path, limit: usize) -> Vec<Entry> {
    const MAX_DEPTH: usize = 4;
    const MAX_VISITED: usize = 4000;
    let mut files: Vec<Entry> = Vec::new();
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    let mut visited = 0usize;
    while let Some((dir, depth)) = stack.pop() {
        for e in list_dir(&dir) {
            visited += 1;
            if visited > MAX_VISITED {
                stack.clear();
                break;
            }
            if e.is_dir {
                if depth < MAX_DEPTH {
                    stack.push((PathBuf::from(&e.path), depth + 1));
                }
            } else if !e.placeholder {
                files.push(e);
            }
        }
    }
    files.sort_by(|a, b| b.stat.map(|s| s.mtime).cmp(&a.stat.map(|s| s.mtime)));
    files.truncate(limit);
    files
}

// ---------------------------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------------------------

#[tauri::command]
pub fn cloud_folders() -> Vec<CloudFolder> {
    Probe::system().map(|p| detect(&p)).unwrap_or_default()
}

#[tauri::command]
pub fn cloud_list(path: String) -> Result<Vec<Entry>, String> {
    Ok(list_dir(&authorize_dir(&path)?))
}

#[tauri::command]
pub fn cloud_scan(path: String) -> Result<Vec<Entry>, String> {
    Ok(scan(&authorize_dir(&path)?, 12))
}

#[tauri::command]
pub fn project_stat(app: AppHandle, path: String) -> Result<Option<Stat>, String> {
    Ok(stat_of(&authorize_file(&app, &path)?))
}

/// Lee el archivo completo y lo devuelve como bytes (sin pasar por JSON).
#[tauri::command]
pub fn project_read(app: AppHandle, path: String) -> Result<Response, String> {
    let real = authorize_file(&app, &path)?;
    let bytes = fs::read(&real).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => "El archivo ya no existe.".to_string(),
        _ => format!("No se pudo leer el archivo: {e}"),
    })?;
    Ok(Response::new(bytes))
}

fn header(req: &Request<'_>, name: &str) -> Option<String> {
    req.headers().get(name)?.to_str().ok().map(String::from)
}

/// Guarda los bytes del cuerpo en `x-path`. `x-expect`: `absent`, `force` o `same` (con
/// `x-mtime` y `x-size` de la última firma conocida). El resultado dice si hubo conflicto.
#[tauri::command]
pub fn project_write(app: AppHandle, request: Request<'_>) -> Result<WriteOutcome, String> {
    let raw = header(&request, "x-path").ok_or("Falta la ruta.")?;
    let raw = percent_decode(&raw);
    let expect = match header(&request, "x-expect").as_deref() {
        Some("absent") => Expect::Absent,
        Some("force") => Expect::Force,
        Some("same") => {
            let n = |k: &str| header(&request, k).and_then(|v| v.parse::<u64>().ok());
            Expect::Same(Stat { mtime: n("x-mtime").ok_or("Falta x-mtime.")?, size: n("x-size").ok_or("Falta x-size.")? })
        }
        _ => return Err("x-expect no válido.".into()),
    };
    let InvokeBody::Raw(bytes) = request.body() else { return Err("El cuerpo debe ser binario.".into()) };
    let real = authorize_file(&app, &raw)?;
    atomic_write(&real, bytes, expect).map_err(|e| format!("No se pudo guardar: {e}"))
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("estudio-cloud-{}-{}", std::process::id(), name));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d.canonicalize().unwrap()
    }

    fn mk(p: &Path) {
        fs::create_dir_all(p).unwrap();
    }

    fn ids(v: &[CloudFolder]) -> Vec<(&str, &str)> {
        v.iter().map(|f| (f.provider.as_str(), f.label.as_str())).collect()
    }

    #[test]
    fn detecta_carpetas_en_mac() {
        let h = tmp("mac");
        mk(&h.join("Library/Mobile Documents/com~apple~CloudDocs"));
        mk(&h.join("Library/CloudStorage/OneDrive-Personal"));
        mk(&h.join("Library/CloudStorage/OneDrive-Contoso"));
        mk(&h.join("Library/CloudStorage/Dropbox"));
        mk(&h.join("Library/CloudStorage/GoogleDrive-ana@correo.com"));
        mk(&h.join("Documents")); // no es nube
        let got = detect(&Probe { home: h.clone(), ..Default::default() });
        assert_eq!(
            ids(&got),
            vec![
                ("icloud", "iCloud Drive"),
                ("onedrive", "OneDrive"),
                ("onedrive", "OneDrive · Contoso"),
                ("dropbox", "Dropbox"),
                ("gdrive", "Google Drive · ana@correo.com"),
            ]
        );
        assert_eq!(got[1].id, "onedrive-0");
        assert_eq!(got[2].id, "onedrive-1");
    }

    #[test]
    fn detecta_carpetas_en_windows_sin_duplicar() {
        let h = tmp("win");
        mk(&h.join("iCloudDrive"));
        mk(&h.join("OneDrive"));
        mk(&h.join("OneDrive - Contoso"));
        mk(&h.join("Dropbox"));
        mk(&h.join("Dropbox (Empresa)"));
        let drive = tmp("win-g");
        mk(&drive.join("My Drive"));
        let info = h.join("info.json");
        fs::write(
            &info,
            format!(r#"{{"personal":{{"path":"{}"}}}}"#, h.join("Dropbox").to_string_lossy().replace('\\', "\\\\")),
        )
        .unwrap();
        let got = detect(&Probe {
            home: h.clone(),
            onedrive_env: vec![h.join("OneDrive")], // repetida con la carpeta del perfil
            dropbox_info: vec![info, h.join("no-existe.json")],
            drive_roots: vec![drive.clone(), h.join("X:")],
        });
        assert_eq!(
            ids(&got),
            vec![
                ("icloud", "iCloud Drive"),
                ("onedrive", "OneDrive"),
                ("onedrive", "OneDrive · Contoso"),
                ("dropbox", "Dropbox"),
                ("dropbox", "Dropbox · Empresa"),
                ("gdrive", "Google Drive"),
            ]
        );
    }

    #[test]
    fn detecta_google_drive_duplicado_en_el_perfil() {
        let h = tmp("espejo");
        mk(&h.join("Mi unidad"));
        mk(&h.join("My Drive (ana@correo.com)"));
        mk(&h.join("My Driver")); // no es Google Drive
        let got = detect(&Probe { home: h, ..Default::default() });
        assert_eq!(ids(&got), vec![("gdrive", "Google Drive"), ("gdrive", "Google Drive · ana@correo.com")]);
    }

    #[test]
    fn quita_el_prefijo_verbatim_de_windows() {
        let p = |s: &str| plain(PathBuf::from(s)).to_string_lossy().into_owned();
        assert_eq!(p(r"\\?\G:\Mi unidad"), r"G:\Mi unidad");
        assert_eq!(p(r"\\?\UNC\servidor\recurso"), r"\\servidor\recurso");
        assert_eq!(p(r"\\?\Volume{abc}\x"), r"\\?\Volume{abc}\x");
        assert_eq!(p("/home/ana"), "/home/ana");
    }

    #[test]
    fn la_ruta_literal_exige_existir_sin_saltos_ni_enlaces() {
        let d = tmp("literal");
        mk(&d.join("sub"));
        assert_eq!(literal(&d.join("sub")), Some(d.join("sub")));
        assert_eq!(literal(&d.join("sub/..")), None);
        assert_eq!(literal(&d.join("no-existe")), None);
        assert_eq!(literal(Path::new("relativa")), None);
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(d.join("sub"), d.join("enlace")).unwrap();
            assert_eq!(literal(&d.join("enlace")), None);
        }
    }

    #[test]
    fn sin_nubes_devuelve_vacio() {
        let h = tmp("vacio");
        assert!(detect(&Probe { home: h, ..Default::default() }).is_empty());
    }

    #[test]
    fn solo_autoriza_dentro_de_las_raices() {
        let root = tmp("raiz");
        mk(&root.join("a"));
        let fuera = tmp("fuera");
        assert!(inside_roots(&[root.clone()], &root.join("a/p.estudio")));
        assert!(!inside_roots(&[root.clone()], &fuera.join("p.estudio")));
        // Un hermano con el mismo prefijo de texto no cuenta.
        let hermano = PathBuf::from(format!("{}-otro/p.estudio", root.display()));
        assert!(!inside_roots(&[root.clone()], &hermano));
        assert!(bad_name(Path::new("/x/.oculto.estudio")));
    }

    #[cfg(unix)]
    #[test]
    fn un_enlace_simbolico_no_escapa_de_la_raiz() {
        let root = tmp("enlace");
        let fuera = tmp("enlace-fuera");
        std::os::unix::fs::symlink(&fuera, root.join("salida")).unwrap();
        let real = canonical_target(&root.join("salida/p.estudio")).unwrap();
        assert!(!inside_roots(&[root.canonicalize().unwrap()], &real));
        // list_dir no sigue enlaces.
        assert!(list_dir(&root).is_empty());
    }

    #[test]
    fn guarda_archivo_nuevo_y_no_deja_temporales() {
        let d = tmp("nuevo");
        let f = d.join("p.estudio");
        let r = atomic_write(&f, b"uno", Expect::Absent).unwrap();
        let WriteOutcome::Ok { stat } = r else { panic!("{r:?}") };
        assert_eq!(fs::read(&f).unwrap(), b"uno");
        assert_eq!(stat.size, 3);
        let names: Vec<_> = fs::read_dir(&d).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names.len(), 1, "temporales sobrantes: {names:?}");
    }

    #[test]
    fn reemplaza_si_no_cambio_y_actualiza_la_firma() {
        let d = tmp("reemplaza");
        let f = d.join("p.estudio");
        let WriteOutcome::Ok { stat: s1 } = atomic_write(&f, b"uno", Expect::Absent).unwrap() else { panic!() };
        let WriteOutcome::Ok { stat: s2 } = atomic_write(&f, b"dos-largo", Expect::Same(s1)).unwrap() else { panic!() };
        assert_eq!(fs::read(&f).unwrap(), b"dos-largo");
        assert_eq!(s2.size, 9);
        assert_eq!(stat_of(&f), Some(s2));
    }

    #[test]
    fn detecta_cambio_externo_y_no_toca_el_archivo() {
        let d = tmp("cambio");
        let f = d.join("p.estudio");
        let WriteOutcome::Ok { stat: s1 } = atomic_write(&f, b"uno", Expect::Absent).unwrap() else { panic!() };
        fs::write(&f, b"cambiado por otro equipo").unwrap();
        let r = atomic_write(&f, b"mio", Expect::Same(s1)).unwrap();
        assert!(matches!(r, WriteOutcome::Conflict { current: Some(_) }), "{r:?}");
        assert_eq!(fs::read(&f).unwrap(), b"cambiado por otro equipo");
        let n = fs::read_dir(&d).unwrap().count();
        assert_eq!(n, 1, "no debe quedar temporal");
        // Sobrescribir a propósito sí funciona.
        assert!(matches!(atomic_write(&f, b"mio", Expect::Force).unwrap(), WriteOutcome::Ok { .. }));
        assert_eq!(fs::read(&f).unwrap(), b"mio");
    }

    #[test]
    fn detecta_archivo_borrado_y_archivo_que_ya_existe() {
        let d = tmp("borrado");
        let f = d.join("p.estudio");
        let WriteOutcome::Ok { stat } = atomic_write(&f, b"uno", Expect::Absent).unwrap() else { panic!() };
        // Guardar "nuevo" sobre uno existente: conflicto.
        assert!(matches!(atomic_write(&f, b"x", Expect::Absent).unwrap(), WriteOutcome::Conflict { current: Some(_) }));
        fs::remove_file(&f).unwrap();
        assert_eq!(atomic_write(&f, b"x", Expect::Same(stat)).unwrap(), WriteOutcome::Conflict { current: None });
        assert!(!f.exists());
    }

    #[test]
    fn si_falla_la_escritura_el_archivo_anterior_queda_intacto() {
        let d = tmp("falla");
        let f = d.join("p.estudio");
        let WriteOutcome::Ok { stat } = atomic_write(&f, b"original", Expect::Absent).unwrap() else { panic!() };
        // Carpeta inexistente: no se puede crear el temporal.
        let sin_carpeta = d.join("no-existe/p.estudio");
        assert!(atomic_write(&sin_carpeta, b"x", Expect::Absent).is_err());
        assert_eq!(fs::read(&f).unwrap(), b"original");
        assert_eq!(stat_of(&f), Some(stat));
    }

    #[test]
    fn lista_carpetas_y_proyectos_ignora_lo_demas() {
        let d = tmp("lista");
        mk(&d.join("Sub"));
        mk(&d.join(".oculta"));
        fs::write(d.join("B.estudio"), b"b").unwrap();
        fs::write(d.join("a.ESTUDIO"), b"a").unwrap();
        fs::write(d.join("nota.txt"), b"x").unwrap();
        fs::write(d.join(".tmp.estudio"), b"x").unwrap();
        fs::write(d.join(".Nube.estudio.icloud"), b"").unwrap();
        let got = list_dir(&d);
        let names: Vec<_> = got.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["Sub", "a.ESTUDIO", "B.estudio", "Nube.estudio"]);
        assert!(got[3].placeholder && got[3].stat.is_none());
        assert!(got[3].path.ends_with("Nube.estudio"));
    }

    #[test]
    fn escaneo_recursivo_ordena_por_reciente_y_omite_placeholders() {
        let d = tmp("escaneo");
        mk(&d.join("x/y"));
        fs::write(d.join("viejo.estudio"), b"v").unwrap();
        std::thread::sleep(std::time::Duration::from_millis(30));
        fs::write(d.join("x/y/nuevo.estudio"), b"n").unwrap();
        fs::write(d.join("x/.Nube.estudio.icloud"), b"").unwrap();
        let got = scan(&d, 10);
        let names: Vec<_> = got.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["nuevo.estudio", "viejo.estudio"]);
        assert_eq!(scan(&d, 1).len(), 1);
    }

    #[test]
    fn decodifica_porcentajes() {
        assert_eq!(percent_decode("/a%20b/%C3%B1.estudio"), "/a b/ñ.estudio");
        assert_eq!(percent_decode("C%3A%5Cx"), "C:\\x");
        assert_eq!(percent_decode("100%"), "100%");
    }
}
