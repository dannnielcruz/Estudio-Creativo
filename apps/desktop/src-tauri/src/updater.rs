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
pub async fn check(app: AppHandle, manual: bool) {
    use tauri_plugin_dialog::MessageDialogButtons;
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
            let a = app.clone();
            let msg = format!(
                "Hay una versión nueva de Estudio Creativo ({}). Tu proyecto se guarda solo antes de reiniciar. ¿Actualizar ahora?",
                update.version
            );
            let accepted = tauri::async_runtime::spawn_blocking(move || {
                a.dialog()
                    .message(msg)
                    .title("Actualización disponible")
                    .buttons(MessageDialogButtons::OkCancelCustom("Actualizar".into(), "Más tarde".into()))
                    .blocking_show()
            })
            .await
            .unwrap_or(false);
            if !accepted {
                return;
            }
            match update.download_and_install(|_, _| {}, || {}).await {
                Ok(()) => app.restart(),
                Err(e) => info(&app, MessageDialogKind::Error, &format!("No se pudo instalar la actualización: {e}")),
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
