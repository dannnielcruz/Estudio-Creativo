//! Barras del sistema de Android en el modo de dibujo (`scripts/android/Immersive.kt`). En escritorio no hace nada.

#[tauri::command]
pub fn set_immersive(window: tauri::WebviewWindow, on: bool) -> Result<(), String> {
    apply(window, on)
}

#[cfg(target_os = "android")]
fn apply(window: tauri::WebviewWindow, on: bool) -> Result<(), String> {
    use jni::objects::{JClass, JValue};
    window
        .with_webview(move |webview| {
            webview.jni_handle().exec(move |env, activity, _| {
                let mut run = || -> jni::errors::Result<()> {
                    let loader = env.call_method(activity, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?.l()?;
                    let name = env.new_string("app.estudiocreativo.desktop.Immersive")?;
                    let cls = env
                        .call_method(&loader, "loadClass", "(Ljava/lang/String;)Ljava/lang/Class;", &[JValue::Object(&name)])?
                        .l()?;
                    env.call_static_method(
                        JClass::from(cls),
                        "set",
                        "(Landroid/app/Activity;Z)V",
                        &[JValue::Object(activity), JValue::Bool(on.into())],
                    )?;
                    Ok(())
                };
                if run().is_err() {
                    let _ = env.exception_clear();
                }
            });
        })
        .map_err(|e| e.to_string())
}

#[cfg(not(target_os = "android"))]
fn apply(_window: tauri::WebviewWindow, _on: bool) -> Result<(), String> {
    Ok(())
}
