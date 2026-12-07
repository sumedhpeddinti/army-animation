# Production Report — The Maroon Angels: India's Unarmed Medics in Korea

- **Episode ID:** `2026-12-07-the-maroon-angels-india-s-unarmed-medics`
- **Pitch / Approval:** `P2026-12-07-3` — approved by user (`"make 3"` at `2026-12-07T04:02:06.851Z`)
- **Status:** `delivered` (`2026-12-07T05:57:51.124Z`)
- **Format:** 1080x1920 (9:16 portrait), 30 fps (`30/1`), H.264 (`yuv420p`) + AAC stereo (`-14.2 LUFS`, `-2.4 dBTP`)
- **Renderer / Environment:** Headless Linux (`gl=vulkan`, `concurrency: 2`)

---

## 1. Measured Durations, Audio & Render Metrics

### Voice & Timing (Cartesia Real Timestamps)
- **TTS Provider:** `cartesia` (`voiceId`: `6303e5fb-a0a7-48f9-bb1a-dd42c216dc5d`, `modelId`: `sonic-3`, `language`: `hi`)
- **Timing Source:** `cartesia_word_timestamps` (`--allow-estimated-timing` was not used)
- **Narration Length:** `62.251 s` (`62.3 s` reported by `ids tts` / `ids timing`)
- **Reveal Hold (`mode: "unit"`):** `7.0 s` (`reveal.holdSeconds: 7`)
- **Closing Sources Slate:** `2.5 s` (`credits.slateSeconds: 2.5`)
- **Final Video Duration:** **`66.37 s`** (`1991` frames at `30/1` fps; plan total reported as `66.4 s`)
- **Audio Mix (`voice/mix.wav`):** `-14.1 LUFS`, `-2.4 dBTP` (`narration only`); muxed MP4 AAC track measured in final QA: `-14.2 LUFS`, `-2.4 dBTP`

### Render Speed & Memory (`gl=vulkan`, `concurrency: 2`)
| Pass | Profile | Resolution | Scale | Frames | Bundle Time | Render Wall Time | Command Duration | Render FPS | Realtime Factor | Node RSS Peak | System Memory Peak |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Preview pass 1 | `preview` | 540x960 | `0.5` | 1991 | 5.6 s | 163.6 s | 2m52s | 12.17 fps | 0.406x | 354 MB | 4426 / 15780 MB |
| Preview pass 2 (post shot-framing fixes) | `preview` | 540x960 | `0.5` | 1991 | 4.8 s | 155.4 s | 2m52s | 12.81 fps | 0.427x | 734 MB | 4486 / 15780 MB (+425 MB) |
| Final render | `final` | 1080x1920 | `1` (`crf: 18`) | 1991 | 4.9 s | **422.3 s** | 7m10s | **4.71 fps** | **0.157x** | 734 MB | 5355 / 15780 MB (+1151 MB) |

---

## 2. QA & Gate Results

- **Validation (`ids validate`):** `0 error(s), 0 warning(s)`
- **Editorial Lint (`ids lint`):** `✓ no lint hits` (zero em/en dashes, zero operational clock times, routes, weapons, or graphic details)
- **Stage Gates Passed:** `script`, `assets`, `voice`, `render-final`, `deliver`
- **Safety Review (`safetyReview`):** All 10 checks `true` (`scriptHash: 1d2ad24800b7f963`, reviewer `agy (gemini-4-hydrogen-xhigh)` at `2026-12-07T05:11:45.374Z`)
- **Final Automated QA (`qa/final/QA_REPORT.md` & `qa/final/qa.json`):** **PASS** (14/14 checks passed at `2026-12-07T05:44:35.058Z`):
  - `video codec`: `h264`, `resolution`: `1080x1920`, `aspect 9:16`: `0.5625`, `frame rate`: `30/1`, `pixel format`: `yuv420p`
  - `duration in range`: `66.37 s` (60-100 s), `duration matches plan`: `66.37 s`, `reveal length`: `7 s` (5-12 s)
  - `audio stream`: `aac`, `integrated loudness`: `-14.2 LUFS`, `true peak`: `-2.4 dBTP`
  - `no long silences during narration`: `none`, `no black segments`: `none`, `no frozen picture`: `none`
