//! Actualizaciones automáticas (solo con la característica `updater`, que se activa en las
//! compilaciones de publicación firmadas). Sin ella, la búsqueda manual lo explica.

use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

fn info(app: &AppHandle, kind: MessageDialogKind, text: &str) {
    let app = app.clone();
    let text = text.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog().message(text).title("Estudio Creativo").kind(kind).blocking_show();
    });
}

#[cfg(not(feature = "updater"))]
pub async fn check(app: AppHandle, manual: bool) {
    if manual {
        info(
            &app,
            MessageDialogKind::Info,
            "Esta compilación no tiene activadas las actualizaciones automáticas. Descarga la versión más reciente desde la página de versiones del proyecto.",
        );
    }
}

#[cfg(feature = "updater")]
async fn ask(app: &AppHandle, title: &str, text: String, yes: &str) -> bool {
    use tauri_plugin_dialog::MessageDialogButtons;
    let (app, title, yes) = (app.clone(), title.to_string(), yes.to_string());
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog().message(text).title(title).buttons(MessageDialogButtons::OkCancelCustom(yes, "Más tarde".into())).blocking_show()
    })
    .await
    .unwrap_or(false)
}

/// Deja todo guardado en todas las ventanas. `None` = no instalar (la persona ya sabe por qué).
#[cfg(feature = "updater")]
async fn save_everything(app: &AppHandle) -> Option<Vec<String>> {
    use crate::update_prep::{cancel, pause, round, Outcome};
    loop {
        // Dos vueltas: la segunda guarda lo que otra ventana le mandó a la principal durante la primera.
        let mut outcome = round(app, false).await;
        if matches!(outcome, Outcome::Ready(_)) {
            pause(std::time::Duration::from_millis(500)).await;
            outcome = round(app, false).await;
        }
        match outcome {
            Outcome::Ready(paths) => return Some(paths),
            Outcome::Failed(e) => {
                cancel(app);
                info(app, MessageDialogKind::Error, &format!("No se instaló la actualización porque tu trabajo no se pudo guardar. {e}"));
                return None;
            }
            Outcome::Busy(what) => {
                cancel(app);
                let text = format!("Todavía hay trabajo en curso: {what}. Actualizar ahora lo cortaría. ¿Esperar a que termine?");
                if !ask(app, "Actualización en espera", text, "Esperar").await {
                    return None;
                }
                while matches!(round(app, true).await, Outcome::Busy(_)) {
                    pause(std::time::Duration::from_secs(2)).await;
                }
                if !ask(app, "Actualización disponible", "El trabajo terminó. ¿Actualizar ahora?".into(), "Actualizar").await {
                    return None;
                }
            }
        }
    }
}

#[cfg(feature = "updater")]
pub async fn check(app: AppHandle, manual: bool) {
    use tauri_plugin_updater::UpdaterExt;

    let updater = match app.updater() {
        Ok(u) => u,
        Err(e) => {
            if manual {
                info(&app, MessageDialogKind::Error, &format!("No se pudo preparar la búsqueda de actualizaciones: {e}"));
            }
            return;
        }
    };
    match updater.check().await {
        Ok(Some(update)) => {
            let msg = format!(
                "Hay una versión nueva de Estudio Creativo ({}). Antes de reiniciar se guarda tu trabajo y al volver se reabre. ¿Actualizar ahora?",
                update.version
            );
            if !ask(&app, "Actualización disponible", msg, "Actualizar").await {
                return;
            }
            // Primero se descarga: así se guarda justo antes de instalar (en Windows el instalador cierra la app).
            let bytes = match update.download(|_, _| {}, || {}).await {
                Ok(b) => b,
                Err(e) => return info(&app, MessageDialogKind::Error, &format!("No se pudo descargar la actualización: {e}")),
            };
            let Some(paths) = save_everything(&app).await else { return };
            crate::update_prep::keep_paths(&app, &paths);
            match update.install(bytes) {
                Ok(()) => app.restart(),
                Err(e) => {
                    crate::update_prep::cancel(&app);
                    info(&app, MessageDialogKind::Error, &format!("No se pudo instalar la actualización: {e}"))
                }
            }
        }
        Ok(None) => {
            if manual {
                info(&app, MessageDialogKind::Info, "Ya tienes la versión más reciente.");
            }
        }
        Err(e) => {
            if manual {
                info(&app, MessageDialogKind::Error, &format!("No se pudo buscar actualizaciones: {e}"));
            }
        }
    }
}
