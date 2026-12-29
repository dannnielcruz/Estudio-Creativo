//! Autorización de Google Drive propia del sistema (tablet Android, ADR 0074). En Android no hay
//! llavero nativo ni inicio de sesión por navegador local: Google Play Services autoriza la app
//! (por su paquete y la huella de la llave de firma), custodia el permiso y entrega tokens de acceso
//! de corta duración. Aquí no se guarda ningún permiso duradero. La parte Java es `DriveAuth.kt`.

/// Cómo va el inicio de sesión que está en pantalla.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub enum Login {
    Pending,
    Token(String),
    Cancelled,
    Failed(String),
}

#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub enum NativeToken {
    Token(String),
    /// Google ya no da acceso sin preguntar: hay que volver a conectar.
    Reauth,
    Failed(String),
}

/// Lo que las pruebas sustituyen.
pub trait NativeAuth: Send + Sync {
    fn start(&self) -> Result<(), String>;
    fn poll(&self) -> Login;
    fn cancel(&self);
    /// Token para una cuenta ya autorizada, sin mostrar nada. Bloquea: llamar fuera del hilo asíncrono.
    fn token(&self, email: &str) -> NativeToken;
    fn clear(&self, token: &str);
}

/// El de esta plataforma, si tiene uno.
pub fn platform() -> Option<std::sync::Arc<dyn NativeAuth>> {
    #[cfg(target_os = "android")]
    {
        Some(std::sync::Arc::new(android::PlayServices))
    }
    #[cfg(not(target_os = "android"))]
    {
        None
    }
}

/// Llama `<class>.<method>(context[, arg]): String` de la app por JNI (DriveAuth.kt y CloudAuth.kt).
#[cfg(target_os = "android")]
pub(crate) fn call_static(class: &str, method: &str, arg: Option<&str>) -> Result<String, String> {
    use jni::objects::{JClass, JObject, JString, JValue};
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let context = unsafe { JObject::from_raw(ctx.context().cast()) };
    let mut run = || -> jni::errors::Result<String> {
        let loader = env.call_method(&context, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?.l()?;
        let name = env.new_string(format!("app.estudiocreativo.desktop.{class}"))?;
        let cls = env.call_method(&loader, "loadClass", "(Ljava/lang/String;)Ljava/lang/Class;", &[JValue::Object(&name)])?.l()?;
        let cls = JClass::from(cls);
        let r = match arg {
            Some(a) => {
                let a = env.new_string(a)?;
                env.call_static_method(cls, method, "(Landroid/content/Context;Ljava/lang/String;)Ljava/lang/String;", &[JValue::Object(&context), JValue::Object(&a)])?
            }
            None => env.call_static_method(cls, method, "(Landroid/content/Context;)Ljava/lang/String;", &[JValue::Object(&context)])?,
        }
        .l()?;
        Ok(env.get_string(&JString::from(r))?.into())
    };
    run().map_err(|e| {
        let _ = env.exception_clear();
        e.to_string()
    })
}

#[cfg(target_os = "android")]
mod android {
    use super::{Login, NativeAuth, NativeToken};

    pub struct PlayServices;

    fn call(method: &str, arg: Option<&str>) -> Result<String, String> {
        super::call_static("DriveAuth", method, arg).map_err(|e| format!("No se pudo usar la cuenta de Google de la tablet: {e}"))
    }

    impl NativeAuth for PlayServices {
        fn start(&self) -> Result<(), String> {
            call("start", None).map(drop)
        }
        fn poll(&self) -> Login {
            match call("status", None) {
                Err(e) => Login::Failed(e),
                Ok(s) if s == "pending" => Login::Pending,
                Ok(s) => match s.split_once(':') {
                    Some(("ok", t)) => Login::Token(t.into()),
                    Some(("error", m)) => Login::Failed(m.into()),
                    _ => Login::Cancelled,
                },
            }
        }
        fn cancel(&self) {
            let _ = call("cancel", None);
        }
        fn token(&self, email: &str) -> NativeToken {
            match call("token", Some(email)) {
                Err(e) => NativeToken::Failed(e),
                Ok(s) => match s.split_once(':') {
                    Some(("ok", t)) => NativeToken::Token(t.into()),
                    Some(("error", m)) => NativeToken::Failed(m.into()),
                    _ => NativeToken::Reauth,
                },
            }
        }
        fn clear(&self, token: &str) {
            let _ = call("clear", Some(token));
        }
    }
}
