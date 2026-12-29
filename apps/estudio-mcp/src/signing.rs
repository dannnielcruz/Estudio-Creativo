//! Clave de firma del paquete de copia: 32 bytes en hexadecimal, creados la primera vez. Van al llavero del núcleo
//! (en memoria). Si la máquina no deja usarlo (un contenedor que bloquea `keyctl`), van a un archivo privado dentro de
//! la carpeta de copias: `.firma/` (700) con `semilla-<nombre>` (600). Ningún error ni registro lleva la clave.

use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{ErrorKind, Read, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};

/// La guarda en el llavero (o devuelve la que ya estaba). Falla si el núcleo no deja usarlo.
pub fn keyring(name: &str) -> Result<String, String> {
    let account = format!("firma-{name}");
    if let Ok(seed) = crate::secret::load(&account) {
        return Ok(seed);
    }
    crate::secret::save(&account, &new_seed()?)?;
    crate::secret::load(&account)
}

/// La clave y, si está en archivo, su ruta. Un archivo que ya existe manda: la identidad no cambia sola.
pub fn seed(folder: &Path, name: &str, keyring: fn(&str) -> Result<String, String>) -> Result<(String, Option<PathBuf>), String> {
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return Err("Nombre de firma no válido.".into());
    }
    let dir = folder.join(".firma");
    let path = dir.join(format!("semilla-{name}"));
    let missing = matches!(fs::symlink_metadata(&path), Err(e) if e.kind() == ErrorKind::NotFound);
    if missing {
        if let Ok(seed) = keyring(name) {
            return Ok((seed, None));
        }
    }
    private_dir(&dir)?;
    if missing {
        create(&path)?;
    }
    Ok((read(&path)?, Some(path)))
}

fn new_seed() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut bytes)).map_err(|e| e.to_string())?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Nuestra, sin permisos para nadie más.
fn private(meta: &fs::Metadata) -> bool {
    // SAFETY: no recibe argumentos ni falla.
    meta.uid() == unsafe { libc::geteuid() } && meta.mode() & 0o077 == 0
}

fn private_dir(dir: &Path) -> Result<(), String> {
    match DirBuilder::new().mode(0o700).create(dir) {
        Err(e) if e.kind() != ErrorKind::AlreadyExists => return Err(format!("No se pudo crear {}: {e}", dir.display())),
        _ => {}
    }
    let meta = fs::symlink_metadata(dir).map_err(|e| e.to_string())?;
    if !meta.is_dir() || !private(&meta) {
        return Err(format!("{} no es una carpeta privada (700, sin enlaces). Corrígela antes de firmar.", dir.display()));
    }
    Ok(())
}

/// Nace con 600 (no se cambia después) y nunca pisa ni sigue un enlace.
fn create(path: &Path) -> Result<(), String> {
    let seed = new_seed()?;
    let mut file = match OpenOptions::new().write(true).create_new(true).mode(0o600).custom_flags(libc::O_NOFOLLOW).open(path) {
        Ok(file) => file,
        Err(e) if e.kind() == ErrorKind::AlreadyExists => return Ok(()),
        Err(e) => return Err(format!("No se pudo crear {}: {e}", path.display())),
    };
    file.write_all(seed.as_bytes()).and_then(|()| file.sync_all()).map_err(|e| {
        let _ = fs::remove_file(path);
        format!("No se pudo guardar la clave: {e}")
    })
}

fn read(path: &Path) -> Result<String, String> {
    let refuse = || format!("{} no es un archivo privado (600, sin enlaces) con una clave válida.", path.display());
    let file = OpenOptions::new().read(true).custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK).open(path).map_err(|_| refuse())?;
    let meta = file.metadata().map_err(|_| refuse())?;
    if !meta.is_file() || !private(&meta) {
        return Err(refuse());
    }
    let mut seed = String::new();
    file.take(65).read_to_string(&mut seed).map_err(|_| refuse())?;
    if seed.len() != 64 || !seed.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(refuse());
    }
    Ok(seed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::{symlink, PermissionsExt};

    fn folder(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("firma-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir(&dir).unwrap();
        dir
    }
    fn blocked(_: &str) -> Result<String, String> {
        Err("Operation not permitted".into())
    }
    fn open(_: &str) -> Result<String, String> {
        Ok("ab".repeat(32))
    }
    fn mode(path: &Path) -> u32 {
        fs::metadata(path).unwrap().permissions().mode() & 0o777
    }
    fn chmod(path: &Path, mode: u32) {
        fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
    }

    #[test]
    fn con_llavero_no_escribe_nada() {
        let dir = folder("llavero");
        assert_eq!(seed(&dir, "a", open).unwrap(), ("ab".repeat(32), None));
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn sin_llavero_la_guarda_en_privado_y_la_conserva() {
        let dir = folder("archivo");
        let (first, path) = seed(&dir, "a", blocked).unwrap();
        let path = path.unwrap();
        assert_eq!((mode(path.parent().unwrap()), mode(&path)), (0o700, 0o600));
        assert_eq!(seed(&dir, "a", blocked).unwrap().0, first);
        // Aunque el llavero vuelva, la identidad no cambia.
        assert_eq!(seed(&dir, "a", open).unwrap().0, first);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn rechaza_permisos_abiertos_y_enlaces() {
        let dir = folder("abierto");
        let path = seed(&dir, "a", blocked).unwrap().1.unwrap();
        chmod(&path, 0o640);
        let error = seed(&dir, "a", blocked).unwrap_err();
        assert!(!error.contains(&fs::read_to_string(&path).unwrap()));
        chmod(&path, 0o600);
        chmod(path.parent().unwrap(), 0o750);
        assert!(seed(&dir, "a", blocked).is_err());
        chmod(path.parent().unwrap(), 0o700);

        let elsewhere = dir.join("fuera");
        fs::rename(&path, &elsewhere).unwrap();
        symlink(&elsewhere, &path).unwrap();
        assert!(seed(&dir, "a", blocked).is_err());
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
        fs::create_dir(dir.join("otra")).unwrap();
        symlink(dir.join("otra"), dir.join(".firma")).unwrap();
        assert!(seed(&dir, "a", blocked).is_err());
        assert!(seed(&dir, "../x", blocked).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
