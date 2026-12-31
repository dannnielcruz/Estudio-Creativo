//! Qué agente puede hacer qué, sobre qué proyecto y hasta cuándo. Lo guarda Rust fuera del proyecto: nada escrito
//! dentro de un archivo puede cambiarlo. Del secreto solo se guarda la huella.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, io, path::{Path, PathBuf}};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Read,
    Propose,
    Edit,
    Export,
}

impl Level {
    /// Duración máxima: leer y proponer 7 días; lo que escribe, 8 horas.
    pub fn max_seconds(self) -> u64 {
        match self {
            Level::Read | Level::Propose => 7 * 24 * 3600,
            Level::Edit | Level::Export => 8 * 3600,
        }
    }
}

/// El proyecto se reconoce por id **y** ruta: una copia del archivo conserva el id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectRef {
    pub id: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Grant {
    pub agent_id: String,
    pub agent_name: String,
    pub project: ProjectRef,
    pub level: Level,
    secret_sha256: String,
    pub expires_at: u64,
    pub paused: bool,
    /// Carpeta elegida por la persona; solo en un permiso de exportar.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub export_dir: Option<String>,
    #[serde(default)]
    pub import_dir: Option<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Denied {
    /// No emparejado, revocado o secreto equivocado: no se distingue hacia fuera.
    NotPaired,
    Expired,
    Paused,
    LevelTooLow,
    OtherProject,
}

impl Denied {
    pub fn code(&self) -> &'static str {
        match self {
            Denied::NotPaired | Denied::Expired | Denied::Paused | Denied::LevelTooLow => "permission_denied",
            Denied::OtherProject => "project_not_found",
        }
    }
    pub fn message(&self) -> &'static str {
        match self {
            Denied::NotPaired => "Este agente no está emparejado.",
            Denied::Expired => "El permiso caducó.",
            Denied::Paused => "El acceso está en pausa.",
            Denied::LevelTooLow => "El permiso no alcanza para esto.",
            Denied::OtherProject => "El proyecto autorizado no está abierto.",
        }
    }
}

fn hash(secret: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(secret.as_bytes()))
}

fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |acc, (x, y)| acc | (x ^ y)) == 0
}

#[derive(Debug, Default)]
pub struct Grants {
    file: PathBuf,
    list: Vec<Grant>,
}

