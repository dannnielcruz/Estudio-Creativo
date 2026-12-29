//! Registro local de lo que hizo cada agente: hora, agente, proyecto, comando y resultado. Nunca secretos ni contenido.

use super::grants::write_private;
use serde::{Deserialize, Serialize};
use std::{fs, io, path::PathBuf};

const KEEP_SECONDS: u64 = 30 * 24 * 3600;
const MAX_BYTES: usize = 5 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize)]
pub struct Entry {
    pub at: u64,
    pub agent: String,
    pub project: String,
    pub command: String,
    pub result: String,
}

pub struct ActionLog(pub PathBuf);

impl ActionLog {
    /// Añade una línea y recorta lo que pase de 30 días o 5 MB (se quitan primero las más viejas).
    pub fn add(&self, entry: &Entry) -> io::Result<()> {
        let mut text = fs::read_to_string(&self.0).unwrap_or_default();
        text.push_str(&serde_json::to_string(entry)?);
        text.push('\n');
        let mut skip = text.len().saturating_sub(MAX_BYTES);
        let kept: String = text
            .split_inclusive('\n')
            .filter(|line| {
                if skip > 0 {
                    skip = skip.saturating_sub(line.len());
                    return false;
                }
                serde_json::from_str::<Entry>(line).is_ok_and(|e| e.at + KEEP_SECONDS > entry.at)
            })
            .collect();
        write_private(&self.0, kept.as_bytes())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guarda_30_dias() {
        let file = std::env::temp_dir().join(format!("estudio-log-{}", std::process::id()));
        let log = ActionLog(file.clone());
        let entry = |at, command: &str| Entry { at, agent: "sky".into(), project: "doc_1".into(), command: command.into(), result: "ok".into() };
        log.add(&entry(0, "vieja")).unwrap();
        log.add(&entry(KEEP_SECONDS + 1, "nueva")).unwrap();
        let text = fs::read_to_string(&file).unwrap();
        assert!(text.contains("nueva") && !text.contains("vieja"));
        fs::remove_file(file).unwrap();
    }
}
