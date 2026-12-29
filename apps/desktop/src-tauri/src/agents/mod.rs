//! Acceso de agentes a la app (ADR 0076): permisos, registro y el canal local. Apagado por defecto: mientras nadie
//! llame a `server::Server::start` no existe ningún canal. La interfaz y el puente `estudio-mcp` llegan después.
#![allow(dead_code)] // todavía no lo conecta ningún comando de Tauri

pub mod grants;
pub mod log;
#[cfg(unix)]
pub mod server;