- **Human Review (`qa.humanReview`):** `passed: true` (`2026-12-07T05:50:00Z`). Inspected `qa/final/contact_sheet.png`, `qa/final/reveal.png`, extracted `1080x1920` stills (settled reveal at `61.5 s`, `SH12` memorial at `53.5 s`, sources slate at `65.2 s`), and the extracted MP4 audio stream. Non-blocking visual note recorded honestly: in `SH12` (`53.5 s`), a baked memorial-plaza tree in `env_memorial` partially occludes the right-side background medic figure prior to the reveal crossfade.

---

## 3. Sources Used & Historical Confidence

All six historical sources (`S01`-`S06`) were fetched and read in full (`fullyRead: true`), plus the Wikimedia Commons archival photograph used in the unit reveal:

1. **S01 (`primary_official`)** — *Raksha Mantri and Minister of Patriots & Veterans Affairs, Republic of Korea inaugurate Indian War Memorial in Seoul*, Press Information Bureau, Government of India (Ministry of Defence), `2026-05-21`. https://www.pib.gov.in/PressReleasePage.aspx?PRID=2263556&reg=3&lang=1
2. **S02 (`primary_official`)** — *Indo-Korean Friendship Park Inaugurated by Mr Suh Wook, Hon'ble Minister of National Defence, Republic of Korea*, Press Information Bureau, Government of India (Ministry of Defence), `2021-03-26`. https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=1707844&reg=48&lang=2
3. **S03 (`reputable_news`)** — *New war memorial in Korea with its link to India’s first overseas military mission*, Vijay Mohan, *The Tribune*, `2026-05-23`. https://www.tribuneindia.com/news/india/new-war-memorial-in-korea-with-its-link-to-indias-first-overseas-military-mission/
4. **S04 (`reputable_news`)** — *The doctor-heroes of war*, D.P. Ramachandran, *The Hindu*, `2017-03-19`. https://www.thehindu.com/opinion/open-page/the-doctor-heroes-of-war/article17529390.ece
5. **S05 (`reputable_news`)** — *Korea celebrates the Indian support in the Korean war*, Vandana Kalra, *The Indian Express*, `2021-07-10`. https://indianexpress.com/article/lifestyle/art-and-culture/korea-celebrates-the-indian-support-in-the-korean-war-7398347/
6. **S06 (`academic`)** — *Local Community First: India's Enduring Peacekeeping Ethos*, Col (Dr) KK Sharma (Retd), *Journal of the United Service Institution of India* (Vol. CLIV, No. 636, Apr-Jun 2024, p. 267), `2024-06`. https://www.usiofindia.org/pdf/20240712152228.pdf
7. **Reveal Photograph (`img_reveal_60_para_1952`)** — *Dr. Schulstad med personell fra Indian Parachute Field Ambulance (1952)*, photo by Inger Schulstad / Municipal Archives of Trondheim (cropped to portrait frame `assets/reveal-60para-1952.jpg`), **CC BY 2.0**. https://commons.wikimedia.org/wiki/File:Dr._Schulstad_med_personell_fra_Indian_Parachute_Field_Ambulance_(1952)_(16004480302).jpg

### Confidence Assessment: **High**
- **Confirmed core ledger (`C01`-`C07`):** Multiple independent official, academic, and journalistic sources establish India's non-combatant airborne medical deployment (`60 Parachute Field Ambulance`) under `Lieutenant Colonel (Dr) A.G. Rangaraj`, the `20 November 1950` landing at Pusan and service until `February 1954`, split operations between forward camps and Taegu/Daegu training, the December 1950 Han River locomotive water-bucket chain (`Bucket Brigade`), the March 1951 `Operation Tomahawk` jump and `~103` winter field operations under old parachutes, patient/surgery scale, gallantry honours (including two Maha Vir Chakras), nickname `Maroon Angels`, and memorials in Delhi Cantonment and Imjingak Park, Seoul.
- **Recorded Discrepancies & Exclusions (`C08`, `research.excluded[]`, `research.uncertainties[]`):**
  - Source variance on patient/surgery totals (`~1,95,000` cases and `~2,300` surgeries in `S02`; `~200,000` in `S03`/`S04`; `2.2 lakh` and `2,324` in `S05` citing a Korean Cultural Centre release) and strength wording (`346` initial: `17 officers + 329 ORs including women doctors and nursing officers` in `S03` vs `"346 men"` in `S04` vs `627` cumulative personnel in `S05`). Script uses cautious rounded phrasing (`"kareeb do lakh"`, `"kareeb do hazaar teen sau"`).
  - Excluded single-source quote attribution (`"Lt Gen Richard Gate"` in `S03`, uncorroborated by `S04`), tactical clock times/movements, unreconciled fatality comparisons (`S05` vs `S03`), and post-armistice Custodian Force of India (`1953-1954`) history so missions are never conflated.
  - The 1952 colour photograph names NORMASH doctor Inger Schulstad without naming the Indian unit members alongside her, so the reveal presents it strictly as a unit photograph (`mode: "unit"`).

