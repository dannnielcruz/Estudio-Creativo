# Variables para compilar el código C++ (whisper.cpp) para la tablet. Lo cargan build.sh y release.sh.
: "${NDK_HOME:?Falta NDK_HOME (carpeta del NDK de Android)}"
export CMAKE_TOOLCHAIN_FILE="$PWD/scripts/android/toolchain.cmake"
# La Tab S9 Ultra (y cualquier tablet reciente) tiene producto punto y coma flotante de 16 bits: varias veces más rápido.
export GGML_CPU_ARM_ARCH="armv8.2-a+dotprod+fp16"
# bindgen necesita las cabeceras de Android, no las del equipo que compila.
export BINDGEN_EXTRA_CLANG_ARGS="--sysroot=$NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/sysroot"
