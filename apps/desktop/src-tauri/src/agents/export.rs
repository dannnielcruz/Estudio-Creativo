//! Escritura de una exportación pedida por un agente: solo en la carpeta que la persona eligió al dar el permiso,
//! con un nombre sin rutas, sin pisar archivos y pasando por un temporal que se borra si algo falla.

use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};

pub const MAX_BYTES: usize = 200 * 1024 * 1024;
pub const MAX_IMPORT: u64 = 100 * 1024 * 1024;

/// Solo el nombre: sin separadores, sin puntos al principio y sin caracteres que Windows rechaza.
pub fn file_stem(requested: &str) -> String {
    let clean: String = requested.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { ' ' } else { c }).take(80).collect();
    let clean = clean.trim_matches(|c: char| c == '.' || c.is_whitespace());
    let reserved = ["con", "prn", "aux", "nul"].iter().any(|r| clean.eq_ignore_ascii_case(r))
        || (clean.len() == 4 && clean.is_char_boundary(3) && ["com", "lpt"].iter().any(|r| clean[..3].eq_ignore_ascii_case(r)));
    if clean.is_empty() || reserved {
        "Proyecto".into()
    } else {
        clean.into()
    }
}

/// Los bytes tienen que ser de verdad del formato pedido: la carpeta no es para escribir cualquier cosa.
pub fn decode(data: &str, extension: &str) -> Result<Vec<u8>, &'static str> {
    if data.len() / 4 * 3 > MAX_BYTES {
        return Err("La exportación pasa de 200 MB.");
    }
    let bytes = STANDARD.decode(data).map_err(|_| "La app devolvió una imagen ilegible.")?;
    let valid = match extension {
        "png" => bytes.starts_with(b"\x89PNG"),
        "jpg" => bytes.starts_with(b"\xff\xd8\xff"),
        "pdf" => bytes.starts_with(b"%PDF-"),
        "tif" => bytes.starts_with(b"II*\0") || bytes.starts_with(b"MM\0*"),
        "webp" => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"),
        "eps" => bytes.starts_with(b"%!PS"),
        "zip" => bytes.starts_with(b"PK\x03\x04"),
        "wav" => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WAVE"),
        "gif" => bytes.starts_with(b"GIF8"),
        "riv" => bytes.starts_with(b"RIVE"),
        "ics" => bytes.starts_with(b"BEGIN:VCALENDAR"),
        "psd" => bytes.starts_with(b"8BPS"),
        "svg" => bytes.starts_with(b"<svg") || bytes.starts_with(b"<?xml"),
        "mp4" => bytes.get(4..8) == Some(b"ftyp"),
        "webm" => bytes.starts_with(b"\x1a\x45\xdf\xa3"),
        _ => false,
    };
    if !valid {
        return Err("La app devolvió una imagen ilegible.");
    }
    Ok(bytes)
}

/// Lee un archivo de la carpeta de importación: solo un nombre suelto, que no salga de ella por un enlace.
pub fn read_import(folder: &Path, name: &str) -> Result<Vec<u8>, &'static str> {
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', ':']) {
        return Err("Da el nombre de un archivo de la carpeta, sin ruta.");
    }
    let missing = "Ese archivo no está en la carpeta autorizada.";
    let root = fs::canonicalize(folder).map_err(|_| missing)?;
    let real = fs::canonicalize(root.join(name)).map_err(|_| missing)?;
    if real.parent() != Some(root.as_path()) {
        return Err(missing);
    }
    let info = fs::metadata(&real).map_err(|_| missing)?;
    if !info.is_file() {
        return Err(missing);
    }
    if info.len() > MAX_IMPORT {
        return Err("El archivo pasa de 100 MB.");
    }
    fs::read(&real).map_err(|_| "No se pudo leer el archivo.")
}

/// Los archivos que hay para importar (solo nombres).
pub fn list_imports(folder: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| !n.starts_with('.'))
        .collect();
    names.sort();
    names.truncate(500);
    names
}

/// Archivo a medio escribir: si no se llega a publicar, desaparece.
pub struct Partial(PathBuf);

impl Partial {
    pub fn write(folder: &Path, bytes: &[u8]) -> io::Result<Partial> {
        let mut random = [0u8; 8];
        getrandom::getrandom(&mut random).map_err(|e| io::Error::other(e.to_string()))?;
        let path = folder.join(format!(".estudio-{:016x}.tmp", u64::from_le_bytes(random)));
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&path)?;
        let partial = Partial(path);
        file.write_all(bytes)?;
        file.sync_all()?;
        Ok(partial)
    }

    /// Le da su nombre definitivo, con un número detrás si ya existe. Devuelve el nombre usado.
    pub fn publish(self, folder: &Path, stem: &str, extension: &str) -> io::Result<String> {
        for n in 1..1000 {
            let name = if n == 1 { format!("{stem}.{extension}") } else { format!("{stem} ({n}).{extension}") };
            let target = folder.join(&name);
            // `symlink_metadata` también ve un enlace roto, que no se debe seguir ni pisar.
            if target.symlink_metadata().is_err() {
                fs::rename(&self.0, target)?;
                return Ok(name);
            }
        }
        Err(io::Error::other("Ya hay demasiados archivos con ese nombre."))
    }
}

impl Drop for Partial {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_sale_de_la_carpeta_ni_pisa() {
        for bad in ["../../.bashrc", "a/b", "c:\\windows\\x", "..", "CON", "com1", ""] {
            let stem = file_stem(bad);
            assert!(!stem.contains(['/', '\\', ':']) && !stem.starts_with('.') && !stem.is_empty(), "{bad} -> {stem}");
        }
        assert_eq!(file_stem("Cartel niñez"), "Cartel niñez");
        assert!(decode(&STANDARD.encode(b"#!/bin/sh"), "png").is_err());

        let folder = std::env::temp_dir().join(format!("estudio-export-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let bytes = decode(&STANDARD.encode(b"\x89PNG..."), "png").unwrap();
        for expected in ["a.png", "a (2).png"] {
            assert_eq!(Partial::write(&folder, &bytes).unwrap().publish(&folder, "a", "png").unwrap(), expected);
        }
        drop(Partial::write(&folder, &bytes).unwrap());
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 2);
        assert_eq!(list_imports(&folder), ["a (2).png", "a.png"]);
        assert_eq!(read_import(&folder, "a.png").unwrap(), bytes);
        for bad in ["../a.png", "/etc/passwd", "..", "no.png"] {
            assert!(read_import(&folder, bad).is_err(), "{bad}");
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/etc/hostname", folder.join("fuera.txt")).unwrap();
            assert!(read_import(&folder, "fuera.txt").is_err());
        }
        fs::remove_dir_all(folder).unwrap();
    }
}
