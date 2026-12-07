# Audio and Cartesia narration

## Configuration
- Voice ID default: `6303e5fb-a0a7-48f9-bb1a-dd42c216dc5d` in `studio/ids.config.json → cartesia.voiceId`.
  Override per machine with the env var `CARTESIA_VOICE_ID`; model with `CARTESIA_MODEL_ID` (default `sonic-3`).
  `ids doctor` prints which voice ID is active and where it came from.
- API key: **only** the environment variable `CARTESIA_API_KEY`. Never put it in files, prompts, logs or commits.
  `ids doctor` reports only "present / missing".
  ```powershell
  $env:CARTESIA_API_KEY = "<key>"                                                  # this terminal
  [Environment]::SetEnvironmentVariable("CARTESIA_API_KEY", "<key>", "User")       # persistent (new terminal)
  ```
- API: `POST {baseUrl}/tts/sse` with `Authorization: Bearer <key>` and `Cartesia-Version: 2026-08-14`; body
  `{ model_id, transcript, voice: { mode: "id", id }, output_format: { container: "raw", encoding: "pcm_s16le",
  sample_rate: 44100 }, language: "hi", add_timestamps: true }` (+ `generation_config` for speed/emotion,
  `pronunciation_dict_id` if configured).

## Hinglish
- Write narration in **Roman script only**. Cartesia's Hindi voices read romanised Hindi with `language: "hi"`; mixing
  Devanagari with Roman text is not supported (the validator rejects Devanagari in a Hinglish script).
- English loanwords stay in English spelling ("relief team", "helicopter").
- Fix names and ranks with `script.pronunciation` (`{ term, say, note }`): the `say` spelling is substituted **only in the
  text sent to TTS** — captions keep the correct spelling.
- Aim for ~2.5 words/second; keep each line ≤ 240 characters so it is one natural breath group.

## Pipeline
```
ids review <ep> --reviewer "<name>"   # safety review must be current before paying for TTS
ids tts <ep>                          # ONE request for the whole script (single take, one audio file), then word
                                      # timestamps are mapped back onto the script lines; cached on the full transcript
ids timing <ep>                       # exact line times from Cartesia word timestamps → script + captions.srt
ids mix <ep>                          # gain to -14 LUFS + limiter (true peak ≤ -1.5 dBTP); licensed music ducked under voice
```
- Lines are synthesised separately and joined with a fixed 0.35 s gap (0.3 s lead-in). Editing one line re-synthesises only that line.
- Changing the script after narration invalidates it (`textHash`); `ids timing` refuses stale audio.
- Music is optional and must have `music.licence`; it is ducked by sidechain compression and faded out.

## When Cartesia is unavailable
- No key → `ids tts` exits **3 (BLOCKED)**, records a blocker on the episode, prints setup steps and the manual fallback.
  **No other voice is substituted.**
- Key rejected / quota / rate limit → BLOCKED with the server's message (key redacted).
- Manual fallback: generate the narration in the Cartesia playground with the same voice, save it as
  `voice/narration.wav`, then `ids tts <ep> --import voice/narration.wav` and `ids timing <ep> --estimate`. Estimated timing
  must be checked by eye; the final render requires `--allow-estimated-timing` to accept it.
- `--demo-placeholder` (Windows system voice) exists **only** for fictional fixtures to test the pipeline; it is refused for
  real episodes and burns a "DEMO PLACEHOLDER VOICE" banner into the video.

## Disclosure
The delivery description always states "Narration: AI voice (Cartesia)".
