# Story pitches and scripting

## 1. What makes a good India Defence Stories pitch
- **A real, documented human or institutional story:** courage, rescue, leadership, ingenuity, sacrifice, or a surprising piece of history.
- **One clear turning point** that can be explained without tactical detail.
- **Visual potential:** terrain, uniforms of the era, a vehicle or aircraft silhouette, a place, a reveal image.
- **Fits 60-100 s.** Rank a story lower if it needs five minutes of context, and do not pad a thin one.
- **Sourceable:** at least two credible sources for the central claims where reasonably available.
- **Not chosen for sensationalism or casualty numbers.** Vary the subjects: Army, Navy, Air Force, Coast Guard, intelligence history, medical corps, engineers, rescue, peacekeeping, technology history, women in service, veterans.

## 1b. The "one against odds" mould (primary story selection)

Measured from a reference Short that did 3.5M views (157 s, XAnimating): the Gorkha khukri story of a night train, 40 dacoits, 2010. That video's *story* — not its look — is the target shape. Six ingredients, in this order:

1. **One named individual at the centre.** Not an institution, not a campaign, not a career arc.
2. **A sourced number that states the odds** ("one soldier, 40 dacoits", "one pilot against six aircraft"). The number must come from a source; never round it up for drama.
3. **A moral stake, not just duty** — a civilian, a woman, a family, a wounded comrade. The reason he acts must be human and specific.
4. **A showable turning point** — he stands up, draws the weapon, gives the order, refuses to leave. One moment, no tactics.
5. **A short quotable line**, sourced, with `quoteSourceId`. Plain words beat speeches.
6. **A verifiable outcome or honour** — medal, citation, official record. Never invented.

Best source well: **gallantry citations themselves** (Param Vir Chakra, Maha Vir Chakra, Vir Chakra, Shaurya Chakra, Kirti Chakra and the pre-1947 equivalents). A citation is an official primary source already written in this shape: it names the act, the numbers and the outcome. Read the citation first, then corroborate with one PIB release or reputable newspaper.

Shapes that fit: gallantry-citation actions, single-ship / single-aircraft actions, last stands, a lone medic or engineer, a rescue where one person went back in.

Shapes that do **not** fit this mould — keep them for other formats, do not pitch them as the daily three: unit histories, peacekeeping deployments, institutional milestones, "first woman to..." career arcs, procurement or technology history, multi-service evacuations.

## 2. Presenting the three pitches to the user
Rank by the composite of `rankScores` (source quality, narrative strength, audience interest, feasibility; 1-5 each). Show each pitch like this:

```
### 1. <Working title>  —  <story type> · confidence: <high/medium/low>
**Hook:** <one sentence>
**Event date:** <date/period>   **Main subject:** <person/unit/platform>
**Synopsis:** <4-6 sentences, doesn't give away the ending/reveal>
**Why it works as a reel:** <1-2 sentences>
**Verified:** <key confirmed claims>   **Disputed/unclear:** <…>
**Sources:** [Publisher — Title (published YYYY-MM-DD)](url) · [..](..) · …
**Reveal:** <who/what, image availability>
**Risks:** <legal/ethical/sensitivity/copyright notes, or "none significant">
```
After the third pitch, add one line on why the three differ, and any category substitution. End with: **"Which one should I make — 1, 2 or 3? (Or ask me to revise or replace a pitch.)"** Then stop.

If the user asks to revise a pitch, update the batch, re-validate, present it again and wait again.

## 3. Episode script structure (60-100 s including reveal and slate)
| Time | Beat | Rules |
|---|---|---|
| 0-3 s | **Hook** | One accurate line that raises a question. No false premise, no fake quote, no "you won't believe". |
| 3-15 s | **Context** | Who, what, when, where in broad strokes. Give the rank or role **at the time**. |
| 15-60 s | **Story** | Verified developments, obstacles, decisions, human stakes, the turning point. Broad, not operational. |
| 60-80 s | **Meaning** | What is known to have happened next, why it matters, what is still uncertain. |
| last 5-12 s | **Reveal** | Person-led: narrated name, then the image card. Event-led: group, unit, place, platform or memorial. |
| last ~2-3 s | **Source slate** | "Sources: …" short list (counts inside the 100 s). |

Aim for the length the story supports: a strong but simple story is fine at 65 s. Final timing comes from the real audio (`ids timing`). For Hinglish at a documentary pace, start from roughly 2.3-2.7 words per second, then correct to the measured audio.

## 4. The reveal
- **Person-led:** hold the name back until the end only when the story still makes sense without it and the viewer is not misled. Use a natural line:
  - "Aur is kahani ke kendra mein the… **<full verified name>**."
  - "Toh inka naam hai… **<full verified name>**."
  Then show the reveal (the polaroid): the real photograph, **full name**, **designation at the time of the story** (e.g. "Flying Officer, IAF (1971)"; not a later rank unless labelled "later: …"), a one-line ID, and the credit.
- **Event or group:** do not force an individual. Close on the people, unit, institution, aircraft, ship, memorial or place, with a short closing line.
- **Image rules:** a genuine photograph of the person from a reputable source (official release, archive, Wikimedia Commons) with a recorded licence or permission. Search properly before giving up. Only if no photograph exists at all, use a hand-made illustration credited as "Illustration". Never use AI-generated images, a lookalike, or a different person's photo.

## 5. Writing style
- Default language: natural spoken **Hinglish in Roman script**, as an educated Indian narrator would actually speak it: Hindi sentence flow with common English words (mission, team, report, aircraft). Do not use Devanagari in the same script: Cartesia does not support mixing Devanagari with romanised Hindi.
- No em or en dashes in narration, captions or on-screen text: use a comma or a full stop.
- Short sentences. One idea per line. Each `script.lines[]` entry is one spoken sentence or phrase, 3-20 words.
- Never describe what the picture already shows. Let the visual carry it.
- Respectful pride in real service. No jingoism, no taunting other nations, no "dushman ko sabak" framing, no superlatives unless sourced and attributed ("India's first…" only if verified).
- No invented inner thoughts ("unhone socha…") unless a source records them; then attribute them.
- No invented dialogue. A direct quote needs a source that contains that exact quote (`quoteSourceId`), and the line must use `kind: "quote"`.
- Numbers: round only as far as the source allows ("lagbhag 120" only if the source says about 120).

## 6. Pronunciation
Add an entry to `script.pronunciation[]` for every name, rank, unit, place and acronym:
```json
{ "term": "Saragarhi", "say": "Saa-ra-gar-hee", "note": "stress on 'gar'" }
```
The TTS step writes the `say` spelling into the transcript sent to Cartesia (the displayed captions keep the correct spelling). Fix mispronunciations by improving `say`, then re-run `ids tts` (the cache is invalidated automatically).

## 7. Deliverable text
- `SCRIPT.md`, from `resources/templates/episode-script.md`: timed lines, claim IDs, pronunciation, runtime.
- Captions: `captions.srt` from `ids timing` (real word timings).
- Description note: 2-4 lines, sources with links, "Illustration/reconstruction" disclosure, photo credit.
