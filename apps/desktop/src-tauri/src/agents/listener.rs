//! El canal por sistema: socket solo del usuario (Mac y Linux) o tubería con nombre (Windows).

use std::{io, path::Path};

#[cfg(unix)]
mod os {
    use super::*;
    use std::{fs, os::unix::fs::PermissionsExt, path::PathBuf};
    use tokio::net::{UnixListener, UnixStream};

    pub struct Listener(PathBuf);
    pub struct Incoming(UnixListener);

    impl Listener {
        pub fn bind(dir: &Path) -> io::Result<(Listener, Incoming)> {
            let socket = dir.join("mcp.sock");
            match fs::remove_file(&socket) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
            let listener = UnixListener::bind(&socket)?;
            fs::set_permissions(&socket, fs::Permissions::from_mode(0o600))?;
            Ok((Listener(socket), Incoming(listener)))
        }
        pub fn remove(&self) {
            let _ = fs::remove_file(&self.0);
        }
    }

    impl Incoming {
        pub async fn accept(&mut self) -> io::Result<UnixStream> {
            Ok(self.0.accept().await?.0)
        }
    }
}

#[cfg(windows)]
mod os {
    use super::*;
    use std::{ffi::c_void, fs, path::PathBuf};
    use tokio::net::windows::named_pipe::{NamedPipeServer, ServerOptions};
    use windows_sys::Win32::{
        Foundation::LocalFree,
        Security::{Authorization::ConvertStringSecurityDescriptorToSecurityDescriptorW, SECURITY_ATTRIBUTES},
    };

    /// `dir/pipe.txt` dice a `estudio-mcp` el nombre, que cambia cada vez que se enciende.
    pub struct Listener(PathBuf);
    pub struct Incoming {
        name: String,
        next: NamedPipeServer,
    }

    /// Solo el dueño (este usuario) puede abrir la tubería, y nunca desde otro equipo.
    fn create(name: &str, first: bool) -> io::Result<NamedPipeServer> {
        let sddl: Vec<u16> = "D:P(A;;GA;;;OW)\0".encode_utf16().collect();
        let mut descriptor: *mut c_void = std::ptr::null_mut();
        // SAFETY: `sddl` termina en cero; el descriptor lo reserva Windows y se libera abajo.
        if unsafe { ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.as_ptr(), 1, &mut descriptor, std::ptr::null_mut()) } == 0 {
            return Err(io::Error::last_os_error());
        }
        let mut attributes =
            SECURITY_ATTRIBUTES { nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32, lpSecurityDescriptor: descriptor, bInheritHandle: 0 };
        // SAFETY: `attributes` y el descriptor siguen vivos durante la llamada.
        let pipe = unsafe {
            ServerOptions::new()
                .first_pipe_instance(first)
                .reject_remote_clients(true)
                .create_with_security_attributes_raw(name, &mut attributes as *mut _ as *mut c_void)
        };
        // SAFETY: lo reservó la conversión de arriba y ya no se usa.
        unsafe { LocalFree(descriptor) };
        pipe
    }

    impl Listener {
        pub fn bind(dir: &Path) -> io::Result<(Listener, Incoming)> {
            let mut bytes = [0u8; 16];
            getrandom::getrandom(&mut bytes).map_err(|e| io::Error::other(e.to_string()))?;
            let random: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
            let name = format!(r"\\.\pipe\estudio-mcp-{random}");
            let next = create(&name, true)?;
            let file = dir.join("pipe.txt");
            fs::write(&file, &name)?;
            Ok((Listener(file), Incoming { name, next }))
        }
        pub fn remove(&self) {
            let _ = fs::remove_file(&self.0);
        }
    }

    impl Incoming {
        pub async fn accept(&mut self) -> io::Result<NamedPipeServer> {
            self.next.connect().await?;
            let next = create(&self.name, false)?;
            Ok(std::mem::replace(&mut self.next, next))
        }
    }
}

pub use os::Listener;
