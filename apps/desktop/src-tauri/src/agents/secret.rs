//! Dónde queda el secreto de cada agente. Lo comparten la app y `estudio-mcp` (que incluye este archivo).
//!
//! En Mac y Windows, el llavero del sistema. En Linux, el llavero de usuario del núcleo: vive en memoria, nunca en
//! disco, y lo leen solo los procesos del mismo usuario, también los que no tienen llavero de sesión (una máquina
//! sin inicio de sesión gráfico). Se vacía al reiniciar el equipo: hay que volver a emparejar.

// Cada lado usa una parte: la app guarda y borra, el puente lee.
#![allow(dead_code, unused_imports)]

#[cfg(not(target_os = "linux"))]
mod system {
    const SERVICE: &str = "estudio-creativo-mcp";

    fn entry(agent: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, agent).map_err(|e| e.to_string())
    }
    pub fn save(agent: &str, secret: &str) -> Result<(), String> {
        entry(agent)?.set_password(secret).map_err(|e| e.to_string())
    }
    pub fn load(agent: &str) -> Result<String, String> {
        entry(agent)?.get_password().map_err(|e| e.to_string())
    }
    pub fn delete(agent: &str) -> Result<(), String> {
        entry(agent)?.delete_credential().map_err(|e| e.to_string())
    }
}

#[cfg(target_os = "linux")]
mod system {
    use std::ffi::{c_long, CString};

    // Valores de <linux/keyctl.h>.
    const PROCESS_KEYRING: c_long = -2;
    const USER_KEYRING: c_long = -4;
    const SETPERM: c_long = 5;
    const LINK: c_long = 8;
    const UNLINK: c_long = 9;
    const SEARCH: c_long = 10;
    const READ: c_long = 11;
    /// Quien la posee, todo; el mismo usuario, ver, leer y buscar; nadie más.
    const PERMISSIONS: c_long = 0x3f0b_0000;

    fn check(result: c_long) -> Result<c_long, String> {
        if result < 0 {
            Err(std::io::Error::last_os_error().to_string())
        } else {
            Ok(result)
        }
    }

    fn description(agent: &str) -> Result<CString, String> {
        CString::new(format!("estudio-creativo-mcp:{agent}")).map_err(|e| e.to_string())
    }

    fn find(agent: &str) -> Result<c_long, String> {
        let name = description(agent)?;
        // SAFETY: las dos cadenas terminan en cero y viven durante la llamada.
        check(unsafe { libc::syscall(libc::SYS_keyctl, SEARCH, USER_KEYRING, c"user".as_ptr(), name.as_ptr(), 0 as c_long) })
    }

    pub fn save(agent: &str, secret: &str) -> Result<(), String> {
        let name = description(agent)?;
        // Nace en el llavero del proceso (así se poseen sus permisos) y después se enlaza al del usuario.
        // SAFETY: punteros y longitud corresponden a `name` y `secret`, vivos durante las llamadas.
        unsafe {
            let key = check(libc::syscall(libc::SYS_add_key, c"user".as_ptr(), name.as_ptr(), secret.as_ptr(), secret.len(), PROCESS_KEYRING))?;
            check(libc::syscall(libc::SYS_keyctl, SETPERM, key, PERMISSIONS))?;
            check(libc::syscall(libc::SYS_keyctl, LINK, key, USER_KEYRING))?;
            check(libc::syscall(libc::SYS_keyctl, UNLINK, key, PROCESS_KEYRING))?;
        }
        Ok(())
    }

    pub fn load(agent: &str) -> Result<String, String> {
        let key = find(agent)?;
        let mut buffer = [0u8; 256];
        // SAFETY: el núcleo escribe como mucho `buffer.len()` bytes.
        let length = check(unsafe { libc::syscall(libc::SYS_keyctl, READ, key, buffer.as_mut_ptr(), buffer.len()) })? as usize;
        let bytes = buffer.get(..length).ok_or("Clave demasiado larga.")?;
        String::from_utf8(bytes.to_vec()).map_err(|e| e.to_string())
    }

    pub fn delete(agent: &str) -> Result<(), String> {
        let key = find(agent)?;
        // SAFETY: solo números.
        check(unsafe { libc::syscall(libc::SYS_keyctl, UNLINK, key, USER_KEYRING) }).map(|_| ())
    }
}

pub use system::{delete, load, save};

#[cfg(all(test, target_os = "linux"))]
mod tests {
    #[test]
    fn guarda_lee_y_borra_sin_tocar_el_disco() {
        let agent = format!("prueba-{}", std::process::id());
        super::save(&agent, "s3creto").unwrap();
        assert_eq!(super::load(&agent).unwrap(), "s3creto");
        super::delete(&agent).unwrap();
        assert!(super::load(&agent).is_err());
    }
}
