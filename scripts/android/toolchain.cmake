# Toolchain de CMake para el código C++ de la tablet (whisper.cpp): el del NDK, fijado a arm64 y Android 8+.
set(ANDROID_ABI arm64-v8a)
set(ANDROID_PLATFORM android-26)
set(ANDROID_STL c++_shared)
include("$ENV{NDK_HOME}/build/cmake/android.toolchain.cmake")
