//! El lienzo en un monitor externo de Android (`scripts/android/ExternalMonitor.kt`). En escritorio no hace nada:
//! allí ya se puede abrir otra ventana.

/// `action`: "status", "start", "frame" (con JPEG en base64) o "stop". `Ok(false)` = no hay monitor.
/// Es `async` para no bloquear el hilo de la interfaz mientras Android responde.
#[tauri::command]
pub async fn external_monitor(window: tauri::WebviewWindow, action: String, data: String) -> Result<bool, String> {
    if !matches!(action.as_str(), "status" | "start" | "frame" | "stop") || data.len() > 8_000_000 {
        return Err("Petición no válida".into());
    }
    apply(window, action, data)
}

#[cfg(target_os = "android")]
fn apply(window: tauri::WebviewWindow, action: String, data: String) -> Result<bool, String> {
    use jni::objects::{JClass, JValue};
    let (tx, rx) = std::sync::mpsc::channel();
    window
        .with_webview(move |webview| {
            webview.jni_handle().exec(move |env, activity, _| {
                let mut run = || -> jni::errors::Result<bool> {
                    let loader = env.call_method(activity, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?.l()?;
                    let name = env.new_string("app.estudiocreativo.desktop.ExternalMonitor")?;
                    let cls = env
                        .call_method(&loader, "loadClass", "(Ljava/lang/String;)Ljava/lang/Class;", &[JValue::Object(&name)])?
                        .l()?;
                    let action = env.new_string(&action)?;
                    let data = env.new_string(&data)?;
                    env.call_static_method(
                        JClass::from(cls),
                        "run",
                        "(Landroid/app/Activity;Ljava/lang/String;Ljava/lang/String;)Z",
                        &[JValue::Object(activity), JValue::Object(&action), JValue::Object(&data)],
                    )?
                    .z()
                };
                let result = run().unwrap_or_else(|_| {
                    let _ = env.exception_clear();
                    false
                });
                let _ = tx.send(result);
            });
        })
        .map_err(|e| e.to_string())?;
    rx.recv_timeout(std::time::Duration::from_secs(3)).map_err(|e| e.to_string())
}

#[cfg(not(target_os = "android"))]
fn apply(_window: tauri::WebviewWindow, _action: String, _data: String) -> Result<bool, String> {
    Ok(false)
}
