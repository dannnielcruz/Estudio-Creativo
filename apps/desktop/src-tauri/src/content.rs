//! Guardar sobre una dirección `content://` de Android.
//!
//! Ahí no hay ruta ni se puede reemplazar el archivo de golpe (escribir aparte y renombrar, como en
//! `cloud.rs`), así que se escribe encima con red de seguridad: se guarda en memoria lo que había,
//! se recorta a cero, se escribe, se sincroniza y se vuelve a leer. Solo es un éxito si lo leído es
//! idéntico a lo enviado; si no, se restaura el contenido anterior.

use std::fs::File;
use std::io::{self, Read, Write};

use tauri::ipc::Request;
use tauri::AppHandle;
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};

fn read_all(open: &dyn Fn() -> io::Result<File>) -> io::Result<Vec<u8>> {
    let mut out = Vec::new();
    open()?.read_to_end(&mut out)?;
    Ok(out)
}

fn put(open_write: &dyn Fn() -> io::Result<File>, open_read: &dyn Fn() -> io::Result<File>, bytes: &[u8]) -> io::Result<()> {
    let mut f = open_write()?;
    // Algunos proveedores ignoran el modo «truncar»: sin esto quedaría la cola del archivo viejo.
    // Los que entregan un tubo en vez de un archivo no admiten recortar ni sincronizar.
    let regular = f.metadata().map(|m| m.is_file()).unwrap_or(false);
    if regular {
        f.set_len(0)?;
    }
    f.write_all(bytes)?;
    f.flush()?;
    if regular {
        f.sync_all()?;
    }
    drop(f);
    if read_all(open_read)? != bytes {
        return Err(io::Error::other("el archivo no quedó completo"));
    }
    Ok(())
}

fn safe_write(open_write: &dyn Fn() -> io::Result<File>, open_read: &dyn Fn() -> io::Result<File>, bytes: &[u8]) -> Result<(), String> {
    // Un documento recién creado está vacío; si no se puede leer, tampoco hay nada que restaurar.
    let before = read_all(open_read).unwrap_or_default();
    let Err(e) = put(open_write, open_read, bytes) else { return Ok(()) };
    if before.is_empty() {
        return Err(format!("No se pudo guardar: {e}. El archivo nuevo puede haber quedado vacío: bórralo y vuelve a intentarlo. Tu trabajo sigue en la app."));
    }
    // Si no llegó a tocarse (sin permiso, por ejemplo), no hace falta reescribirlo.
    if read_all(open_read).is_ok_and(|now| now == before) || put(open_write, open_read, &before).is_ok() {
        Err(format!("No se pudo guardar: {e}. El archivo anterior se conservó."))
    } else {
        Err(format!("No se pudo guardar: {e}. Ese archivo puede haber quedado incompleto: usa «Guardar como». Tu proyecto sigue en la app."))
    }
}

/// Guarda el cuerpo en la dirección `x-uri` (codificada como URI).
#[tauri::command]
pub async fn content_write(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let raw = request.headers().get("x-uri").and_then(|v| v.to_str().ok()).ok_or("Falta la dirección.")?;
    let uri = percent_encoding::percent_decode_str(raw).decode_utf8().map_err(|e| e.to_string())?;
    let url = url::Url::parse(&uri).map_err(|e| e.to_string())?;
    if url.scheme() != "content" {
        return Err("Dirección no válida.".into());
    }
    let bytes = crate::ipc_body::take(&app, &request)?;
    let open = |write: bool| {
        let mut o = OpenOptions::new();
        o.read(!write).write(write).truncate(write);
        app.fs().open(FilePath::Url(url.clone()), o)
    };
    safe_write(&|| open(true), &|| open(false), &bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::{Path, PathBuf};

    fn tmp(name: &str, content: &[u8]) -> PathBuf {
        let p = std::env::temp_dir().join(format!("estudio-content-{}-{name}", std::process::id()));
        fs::write(&p, content).unwrap();
        p
    }
    fn read(p: &Path) -> impl Fn() -> io::Result<File> + '_ {
        move || File::open(p)
    }

    #[test]
    fn un_archivo_mas_corto_no_conserva_restos() {
        let p = tmp("corto", b"0123456789");
        // Como un proveedor que ignora «truncar».
        safe_write(&|| fs::OpenOptions::new().write(true).open(&p), &read(&p), b"abc").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"abc");
    }

    #[test]
    fn si_falla_a_la_mitad_restaura_el_anterior() {
        let p = tmp("mitad", b"proyecto anterior");
        let first = std::cell::Cell::new(true);
        let open_write = || {
            if first.replace(false) {
                // Recorta y luego no deja escribir (descriptor de solo lectura).
                fs::write(&p, b"pro")?;
                return File::open(&p);
            }
            fs::OpenOptions::new().write(true).truncate(true).open(&p)
        };
        let e = safe_write(&open_write, &read(&p), b"proyecto nuevo").unwrap_err();
        assert!(e.contains("se conservó"), "{e}");
        assert_eq!(fs::read(&p).unwrap(), b"proyecto anterior");
    }

    #[test]
    fn sin_permiso_no_toca_nada_y_no_dice_guardado() {
        let p = tmp("permiso", b"intacto");
        let denied = || Err(io::Error::from(io::ErrorKind::PermissionDenied));
        let e = safe_write(&denied, &read(&p), b"otro").unwrap_err();
        assert!(e.contains("se conservó"), "{e}");
        assert_eq!(fs::read(&p).unwrap(), b"intacto");
    }

    #[test]
    fn lo_escrito_en_otro_sitio_no_cuenta_como_guardado() {
        let p = tmp("otro", b"");
        let elsewhere = tmp("sumidero", b"");
        let e = safe_write(&|| fs::OpenOptions::new().write(true).open(&elsewhere), &read(&p), b"datos").unwrap_err();
        assert!(e.contains("no quedó completo"), "{e}");
    }
}
