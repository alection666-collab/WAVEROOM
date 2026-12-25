# WAVECORE native audio foundation

This folder contains the first native audio-engine slice for WAVEROOM.

## Current scope

- Windows x64 native host using WASAPI.
- Independent cue voices that can play concurrently.
- WAV, MP3 and FLAC decoding through miniaudio.
- Per-cue gain, looping and scheduled gain fades.
- Preloaded cue mode (LOAD) and disk-streamed mode (LOAD_STREAM).
- Play, pause, stop, seek and duration/position reporting.
- Engine-wide STOPALL for the Panic Stop control.
- Line-based stdin command protocol with JSON-lines responses on stdout.

This is an engine foundation, not a finished concert playback system. It has not yet been validated on the target laptop or a live sound rig. Do not use this first build for a performance-critical show.

## Build on Windows 11

Requirements:
- Visual Studio 2022 with the Desktop development with C++ workload.
- CMake 3.22 or newer.
- Git available to CMake for the pinned miniaudio source archive.

From the repository root:

    cmake -S native/wavecore -B build/wavecore -A x64
    cmake --build build/wavecore --config Release

The executable is:

    build/wavecore/Release/wavecore-host.exe

The project pins miniaudio to commit 877ea4a7c2601c7b0f2a44e83dfac42e6470fea6 (upstream version 0.11.26). miniaudio is available under the public-domain or MIT No Attribution licence.

## Command protocol

See PROTOCOL.md for the complete line-based command list.

Short cues can be decoded into memory before GO. Long music beds can be streamed from disk. Pause retains the cursor; Stop rewinds the cue. STOPALL stops and rewinds every loaded native cue.

## Deliberate limitations

- miniaudio exposes WASAPI on Windows; it does not provide an ASIO backend in this build.
- ASIO is not simulated or silently mapped to WASAPI. A separate backend decision and implementation are required.
- MIDI input, multi-device clock synchronization, cue groups, wait/timer commands, show-file format and per-cue output routing are not implemented yet.
- No claim of sample-accurate or stage-safe playback is made.
- The UI bridge is in src/wavecore/bridge.ts and is connected only by the Windows Electron preload.
- The existing WAVEROOM web RADIO playback path remains untouched.

## Licensing note

miniaudio is used under its permissive public-domain / MIT No Attribution option. JUCE is not included. JUCE framework modules are dual-licensed under AGPLv3 or a commercial licence; choosing it later requires a deliberate licensing decision.
