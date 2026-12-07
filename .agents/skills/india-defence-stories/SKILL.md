---
name: india-defence-stories
description: Research, pitch and produce "India Defence Stories" — source-backed 60-100 s vertical (9:16, 1080x1920, 30 fps) animated documentary reels about India's armed forces, intelligence history, service personnel, rescues, aviation, naval and national-security history, narrated in Hinglish with Cartesia. Use when the user asks for defence/army/navy/air-force/military-history story ideas, "today's pitches", "3 stories", to make or continue an India Defence Stories episode, or to pick pitch 1/2/3. Two phases: (1) research and present EXACTLY three verified pitches, then STOP and wait; (2) after the user picks one, build dossier, claim ledger, script, storyboard, assets, narration, render, QA and delivery. Don't use for fiction, current operational intelligence, tactical or weapons instruction, or general (non-India-defence) videos.
---

# India Defence Stories

You (the agent running this skill — normally Google Antigravity) are the **researcher and producer**. The skill gives you rules, schemas, templates and a working engine in `studio/` (repo root). Do the research yourself, honestly; use the engine for everything mechanical (validation, gates, narration, rendering, QA).

Paths below are relative to the repository root (the folder that contains `.agents/` and `studio/`).

## Non-negotiable rules (read every time)
1. **Real stories only, never invented.** No invented incident, quote, dialogue, date, rank, place, motive, operation detail, identity or outcome. Uncertain → label it, attribute it, or leave it out. Full protocol: `references/research-and-sourcing.md`.
2. **Exactly three pitches, then STOP.** In discovery mode you present three distinct, source-backed pitches and end with a choice request. You do not script, generate, voice or render anything until the user names a pitch.
3. **Documentary boundaries.** No attack timelines or clock times, entry points, routes, positions, weapon makes/models, tactics, targeting, or step-by-step reconstruction of any real violent operation. No graphic injury, no glorifying violence, no dehumanising any nation, religion or community. See `references/safety-and-editorial-integrity.md`.
4. **Native vertical.** Every frame is designed for 9:16 at 1080x1920, 30 fps, 60-100 s total (including the reveal and source slate). Never build a landscape master and crop it.
5. **Low-spec rendering.** The target PC is a 3rd-gen Intel Core i3, 16 GB RAM, integrated graphics. The engine renders with no shadows, no post-processing and unlit materials. Never switch these on unless the user asks for the high-quality profile on a stronger machine.
6. **Mandatory identity reveal for single-person stories.** Reveal the verified name in the narration, then show a real, licensed photograph (the polaroid reveal; a credited hand-made illustration only if no photograph exists, never an AI-generated image), the period-correct designation and a one-line ID. Event and group stories end on a group, unit, place, platform or memorial instead. Never use a lookalike image.
7. **Secrets.** The Cartesia key comes only from the environment variable `CARTESIA_API_KEY`. Never print it, write it to a file, or put it in a prompt. The voice ID lives in `studio/ids.config.json` (default `6303e5fb-a0a7-48f9-bb1a-dd42c216dc5d`).
8. **Honest reporting.** Never say a source was read, a file was made, a check passed or audio was generated unless it actually happened. Report blocked steps as blocked.

## Mode 1 — Daily discovery (three pitches)
Trigger: "give me today's stories", "3 pitches", "find defence stories", "/india-defence-stories".

1. Read `productions/content-log.json` (topics already pitched or produced). Avoid repeats unless there is a genuinely new, sourced angle.
2. Research broadly. Aim for one **person-led** story, one **event / operation-history / aviation / naval / rescue** story, and one **lesser-known** story. At least two of the three must fit the "one against odds" mould in `references/story-pitches-and-scripting.md` §1b: one named individual, sourced odds, a human stake, one turning point, a short quotable line, a verified honour. Prefer gallantry citations as the primary source. This mix is a preference, not a quota: if one slot has no well-sourced candidate, substitute a different well-sourced story and explain why in `substitutionNote`.
3. For every candidate, **open and read** the sources (search snippets never count as sources). Record each claim's evidence status using the labels in `references/research-and-sourcing.md`. Record the **event date** separately from each source's **publication date**.
4. Create the batch file: `node studio/cli/ids.mjs pitches:new`. It prints `productions/pitches/<date>/pitch-batch.json`. Fill it in, following `resources/templates/story-pitch.md` for meaning and `resources/schemas/pitch-batch.schema.json` for structure.
5. Validate: `node studio/cli/ids.mjs validate productions/pitches/<date>/pitch-batch.json`. Fix every error. Treat warnings as real problems unless you can justify them.
6. Present: `node studio/cli/ids.mjs present productions/pitches/<date>/pitch-batch.json` prints the three pitches in the format of `references/story-pitches-and-scripting.md` §2 (ranked, sources as links with publication dates, event date, confidence, weak claims, reveal plan) and marks the batch `awaiting_selection`. Show that text to the user (you may add the risks in plain words).
7. End with exactly this kind of request: **"Which one should I make — 1, 2 or 3? (Or ask me to revise or replace a pitch.)"** Then **stop**. Do not continue in the same turn.

