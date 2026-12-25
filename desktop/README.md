# WAVEROOM Desktop

WAVEROOM Desktop uses the same React UI as the browser/PWA edition and launches the WAVECORE native audio host on Windows x64.

## Install development dependencies

From the repository root:

    npm install
    npm install --prefix desktop

## Build and run the Windows native engine

    cmake -S native/wavecore -B build/wavecore -A x64
    cmake --build build/wavecore --config Release

## Run the desktop app in development

    npm run dev:desktop

The desktop shell expects the native binary at build/wavecore/Release/wavecore-host.exe. You can override that location with WAVECORE_HOST_PATH.

## Build the desktop renderer

    npm run build:desktop

The desktop renderer uses desktop.html and a relative asset base. It intentionally does not register the browser service worker.

## Create the Windows x64 installer

    npm --prefix desktop run dist

The NSIS installer is written to release/. GitHub Actions also publishes the installer as a downloadable workflow artifact.

## Security model

- Renderer Node.js integration is disabled.
- Context isolation and sandboxing are enabled.
- The preload exposes only typed WAVEROOM operations.
- The renderer cannot execute arbitrary shell commands or spawn processes.
- The native host accepts a strict line protocol and validates cue IDs and supported audio file types in the desktop main process.

The browser/PWA edition remains separate and never tries to launch WAVECORE.
