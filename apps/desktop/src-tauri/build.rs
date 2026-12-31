fn main() {
    // whisper.cpp (Metal) usa `@available`, que llama a `__isPlatformVersionAtLeast`. Esa función está en la
    // biblioteca de soporte de clang, que Rust no enlaza: sin esto la app no enlaza en Mac con chip Apple.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rustc-link-arg={}", clang_runtime());
        // La app abre desde macOS 11 y ScreenCaptureKit no existe antes del 12.3: enlace débil para que no se cierre.
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ScreenCaptureKit");
    }
    tauri_build::build()
}

fn clang_runtime() -> String {
    let out = std::process::Command::new("xcrun")
        .args(["clang", "--print-resource-dir"])
        .output()
        .expect("no se pudo preguntar a clang dónde están sus bibliotecas (faltan las herramientas de Xcode)");
    let dir = String::from_utf8_lossy(&out.stdout);
    let lib = std::path::Path::new(dir.trim()).join("lib/darwin/libclang_rt.osx.a");
    assert!(lib.is_file(), "no existe {}", lib.display());
    lib.display().to_string()
}