## Mode 2 — Production (only after the user picks)
Trigger: the user picks a pitch ("make 2", "go with the Saragarhi one").

Run the stages in order. Each `gate` command must pass before you start the stage it guards. Full stage detail: `references/production-workflow.md`.

| Stage | What you do | Engine command |
|---|---|---|
| 0 Approve | Record the user's exact words as the approval | `ids approve <batch.json> <pitchId> --user-said "<their words>"` |
| A Research lock | Finish the dossier and claim ledger in `episode.json` and `research-dossier.md` | `ids validate <episode.json>` |
| B Script | Write a 60-100 s script; every factual line maps to claim IDs | `ids gate <ep> script` → `ids lint <ep>` |
| C Storyboard | Timed 9:16 shots | `ids validate <ep>` |
| D Assets | Reuse the library; brief anything missing | `ids assets:find <query>` → `ids gate <ep> assets` |
| E Visuals | Generate only missing assets, with the connected tools | (record provenance in the asset JSON) |
| F Animation | Shots are rendered by the engine from `storyboard` | — |
| G Narration | Safety review of the final script, then Cartesia with the configured voice | fill `safetyReview` → `ids review <ep> --reviewer "<you>"` → `ids tts <ep>` → `ids timing <ep>` → `ids mix <ep>` |
| H Reveal | Final 5-12 s: person, or group/place/platform | checked by `validate` and `qa` |
| I Render | Preview first, then final | `ids render <ep> --profile preview` → review → `ids render <ep> --profile final` |
| J QA | Automatic checks plus your own frame review | `ids qa <ep>`; fix, re-render, repeat |
| K Deliver | MP4, script, dossier, ledger, storyboard, assets, captions, prompts, QA report | `ids deliver <ep>` |

`ids` means `node studio/cli/ids.mjs` (run `node studio/cli/ids.mjs doctor` once per session, and `help` for every command). `ids status` shows each episode's next step. Exit code 3 means BLOCKED (e.g. missing key): record it, continue independent stages, report it. `<ep>` is `productions/episodes/<episodeId>/episode.json`.

Stop and ask the user before:
- a paid generation call that is not already covered by the approved asset plan;
- publishing anything;
- using an image whose licence is unclear.

Otherwise continue through the stages without asking permission for each routine step. If a stage is blocked (no `CARTESIA_API_KEY`, an image tool is unavailable, a licence is unclear), record the blocker in `episode.json` → `blockers`, finish every independent stage, and report what is blocked.

## Script shape (summary — details in references/story-pitches-and-scripting.md)
- **0-3 s Hook:** an accurate curiosity line. No false premise.
- **3-15 s Context:** who, what, where, in broad terms.
- **15-60 s Story:** verified developments, stakes and the turning point. No operational blow-by-blow.
- **60-80 s Meaning:** consequence, why it matters, what is still uncertain.
- **Final 5-12 s Reveal:** "Aur is kahani ke kendra mein the… <naam>." / "Toh inka naam hai… <naam>." For event stories, close on the people, unit, place, memorial or platform.
- Natural, conversational **Hinglish in Roman script** by default. Add a pronunciation entry for every name, rank and place.
- Time the script against the **real narration audio** (`ids timing`), not a word count.

## Where things are
- `references/research-and-sourcing.md` — source hierarchy, evidence labels, claim ledger, worked check of the Ajit Doval "ear" anecdote.
- `references/story-pitches-and-scripting.md` — pitch format, ranking, script structure, reveal wording, Hinglish style.
- `references/safety-and-editorial-integrity.md` — documentary boundaries, attacks, public figures, maps, dramatisation.
- `references/production-workflow.md` — stages A-K, state machine, gates, deliverables, recovery.
- `references/visual-style-bible.md` — the channel's look (palette, shape language, ink, camera).
- `references/portrait-9x16-composition.md` — safe areas, framing, captions, reveal card layout.
- `references/characters-and-costumes.md` — character records, uniforms by service and era, likeness rules.
- `references/assets-and-environments.md` — asset library, lifecycle, generation briefs, provenance.
- `references/animation-and-rendering.md` — engine internals, render profiles, i3 policy, benchmarks.
- `references/audio-and-cartesia.md` — voice config, pronunciation, timing, mix, fallback.
- `resources/schemas/` — `pitch-batch`, `episode`, `asset` JSON Schemas (enforced by `ids validate`).
- `resources/templates/` — pitch, dossier, script, storyboard, asset-brief, QA templates.
- `examples/fictional-demo/` — a **fictional** test fixture used only to test the engine. Never present it as history.
