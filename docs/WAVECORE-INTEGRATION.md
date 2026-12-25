# WAVEROOM + WAVECORE integration plan

## Product layout

WAVEROOM remains the product and the existing public web/PWA player remains available.

Planned workspaces:
- RADIO: existing Radio Browser catalog and station player.
- MUSIC: existing Audius/Funkwhale discovery plus a new local music library.
- SHOW: cue list, GO workflow, fades, timers, MIDI mapping and emergency stop.

WAVECORE is the native audio engine shared by the Windows desktop workspaces. It is not a replacement name for the existing WAVEROOM web app.

## Architecture boundary

1. React remains the UI layer.
2. A future Electron desktop shell hosts the same UI and exposes a narrow typed preload API.
3. The preload communicates with wavecore-host.exe over stdin/stdout.
4. WAVECORE owns native audio devices, cue voices, mixing, routing and timing.
5. The GitHub Pages/PWA version uses the current browser playback path and never attempts to launch a native process.

The initial typed UI boundary is src/wavecore/bridge.ts. The initial native process is under native/wavecore.

## Delivery sequence

### Foundation
- Keep the existing main branch and current deployed application unchanged.
- Create a feature branch for the native engine.
- Compile the first Windows x64 native host in CI.
- Verify playback, multiple simultaneous cues, fades and device behavior on the target Windows laptop.

### MUSIC
- Add local file indexing and metadata.
- Add folders, playlists, queue order, gapless transitions and DSP.
- Preserve the existing Audius/Funkwhale discovery catalog.

### SHOW
- Add show documents and ordered cue lists.
- Add GO, stop, pause, fade, wait/timer and cue grouping.
- Add MIDI input mapping and a global panic/stop-all action.
- Add output routing and per-cue output selection only after the backend supports it.

### Desktop packaging
- Add Electron only after the native host protocol and UI bridge pass local integration tests.
- Keep the browser/PWA edition working independently.

## Engineering constraints

- No changes to the current RADIO playback implementation during the native foundation phase.
- No ASIO claim until an ASIO backend is implemented and tested with a real driver.
- No claim of stage safety, sample-accurate timing or reliable multi-device synchronization until validated on physical hardware.
- Do not merge this branch into main until both the web build and Windows native build pass and the user has reviewed the result.
