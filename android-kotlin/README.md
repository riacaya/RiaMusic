# RiaMusic Android (Kotlin Shell)

Shell Android native berbasis Kotlin + WebView. UI/kode aplikasi dibundel secara lokal dari `../app/` (offline-first).

## Struktur
- `app/src/main/java/com/riacaya/riamusic/` — `MainActivity`, `Bridge` (`window.RiaBridge`), akses media/izin.
- `app/src/main/assets/app/` — salinan bundel aplikasi web (`app/` sumber kanonik di root repo).
- `app/src/main/res/` — resource Android.

## Sinkronisasi aset app
Setiap kali `../app/` berubah, salin isinya ke `app/src/main/assets/app/` sebelum build (atau gunakan skrip sync di `../tools/` bila tersedia):

```powershell
Remove-Item -Recurse -Force .\app\src\main\assets\app -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force .\app\src\main\assets\app | Out-Null
Copy-Item -Recurse -Force ..\app\* .\app\src\main\assets\app\
```

## Build
Buka proyek ini di Android Studio / gunakan Gradle dengan JDK & Android SDK yang sesuai (`compileSdk 35`, `minSdk 23`/sesuai kebutuhan).

Bridge JS yang tersedia untuk web: `window.RiaBridge` (platform, capabilities, requestMediaPermission, getMediaPermissionStatus, scanMedia, pickAudio/pickVideo/pickFolder, resolvePlayableUri, saveRecording). Implementasi scan/picker/playback dapat dikembangkan bertahap sesuai `../docs/RANCANGAN-ARSITEKTUR-KOTLIN.md`.
