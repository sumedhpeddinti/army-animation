# army animation (v1)

India Defence Stories: an Antigravity skill plus a low-spec three.js + Remotion engine that researches three
source-backed India defence-history stories, waits for you to pick one, and produces a 60–100 s vertical animated short
(Hinglish narration via Cartesia, identity reveal, sources slate). See **`.agents/skills/india-defence-stories/README.md`**
for setup and the first prompt.

Built on [mromidev/claude-animated-shorts](https://github.com/mromidev/claude-animated-shorts) (MIT, see `LICENSE`).
The upstream reference frames and contact sheets (`references/frames/`, `references/sheets/`) are **not** included here;
get them from the upstream repo if you need them.

---

## v3 — the 2D build (current)

This build replaces the 3D look with a **flat 2D vector renderer**, and changes three other things:

- **Renderer:** `studio/src/scene2d/` draws every shot with SVG/canvas — flat fills, ink outlines with
  silhouette/interior/detail weight, parallax camera moves (`push_in`, `snap_zoom`, `close_up`, `whip_pan`),
  contact shadows, and FX for fire (multi-tongue flames, embers, smoke, firelight spill), water, snow, rain and dust.
  Set `render.renderer` in `studio/ids.config.json` (or `--renderer 2d|3d`); the 3D path is still there.
- **Narration is one request.** `ids tts` sends the whole script to Cartesia once and gets a single continuous take;
  the returned word timestamps are aligned back onto the script lines so shot and caption timing stays exact.
  (The old per-line path survives as `narrateEpisode(..., { mode: "lines" })`.)
- **Story selection.** The daily three now follow the "one against odds" mould in
  `.agents/skills/india-defence-stories/references/story-pitches-and-scripting.md` §1b: one named person, sourced
  odds, a human stake, one turning point, a short quoted line, a verified honour. Gallantry citations are the
  preferred primary source.
- **Rendering on this box:** headless with an Intel iGPU, `angle`/`swiftshader`/`egl` fail with
  "Error creating WebGL context"; `vulkan` works (`IDS_GL=vulkan`).

Service uniforms are per-service in the asset library: Army olive, Air Force blue-grey, Navy whites.

---

## Upstream: Claude Animated Shorts

The free Claude skill from the video **"How to Make Viral Animated Shorts Using Claude (Full Workflow)"**.

It makes 55-70 s vertical animated story shorts: 2D characters in a colourful 3D world, with ink outlines, a painted town, lens blur, gliding cameras, a march score and sound effects. Everything is rendered with three.js inside Remotion on your own PC, with no AI video generator.

Proven on **The Bridge That Fell for a Song**, a 67 s short about the 1831 Broughton bridge.

## What's inside
| Path | What it is |
|---|---|
| `SKILL.md` | The skill: the full pipeline, every rule, every fix, and the final look values |
| `templates/bridge/` | The full source of the bridge short: world, characters, ink, lens blur, grade, story/camera |
| `templates/audio/` | The synthesized sound: SFX, march music, the mix with ducking and loudness |
| `templates/scripts/` | Stills, side-by-side sheets, shot merge and frame-by-frame QA helpers |
| `references/STYLE_BIBLE.md` | The script and visual formula measured from 20 reference shorts |
| `references/reports/` | Seven measured reports: motion, depth, textures, characters, lighting, outlines, grade |
| `references/frames/` | (not included in this repo: see upstream) 38 reference frames |
| `references/sheets/` | (not included in this repo: see upstream) 20 contact sheets |

## Install
1. Copy this folder to `~/.claude/skills/cartoon-3d-short/` (clone it there, or download the ZIP).
2. You need [Remotion](https://www.remotion.dev/) with `@remotion/three`, plus Node, Python 3 and ffmpeg.
3. In Claude Code, say: *"Use the cartoon short skill and make a short about …"*.

Claude then follows `SKILL.md`: topic and facts, then script, then voice, then the shot plan in `story.ts`, then stills, then renders. Agents check your frames against the reports and the frames, and you get the final 2K render and sound mix.

## Also in this repo: India Defence Stories (Antigravity skill)
A second, independent skill for **Google Antigravity** in `.agents/skills/india-defence-stories/`. It researches and pitches
three source-backed India defence-history stories, waits for you to choose one, then produces a 60–100 s vertical (9:16,
1080×1920, 30 fps) Hinglish documentary reel with Cartesia narration and a final identity reveal. Its low-spec engine
(unlit three.js, with no shadows or post-processing) lives in `studio/`, and episodes go in `productions/`.
Start with [the skill README](.agents/skills/india-defence-stories/README.md). The cartoon short skill above is unchanged.

## Notes
- Set `REMOTION_TMP` to a folder on a big drive. Every Remotion bundle copies `public/` (~1.3 GB) into the temp folder.
- Story, characters and voice should always be your own. Use the references for the look, not the content.

## License
The code and docs are MIT (see `LICENSE`). The reference frames are included for style study only.
