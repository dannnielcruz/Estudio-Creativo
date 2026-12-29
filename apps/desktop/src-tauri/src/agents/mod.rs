//! Acceso de agentes a la app (ADR 0076): permisos, registro, el canal local y los comandos de la pantalla.
//! Apagado por defecto y en cada arranque: mientras la persona no lo encienda no existe ningún canal.
//! En Android no hay agentes locales: no se compila ni se registra nada de esto.

#[cfg(desktop)]
pub mod export;
#[cfg(desktop)]
mod grants;
#[cfg(desktop)]
mod listener;
#[cfg(desktop)]
pub mod log;
#[cfg(desktop)]
pub mod secret;
#[cfg(desktop)]
mod server;
#[cfg(desktop)]
mod app;
#[cfg(desktop)]
pub use app::*;