impl Grants {
    /// Sin archivo, o con un archivo ilegible, no hay ningún permiso.
    pub fn load(file: &Path) -> Self {
        let list = fs::read(file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Self { file: file.to_path_buf(), list }
    }

    pub fn list(&self) -> &[Grant] {
        &self.list
    }

    /// Emparejar otra vez al mismo agente sustituye el permiso y cambia el secreto. Devuelve el secreto **una** vez:
    /// quien llama lo guarda en el llavero del sistema y no lo enseña.
    pub fn pair(&mut self, agent_id: &str, agent_name: &str, project: ProjectRef, level: Level, seconds: u64, now: u64) -> io::Result<String> {
        let mut bytes = [0u8; 32];
        getrandom::getrandom(&mut bytes).map_err(|e| io::Error::other(e.to_string()))?;
        let secret = URL_SAFE_NO_PAD.encode(bytes);
        self.list.retain(|g| g.agent_id != agent_id);
        self.list.push(Grant {
            agent_id: agent_id.into(),
            agent_name: agent_name.into(),
            project,
            level,
            secret_sha256: hash(&secret),
            expires_at: now + seconds.min(level.max_seconds()),
            paused: false,
            export_dir: None,
            import_dir: None,
        });
        self.save()?;
        Ok(secret)
    }

    /// Solo vale para un permiso de exportar.
    pub fn set_export_dir(&mut self, agent_id: &str, folder: String) -> io::Result<()> {
        for g in self.list.iter_mut().filter(|g| g.agent_id == agent_id && g.level == Level::Export) {
            g.export_dir = Some(folder.clone());
        }
        self.save()
    }

    /// De dónde puede traer archivos a su copia. Exige poder editarla.
    pub fn set_import_dir(&mut self, agent_id: &str, folder: String) -> io::Result<()> {
        for g in self.list.iter_mut().filter(|g| g.agent_id == agent_id && g.level != Level::Read) {
            g.import_dir = Some(folder.clone());
        }
        self.save()
    }

    /// El agente creó un proyecto y la app lo abrió: su permiso pasa a ese, con la misma caducidad y carpetas.
    pub fn rebind(&mut self, agent_id: &str, project: ProjectRef) -> io::Result<()> {
        for g in self.list.iter_mut().filter(|g| g.agent_id == agent_id) {
            g.project = project.clone();
        }
        self.save()
    }

    pub fn revoke(&mut self, agent_id: &str) -> io::Result<()> {
        self.list.retain(|g| g.agent_id != agent_id);
        self.save()
    }

    pub fn set_paused(&mut self, agent_id: &str, paused: bool) -> io::Result<()> {
        for g in self.list.iter_mut().filter(|g| g.agent_id == agent_id) {
            g.paused = paused;
        }
        self.save()
    }

    /// Se llama en **cada** petición, así que revocar o pausar vale desde la siguiente.
    pub fn authorize(&self, agent_id: &str, secret: &str, need: Level, open: Option<&ProjectRef>, now: u64) -> Result<&Grant, Denied> {
        let grant = self
            .list
            .iter()
            .find(|g| g.agent_id == agent_id && same(&g.secret_sha256, &hash(secret)))
            .ok_or(Denied::NotPaired)?;
        if now >= grant.expires_at {
            return Err(Denied::Expired);
        }
        if grant.paused {
            return Err(Denied::Paused);
        }
        if grant.level < need {
            return Err(Denied::LevelTooLow);
        }
        if open != Some(&grant.project) {
            return Err(Denied::OtherProject);
        }
        Ok(grant)
    }

    /// Escribe a un temporal solo del usuario y lo renombra, para no dejar el archivo a medias.
    fn save(&self) -> io::Result<()> {
        let tmp = self.file.with_extension("tmp");
        write_private(&tmp, &serde_json::to_vec(&self.list)?)?;
        fs::rename(tmp, &self.file)
    }
}

pub(super) fn write_private(path: &Path, bytes: &[u8]) -> io::Result<()> {
    use io::Write;
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path)?.write_all(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project(path: &str) -> ProjectRef {
        ProjectRef { id: "doc_1".into(), path: path.into() }
    }

    #[test]
    fn permisos_por_agente_proyecto_nivel_y_caducidad() {
        let dir = std::env::temp_dir().join(format!("estudio-grants-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("agentes.json");
        let mut grants = Grants::load(&file);
        let open = project("/a.estudio");
        let secret = grants.pair("sky", "Sky", open.clone(), Level::Read, u64::MAX, 1000).unwrap();
        let ok = |g: &Grants, s: &str, need, open: &ProjectRef, now| g.authorize("sky", s, need, Some(open), now).map(|_| ());

        assert_eq!(ok(&grants, &secret, Level::Read, &open, 1001), Ok(()));
        assert_eq!(ok(&grants, "otro", Level::Read, &open, 1001), Err(Denied::NotPaired));
        assert_eq!(ok(&grants, &secret, Level::Edit, &open, 1001), Err(Denied::LevelTooLow));
        // Una copia del archivo (mismo id, otra ruta) no está autorizada.
        assert_eq!(ok(&grants, &secret, Level::Read, &project("/copia.estudio"), 1001), Err(Denied::OtherProject));
        // La duración pedida no pasa del máximo del nivel.
        assert_eq!(ok(&grants, &secret, Level::Read, &open, 1000 + 7 * 24 * 3600), Err(Denied::Expired));

        // El archivo no contiene el secreto y sobrevive a un reinicio.
        assert!(!fs::read_to_string(&file).unwrap().contains(&secret));
        let mut again = Grants::load(&file);
        again.set_paused("sky", true).unwrap();
        assert_eq!(ok(&again, &secret, Level::Read, &open, 1001), Err(Denied::Paused));
        let renewed = again.pair("sky", "Sky", open.clone(), Level::Read, 60, 1000).unwrap();
        assert_eq!(ok(&again, &secret, Level::Read, &open, 1001), Err(Denied::NotPaired));
        assert_eq!(ok(&again, &renewed, Level::Read, &open, 1001), Ok(()));
        again.revoke("sky").unwrap();
        assert_eq!(ok(&again, &renewed, Level::Read, &open, 1001), Err(Denied::NotPaired));

        fs::write(&file, "{dañado").unwrap();
        assert!(Grants::load(&file).list().is_empty());
        fs::remove_dir_all(dir).unwrap();
    }
}
