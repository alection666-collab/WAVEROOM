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
| STOP <id> | Stop and return cue to the beginning |
| UNLOAD <id> | Release a cue |
| GAIN <id> <0..2> | Set cue gain |
| FADE <id> <from> <to> <ms> | Schedule a gain fade and start if stopped |
| LOOP <id> <0|1> | Enable/disable looping |
| STATUS <id> | Query the playing state and gain |
| MASTER <0..2> | Set master gain |
| QUIT | Stop the host cleanly |

## Response examples

    {"ok":true,"event":"ready","product":"WAVECORE","backend":"WASAPI","protocol":1}
    {"ok":true,"event":"cue_loaded","id":"cue01"}
    {"ok":false,"error":"Cue not found: cue01","id":"cue01"}

This is an internal v1 interface. The desktop preload will wrap it in typed promises; the React application must not access the child process directly.