---

## 4. Documented vs. Illustrative Breakdown

- **Documented (on screen and in narration):**
  - Every factual spoken statement (`L01`-`L14`) is mapped to `C01`-`C07` in `episode.json` (`script.lines[].claimIds`).
  - Historical dates (`20 November 1950`, `December 1950`, `March 1951`, `February 1954`, `1950-1954`), places (`Pusan`, `Taegu`, `Han River`, `Delhi`, `Imjingak Park, Seoul`), commander name/rank (`Lieutenant Colonel A.G. Rangaraj`), honours (`2 Maha Vir Chakras`), unit nicknames (`Bucket Brigade`, `Maroon Angels`), and unit designation (`60 Parachute Field Ambulance`).
  - Archival 1952 colour photograph (`assets/reveal-60para-1952.jpg`) in the reveal card, with recorded CC BY 2.0 attribution.
  - Indian national flag proportions and colours drawn by `prp_flag_india`.
- **Illustrative Reconstructions (disclosed on Sources slate & `delivery/description.txt`):**
  - All 12 animated scenes (`SH01`-`SH12`) carry `"reconstruction": true` and per-shot `accuracyNote` fields.
  - **Characters:** Custom non-combatant silhouettes (`chr_para_medic_beret`, `chr_para_medic_turban`, `chr_para_medic_officer`, `chr_para_medic_nurse`, all `rifle: false` with plain olive drab and `#7a2430` maroon headgear) plus library civilian/soldier figures are stylized procedural 2D/3D cartoons representing generic unit personnel and civilians rather than named portraits or exact 1950s uniform tailors.
  - **Environments, Vehicles & Props:** Library procedural 3D sets (`env_tent_camp_snow`, `env_airfield`, `env_coast`, `env_tent_interior`, `env_himalaya_snow`, `env_tent_camp`, `env_parade_ground`, `env_memorial`) depict generic camps, coastlines, snowy hills, and memorial plazas rather than historical architectural likenesses of Pusan, Taegu, or Imjingak Park. `veh_transport_aircraft` serves as a generic transport aircraft silhouette. No steam locomotive asset exists in the studio library, so `SH06`-`SH07` illustrate makeshift winter fuel preparation and the Han River bucket chain symbolically via props (`prp_campfire`, `prp_crates`) and water shoreline.
  - **Audio:** AI-synthesized Hinglish voiceover (`Cartesia sonic-3`), disclosed in `delivery/description.txt`.

---

## 5. Blockers

- **Recorded in `episode.json` (`blockers`):** `[]` (**None**).
- No missing assets or blocked tool steps remain; headless rendering used `vulkan` cleanly, Cartesia TTS generated real word timestamps from `CARTESIA_API_KEY`, and all stage gates and delivery checks passed.

---

## 6. Delivered Artifacts (`delivery/`)

- `productions/episodes/2026-12-07-the-maroon-angels-india-s-unarmed-medics/delivery/2026-12-07-the-maroon-angels-india-s-unarmed-medics.mp4` (`19M`)
- `productions/episodes/2026-12-07-the-maroon-angels-india-s-unarmed-medics/delivery/2026-12-07-the-maroon-angels-india-s-unarmed-medics.srt` (`1.6K`)
- `productions/episodes/2026-12-07-the-maroon-angels-india-s-unarmed-medics/delivery/description.txt` (`2.0K`)
- `productions/episodes/2026-12-07-the-maroon-angels-india-s-unarmed-medics/delivery/manifest.json` (`3.2K`)
- `productions/episodes/2026-12-07-the-maroon-angels-india-s-unarmed-medics/delivery/sources.md` (`1.5K`)
