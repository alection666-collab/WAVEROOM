# WAVEROOM + WAVECORE integration plan

## Product layout

WAVEROOM remains the product. The browser/PWA edition retains the existing radio and online discovery catalog.

Planned workspaces:
- RADIO: existing Radio Browser catalog and station player.
- MUSIC: online Audius/Funkwhale discovery plus local file library.
- SHOW: cue stack, GO, fades, timers, MIDI mapping and emergency stop.

WAVECORE is the native audio engine shared by the Windows desktop workspaces. It is not a replacement name for the existing WAVEROOM web app.

## Implemented foundation

- Separate feature branch: feature/wavecore-native-foundation.
- Native C++ audio host built in Windows x64 CI.
- WASAPI backend with concurrent cue voices.
- WAV/MP3/FLAC load and disk-stream modes.
- Play, pause, stop, seek, gain, fades, looping and STOPALL protocol.
- Electron main/preload shell with context isolation and renderer sandbox.
- MUSIC local library and first SHOW cue-stack screen.
- Separate desktop renderer build using a relative asset base.

## Architecture boundary

1. React remains the UI layer.
2. Electron hosts the same UI in a Windows desktop window.
3. A narrow, typed preload API exposes audio operations to React.
4. The Electron main process launches wavecore-host.exe and communicates over stdin/stdout.
5. WAVECORE owns native audio devices and local cue playback.
6. GitHub Pages/PWA uses the current browser playback path and never launches a native process.

## Delivery sequence

### Current milestone
- Verify the Electron Windows x64 installer workflow.
- Validate local MUSIC playback and cue controls on the target Windows laptop.
- Keep the public main branch unchanged until the desktop preview is accepted.

### MUSIC
- Add folder scanning and metadata extraction.
- Add persistent library indexing, playlist import/export, gapless transitions and DSP.
- Preserve the existing Audius/Funkwhale discovery catalog.
- Move additional local playback functions to WAVECORE after verifying current browser RADIO continuity.

### SHOW
- Add show documents and ordered cue lists.
- Add wait/timer, cue grouping and per-cue fade curves.
- Add MIDI input mapping and a global panic/stop-all action.
- Add output routing and per-cue output selection only after the backend supports it.

### Desktop packaging
- Produce Windows x64 NSIS installer from GitHub Actions.
- Keep the browser/PWA edition working independently.

## Engineering constraints

- No changes to the current RADIO playback implementation during native integration.
- No ASIO claim until an ASIO backend is implemented and tested with a real driver.
- No claim of stage safety, sample-accurate timing or reliable multi-device synchronization until validated on physical hardware.
- Do not merge this branch into main until both the web build and Windows desktop build pass and the user has reviewed the result.
