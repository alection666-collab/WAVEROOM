# WAVECORE validation checklist

This checklist is for the first Windows-native validation pass.

## Build
- [ ] Configure the x64 CMake project on Windows 11.
- [ ] Build wavecore-host in Release mode.
- [ ] Confirm the host reports WASAPI as its selected backend.

## Playback
- [ ] Load and play one WAV cue.
- [ ] Load and play one MP3 cue.
- [ ] Load and play one FLAC cue.
- [ ] Start two independent cues and confirm concurrent playback.
- [ ] Test pause/resume without losing the playback position.
- [ ] Test seeking and duration/position reporting.
- [ ] Test cue gain and master gain.
- [ ] Test fade-in, fade-out and looping.
- [ ] Confirm STOP rewinds the cue to its beginning.
- [ ] Confirm STOPALL stops every active cue.
- [ ] Test Unicode filenames and paths with spaces.

## Device and stability
- [ ] Test the default Windows output device.
- [ ] Test device removal/reconnection behavior.
- [ ] Run a 60-minute playback soak test.
- [ ] Check CPU usage and audible glitches.
- [ ] Repeat tests on the actual show audio interface.

Do not approve live-show use until this checklist is completed on physical hardware. ASIO, MIDI and multi-output routing are not part of this first pass.
