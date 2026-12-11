# RiaMusic Windows Shell (WebView2)

Shell Windows native berbasis WebView2 untuk menjalankan aplikasi RiaMusic secara offline dengan aset lokal (modular `app/`), mirip pendekatan `D:\CallMe\windows-app`.

## Isi
- `app/` — bundel aplikasi web modular lokal (salinan dari `../app/`).
- `src/RiaMusicShell.cs` — host WebView2 (WinForms) + bridge lokal (`window.RiaBridge`: pilih/otorisasi folder library, scan media, mapping playback).
- `tools/build-shell.ps1` — build **tanpa perlu install .NET runtime terpisah** (pakai `csc.exe` .NET Framework bawaan Windows, seperti CallMe).
- `src/RiaMusicShell.csproj` — opsi build via .NET SDK (alternatif).

## Prasyarat runtime (pengguna akhir)
- Windows 10/11 (dengan .NET Framework 4.x bawaan).
- **Microsoft Edge WebView2 Runtime** (umumnya sudah terpasang di Windows 10/11). Jika belum: https://developer.microsoft.com/microsoft-edge/webview2/

## Build (disarankan, seperti CallMe — tanpa install .NET runtime)
```powershell
# sinkronkan app terbaru
..\tools\sync-app.ps1 -Windows

# build cangkang + unduh/bundel WebView2 SDK bila perlu
powershell -ExecutionPolicy Bypass -File .\tools\build-shell.ps1
```
Output di folder `windows-shell`: `RiaMusic.exe`, `Microsoft.Web.WebView2.*.dll`, `runtimes\*\native\WebView2Loader.dll`, dan folder `app\`.

## Build alternatif (via .NET SDK)
```powershell
dotnet build .\src\RiaMusicShell.csproj -c Release
```
Output di `src\bin\Release\...` (membutuhkan runtime .NET yang sesuai pada target, kecuali dipublish self-contained).

## Distribusi
Paketkan untuk `landing/download/` (ZIP/installer): `RiaMusic.exe`, `Microsoft.Web.WebView2.*.dll`, `runtimes\**\WebView2Loader.dll`, dan folder `app\` utuh.

## Catatan
- Aplikasi dimuat offline dari mapping host virtual lokal ke folder `app/`.
- “Izin awal” di Windows diwujudkan sebagai pemilihan/otorisasi folder library pada first-run (disimpan lokal) agar scan & playlist tidak perlu dialog berulang.