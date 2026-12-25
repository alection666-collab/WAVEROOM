# WAVECORE native audio foundation

This folder contains the first native audio-engine slice for WAVEROOM.

## Current scope

- Windows x64 native host.
- WASAPI backend.
- Independent cue voices that can play concurrently.
- WAV, MP3 and FLAC decoding through miniaudio.
- Per-cue gain, looping and scheduled gain fades.
- Preloaded cue mode (LOAD) and disk-streamed mode (LOAD_STREAM).
- Line-based stdin command protocol with JSON-lines responses on stdout.

This is an engine foundation, not a finished concert playback system. It has not yet been validated on the target laptop or a live sound rig. Do not use this first build for a performance-critical show.

## Build on Windows 11

Requirements:
- Visual Studio 2022 with the Desktop development with C++ workload.
- CMake 3.22 or newer.
- Git available to CMake for the pinned miniaudio source.

From the repository root:

    cmake -S native/wavecore -B build/wavecore -A x64
    cmake --build build/wavecore --config Release

The executable is:

    build/wavecore/Release/wavecore-host.exe

The project pins miniaudio to commit 877ea4a7c2601c7b0f2a44e83dfac42e6470fea6 (upstream version 0.11.26). miniaudio is available under the public-domain or MIT No Attribution licence.

## Command protocol v1

The host reads one command per stdin line and writes one JSON object per stdout line.

    LOAD cue01 "C:/Show/Intro.wav"
    LOAD_STREAM music01 "C:/Music/Long-Track.flac"
    PLAY cue01
    FADE cue01 0.0 1.0 1500
    GAIN cue01 0.75
    LOOP cue01 1
    STATUS cue01
    STOP cue01
    UNLOAD cue01
    MASTER 0.8
    QUIT

LOAD decodes the file before returning, which is preferable for short show cues. LOAD_STREAM streams from disk and is intended for long music files. Gain values are linear and clamped to 0.0–2.0.

The protocol is process-friendly: a future Electron desktop shell can launch wavecore-host.exe, send commands through stdin, and consume JSON-lines from stdout. The GitHub Pages/PWA build does not launch native processes.

## Deliberate limitations

- miniaudio exposes WASAPI on Windows; it does not provide an ASIO backend in this build.
- ASIO is not simulated or silently mapped to WASAPI. A separate backend decision and implementation are required.
- No MIDI input, multi-device clock synchronization, cue groups, stop-all/panic policy, or show-file format is implemented yet.
- No claim of sample-accurate or stage-safe playback is made.
- The UI bridge contract is in src/wavecore/bridge.ts; it is not wired into the browser player yet.
- The existing WAVEROOM web audio path remains untouched.

## Licensing note

miniaudio is used under its permissive public-domain / MIT No Attribution option. JUCE is not included. JUCE framework modules are dual-licensed under AGPLv3 or a commercial licence; choosing it later requires a deliberate licensing decision.
