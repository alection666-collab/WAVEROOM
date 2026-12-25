# WAVECORE host protocol v1

Transport: stdin/stdout of the native host process.

- One UTF-8 command per stdin line.
- One UTF-8 JSON object per stdout line.
- Standard error is reserved for diagnostics.
- The command process remains alive until QUIT or stdin closes.

## Commands

| Command | Meaning |
| --- | --- |
| LOAD <id> "<path>" | Decode a cue into memory |
| LOAD_STREAM <id> "<path>" | Stream a long file from disk |
| PLAY <id> | Start or resume a cue |
| PAUSE <id> | Pause and retain the current position |
| STOP <id> | Stop and return cue to the beginning |
| STOPALL | Stop and rewind every loaded cue |
| SEEK <id> <seconds> | Move the playback position |
| GAIN <id> <0..2> | Set cue gain |
| FADE <id> <from> <to> <ms> <start-if-stopped> | Schedule a gain fade; optional start flag is 0 or 1 |
| LOOP <id> <0|1> | Enable/disable looping |
| STATUS <id> | Query playing state, gain, position and duration |
| MASTER <0..2> | Set master gain |
| QUIT | Stop the host cleanly |

## Response examples

{"ok":true,"event":"ready","product":"WAVECORE","backend":"WASAPI","protocol":1}

{"ok":true,"event":"cue_loaded","id":"cue01"}

{"ok":true,"event":"cue_status","id":"cue01","playing":true,"gain":1,"positionSeconds":3.4,"durationSeconds":12.8}

{"ok":true,"event":"all_cues_stopped"}

This is an internal v1 interface. The desktop preload wraps it in typed promises; the React application must not access the child process directly.
