#!/usr/bin/env node
// ids — India Defence Stories production CLI. Run from the repo root as:  node studio/cli/ids.mjs <command> ...
// Exit codes: 0 ok · 1 failed check/error · 2 usage · 3 BLOCKED (missing credential/tool; recorded, resumable).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { CFG, P, REPO, STUDIO, BLOCKED, IdsError, advance, loadEpisode, nowIso, readJson, rel, saveEpisode, scriptHash, sha, today, ttsLineText, voiceHash, writeJson, STATUS_ORDER } from "./lib/core.mjs";
import { validateFile, validatePitchBatch, validateAsset, validateEpisode } from "./lib/validate.mjs";
import { lintEpisode } from "./lib/lint.mjs";
import { findAssets, loadLibrary } from "./lib/library.mjs";
import { gate, safetyProblems, STAGES } from "./lib/gates.mjs";
import { computeTimeline, lineTimes } from "./lib/timeline.mjs";
import { getKey, KEY_ENV, missingKeyMessage, narrateEpisode } from "./lib/cartesia.mjs";
import { demoPlaceholderNarration, durationOf, has, mixEpisode } from "./lib/audio.mjs";
import { buildPlan } from "./lib/plan.mjs";

const HELP = `ids — India Defence Stories production CLI   (node studio/cli/ids.mjs <command>)

DISCOVERY (stop after presenting; never produce without the user's choice)
  doctor                                   check tools, config, credentials (presence only), skill install
  pitches:new [--date YYYY-MM-DD]          create a draft batch of exactly 3 pitch skeletons
  validate <file.json>...                  schema + integrity checks (pitch batch, episode or asset)
  present <pitch-batch.json>               print the 3 pitches for the user; marks the batch awaiting_selection
  approve <batch.json> <1|2|3|pitchId> --user-said "<user's words>" [--episode-id slug]
                                           record the user's choice and create the episode folder

PRODUCTION (each command refuses to run if its gate fails)
  status [episode.json]                    status, blockers and the next step
  gate <episode.json> <${STAGES.join("|")}>
  lint <episode.json>                      safety/integrity tripwire over narration + on-screen text
  review <episode.json> --reviewer <name>  stamp the 10-item safety review onto the current script
  assets:find <query> [--episode ep.json]  search the reusable asset library
  assets:validate                          validate every library asset record
  tts <episode.json> [--force]             Cartesia narration (needs ${KEY_ENV}); ONE request for the whole script
      [--import narration.wav]             use a manually generated narration (timing estimated)
      [--demo-placeholder]                 FIXTURES ONLY: Windows system voice, never publishable
  timing <episode.json> [--estimate]       apply narration timing to script lines; writes captions.srt
  mix <episode.json>                       loudness-normalised mix (+ ducked licensed music if set)
  render <episode.json> --profile preview|final|low_memory [--renderer 2d|3d] [--stills 30,600] [--gl swiftshader]
         [--allow-estimated-timing] [--allow-fixture]
  qa <episode.json> [--profile preview|final]
  deliver <episode.json>                   final package: video, description, captions, sources, credits
  demo                                     copy the FICTIONAL fixture episode into productions/ (engine test)
  block <episode.json> --stage s --reason "..." [--needs "..."]   /   unblock <episode.json>
  benchmark <episode.json> [--seconds 10] [--renderer 2d|3d] [--gl angle,swiftshader] [--profiles preview,final]
`;

// ---------- args ----------
const argv = process.argv.slice(2);
const cmd = argv[0];
const pos = [], flags = {};
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) { const k = a.slice(2); const nx = argv[i + 1]; if (nx === undefined || nx.startsWith("--")) flags[k] = true; else { flags[k] = nx; i++; } }
  else pos.push(a);
}
const need = (n, usage) => { if (pos.length < n) { console.error(`usage: ${usage}`); process.exit(2); } };
const log = (...a) => console.log(...a);
const printResult = (name, r) => {
  log(`${r.errors.length ? "✗" : "✓"} ${name} (${r.kind ?? ""}) — ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
  for (const e of r.errors) log(`   ERROR  ${e}`);
  for (const w of r.warnings) log(`   warn   ${w}`);
};
const contentLogFile = () => path.join(P.productions, "content-log.json");
const loadContentLog = () => fs.existsSync(contentLogFile()) ? readJson(contentLogFile()) : { kind: "content-log", entries: [] };
const tplDir = P.templates;

const writeSrt = (ep, file) => {
  const { times } = lineTimes(ep);
  const ts = (s) => { const ms = Math.round(s * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
  const body = ep.script.lines.map((l, i) => `${i + 1}\n${ts(times[i].start)} --> ${ts(times[i].end)}\n${l.text}\n`).join("\n");
  fs.writeFileSync(file, body);
};

const nextStep = (ep, epFile) => {
  const f = rel(epFile);
  if (ep.status === "blocked") return `resolve blockers, then: ids unblock ${f}`;
  const m = {
    approved: `research → fill research.sources/claims + dossier.md, then script.lines, then: ids gate ${f} script`,
    researched: `write the script (script.lines with claimIds), then: ids gate ${f} script`,
    scripted: `storyboard (storyboard.shots), then: ids gate ${f} assets`,
    storyboarded: `approve assets, complete safetyReview, then: ids review ${f} --reviewer <name>  and  ids tts ${f}`,
    assets_ready: `ids tts ${f}`,
    voiced: `ids timing ${f}`,
    timed: `ids mix ${f}  then  ids render ${f} --profile preview`,
    preview_rendered: `ids qa ${f} --profile preview`,
    qa_passed: `ids render ${f} --profile final  then  ids qa ${f} --profile final`,
    final_rendered: `ids qa ${f} --profile final  then  ids deliver ${f}`,
    delivered: "done",
  };
  return m[ep.status] ?? "—";
};

const machineInfo = () => {
  let gpu = "unknown";
  if (process.platform === "win32") {
    const r = spawnSync("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join '; '"], { encoding: "utf8", windowsHide: true });
    if (r.status === 0 && r.stdout.trim()) gpu = r.stdout.trim();
  }
  return { cpu: os.cpus()[0]?.model?.trim(), logicalCores: os.cpus().length, ramGB: +(os.totalmem() / 2 ** 30).toFixed(1), gpu, os: `${os.type()} ${os.release()}`, node: process.version };
};

// ---------- commands ----------
const commands = {
  help: () => log(HELP),

  doctor: async () => {
    const rows = [];
    const ok = (name, pass, detail = "", level = "error") => rows.push({ name, pass, detail, level });
    ok("node ≥ 20", +process.versions.node.split(".")[0] >= 20, process.version);
    ok("ffmpeg", has("ffmpeg"), "", "error");
    ok("ffprobe", has("ffprobe"), "", "error");
    for (const m of ["remotion", "@remotion/renderer", "@remotion/bundler", "@remotion/three", "three", "@react-three/fiber", "ajv"]) ok(`npm: ${m}`, fs.existsSync(path.join(STUDIO, "node_modules", m, "package.json")), "", "error");
    ok("config voice ID", /^[0-9a-f-]{36}$/.test(CFG.cartesia.voiceId), CFG.cartesia.voiceId + (process.env.CARTESIA_VOICE_ID ? " (from CARTESIA_VOICE_ID)" : " (from ids.config.json)"));
    ok(`${KEY_ENV} set`, !!getKey(), getKey() ? "present (value not shown)" : "missing → narration is BLOCKED until set", "warn");
    const skill = path.join(REPO, ".agents", "skills", "india-defence-stories", "SKILL.md");
    ok("workspace skill (.agents/skills/india-defence-stories/SKILL.md)", fs.existsSync(skill), rel(skill));
    const gskill = path.join(os.homedir(), ".gemini", "config", "skills", "india-defence-stories", "SKILL.md");
    ok("global skill (~/.gemini/config/skills) — optional", fs.existsSync(gskill), fs.existsSync(gskill) ? "installed" : "not installed (workspace skill is enough)", "warn");
    try { validateAsset({ kind: "asset" }); ok("schemas compile", true); } catch (e) { ok("schemas compile", false, e.message); }
    const lib = loadLibrary();
    ok("asset library", lib.size > 0, `${lib.size} assets`);
    try { const st = fs.statfsSync(STUDIO); const gb = (st.bavail * st.bsize) / 2 ** 30; ok("free disk ≥ 3 GB", gb >= 3, `${gb.toFixed(1)} GB free`, "warn"); } catch { /* statfs unsupported */ }
    ok("render GL", true, `${CFG.render.gl} (set IDS_GL=swiftshader for CPU-only rendering)`);
    ok("render mode", true, `${CFG.render.renderer ?? "3d"} (set IDS_RENDERER=2d|3d or --renderer)`);
    for (const r of rows) log(`${r.pass ? "✓" : r.level === "warn" ? "!" : "✗"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
    const hard = rows.filter((r) => !r.pass && r.level === "error");
    log(hard.length ? `\n${hard.length} problem(s) must be fixed.` : "\nReady." + (getKey() ? "" : ` (Narration stays BLOCKED until ${KEY_ENV} is set.)`));
    if (hard.length) process.exitCode = 1;
  },

  "pitches:new": () => {
    const date = flags.date || today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new IdsError("--date must be YYYY-MM-DD", 2);
    let batchId = date, n = 0;
    while (fs.existsSync(path.join(P.productions, "pitches", batchId))) batchId = `${date}-${"bcdefghij"[n++]}`;
    const tpl = fs.readFileSync(path.join(tplDir, "pitch-batch.json"), "utf8").replaceAll("YYYY-MM-DD", date).replace('"batchId": "' + date + '"', `"batchId": "${batchId}"`);
    const obj = JSON.parse(tpl);
    obj.batchId = batchId; obj.createdAt = nowIso(); obj.researcher = flags.researcher || "antigravity";
    const f = path.join(P.productions, "pitches", batchId, "pitch-batch.json");
    writeJson(f, obj);
    log(`created ${rel(f)}\nFill in all three pitches from your research, then: ids validate ${rel(f)}  and  ids present ${rel(f)}`);
  },

  validate: () => {
    need(1, "ids validate <file.json>...");
    let bad = 0;
    for (const f of pos) {
      const r = validateFile(f, { contentLog: loadContentLog() });
      printResult(rel(path.resolve(f)), r);
      if (r.timeline) log(`   timing  ${r.timeline.estimated ? "ESTIMATED" : "measured"}: narration ${r.timeline.narrationEnd.toFixed(1)} s, reveal ${r.timeline.revealSeconds.toFixed(1)} s, total ${r.timeline.total.toFixed(1)} s`);
      if (r.errors.length) bad++;
    }
    if (bad) process.exitCode = 1;
  },

  present: () => {
    need(1, "ids present <pitch-batch.json>");
    const f = path.resolve(pos[0]), b = readJson(f);
    const r = validatePitchBatch(b, { contentLog: loadContentLog() });
    if (r.errors.length) { printResult(rel(f), { kind: "pitch-batch", ...r }); throw new IdsError("fix the errors before presenting (exactly three valid, sourced pitches)"); }
    const out = [];
    if (b.fixture) out.push("> ⚠️ FICTIONAL TEST BATCH — these are not real stories.\n");
    out.push(`## Today's three story pitches (${b.batchId})\n`);
    for (const p of [...b.pitches].sort((a, c) => a.rank - c.rank)) {
      const src = Object.fromEntries(p.sources.map((s) => [s.sourceId, s]));
      out.push(`### ${p.rank}. ${p.workingTitle}`);
      out.push(`**Hook:** ${p.hook}`);
      out.push(`**Event date:** ${p.eventDate.display}  ·  **Type:** ${p.storyType}  ·  **Confidence:** ${p.confidence} — ${p.confidenceNote}`);
      out.push(`\n${p.synopsis}\n`);
      out.push(`**Why it works as a reel:** ${p.reelFit}`);
      out.push(`**Ending reveal:** ${p.reveal.type} — ${p.reveal.subject} (image: ${p.reveal.imageAvailability.replaceAll("_", " ")})`);
      const weak = p.claims.filter((c) => ["attributed", "disputed", "single_source", "oral_history", "popular_anecdote", "unverified"].includes(c.status));
      if (weak.length) out.push(`**Handle with care:** ${weak.map((c) => `${c.text} (${c.status.replaceAll("_", " ")})`).join("; ")}`);
      if (p.disagreements) out.push(`**Where sources disagree:** ${p.disagreements}`);
      out.push(`**Sources:**`);
      for (const s of p.sources) out.push(`- ${s.title} — ${s.publisher}, ${s.publishedDate === "unknown" ? "date unknown" : s.publishedDate} — ${s.url}`);
      out.push("");
    }
    out.push("Which one should I make — 1, 2 or 3? (Or ask me to revise or replace a pitch.)");
    if (b.status === "draft" || b.status === "revised") { b.status = "awaiting_selection"; writeJson(f, b); }
    log(out.join("\n"));
  },

  approve: () => {
    need(2, `ids approve <batch.json> <1|2|3|pitchId> --user-said "<the user's words>"`);
    if (!flags["user-said"] || flags["user-said"] === true) throw new IdsError("--user-said is required: paste the user's own selection message (approval must come from the user)", 2);
    const bf = path.resolve(pos[0]), b = readJson(bf);
    const r = validatePitchBatch(b);
    if (r.errors.length) { printResult(rel(bf), { kind: "pitch-batch", ...r }); throw new IdsError("batch is invalid"); }
    if (b.status !== "awaiting_selection") throw new IdsError(`batch status is '${b.status}' — present it first (ids present) and wait for the user's choice`);
    const p = /^[1-3]$/.test(pos[1]) ? b.pitches.find((x) => x.rank === +pos[1]) : b.pitches.find((x) => x.pitchId === pos[1]);
    if (!p) throw new IdsError(`no pitch '${pos[1]}' in this batch`);
    const slug = (flags["episode-id"] || `${b.batchId.slice(0, 10)}-${p.workingTitle.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)}`).replace(/-+$/, "");
    const dir = path.join(P.productions, "episodes", slug);
    if (fs.existsSync(path.join(dir, "episode.json"))) throw new IdsError(`episode already exists: ${rel(dir)}`);
    const focus = p.mainSubject.kind === "person" ? "person" : p.mainSubject.kind === "event" ? "event" : "group";
    const at = nowIso();
    const ep = {
      kind: "episode", schemaVersion: "1.0", ...(b.fixture ? { fixture: true } : {}), episodeId: slug, title: p.workingTitle, status: "approved", language: CFG.language.default, focus,
      approval: { batchId: b.batchId, pitchId: p.pitchId, approvedBy: "user", approvedAt: at, userSaid: String(flags["user-said"]) },
      eventDate: p.eventDate,
      research: { locked: false, summary: p.synopsis, sources: p.sources, claims: p.claims, excluded: [], uncertainties: p.disagreements ? [p.disagreements] : [] },
      script: { lines: [], pronunciation: [] }, storyboard: { shots: [] },
      reveal: { mode: p.reveal.type === "none" ? (focus === "person" ? "person" : "group") : p.reveal.type, lineId: "L99", name: p.reveal.subject, idLine: "TODO: one factual identifying line", holdSeconds: 7 },
      credits: { slateLines: [...new Set(p.sources.map((s) => s.publisher))].slice(0, 6), slateSeconds: 2.5, descriptionNote: "TODO: description text with full source list and disclosures" },
      assets: [], blockers: [], history: [{ at, event: "approved", by: "user", userSaid: String(flags["user-said"]) }],
    };
    fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
    writeJson(path.join(dir, "episode.json"), ep);
    for (const [t, out] of [["research-dossier.md", "dossier.md"], ["episode-script.md", "SCRIPT.md"]]) {
      const src = path.join(tplDir, t);
      if (fs.existsSync(src)) fs.writeFileSync(path.join(dir, out), fs.readFileSync(src, "utf8").replaceAll("{{TITLE}}", p.workingTitle).replaceAll("{{EPISODE_ID}}", slug));
    }
    b.status = "selected"; b.selectedPitchId = p.pitchId; b.selection = { pitchId: p.pitchId, userSaid: String(flags["user-said"]), at, episodeId: slug };
    writeJson(bf, b);
    if (!b.fixture) {
      const cl = loadContentLog();
      for (const q of b.pitches) cl.entries.push({ date: today(), batchId: b.batchId, pitchId: q.pitchId, subject: q.mainSubject.name, title: q.workingTitle, state: q === p ? "selected" : "pitched", ...(q === p ? { episodeId: slug } : {}) });
      writeJson(contentLogFile(), cl);
    }
    log(`approved ${p.pitchId} → ${rel(path.join(dir, "episode.json"))}\nnext: ${nextStep(ep, path.join(dir, "episode.json"))}`);
  },

  status: () => {
    const show = (f) => {
      const { ep } = loadEpisode(f);
      log(`${ep.fixture ? "[FIXTURE] " : ""}${ep.episodeId} — ${ep.status}`);
      for (const bl of ep.blockers ?? []) log(`   BLOCKED at ${bl.stage}: ${bl.reason}${bl.needs ? ` (needs: ${bl.needs})` : ""}`);
      log(`   next: ${nextStep(ep, path.resolve(f))}`);
    };
    if (pos[0]) return show(pos[0]);
    const root = path.join(P.productions, "episodes");
    const eps = fs.existsSync(root) ? fs.readdirSync(root).map((d) => path.join(root, d, "episode.json")).filter(fs.existsSync) : [];
    if (!eps.length) log("no episodes yet (start with: ids pitches:new)");
    eps.forEach(show);
  },

  gate: () => {
    need(2, `ids gate <episode.json> <${STAGES.join("|")}>`);
    const { ep, dir } = loadEpisode(pos[0]);
    const probs = gate(ep, dir, pos[1], { allowEstimatedTiming: !!flags["allow-estimated-timing"], allowFixture: !!flags["allow-fixture"] });
    if (!probs.length) return log(`✓ gate '${pos[1]}' passes`);
    log(`✗ gate '${pos[1]}' fails:`); probs.forEach((x) => log(`   - ${x}`));
    process.exitCode = 1;
  },

  lint: () => {
    need(1, "ids lint <episode.json>");
    const { ep } = loadEpisode(pos[0]);
    const hits = lintEpisode(ep);
    if (!hits.length) return log("✓ no lint hits");
    hits.forEach((h) => log(`   ${h.where}: [${h.rule}] "${h.match}" — ${h.why}`));
    log(`${hits.length} hit(s): fix each, or justify it in safetyReview.notes`);
    process.exitCode = 1;
  },

  review: () => {
    need(1, "ids review <episode.json> --reviewer <name>");
    const { ep, file } = loadEpisode(pos[0]);
    if (!flags.reviewer || flags.reviewer === true) throw new IdsError("--reviewer is required", 2);
    if (!ep.safetyReview) throw new IdsError("fill safetyReview (all 10 items) in episode.json first — see safety-and-editorial-integrity.md §8");
    const hits = lintEpisode(ep);
    if (hits.length && !(ep.safetyReview.notes ?? "").trim()) { hits.forEach((h) => log(`   ${h.where}: [${h.rule}] "${h.match}"`)); throw new IdsError("lint hits must be fixed or justified in safetyReview.notes before sign-off"); }
    const s = { ...ep.safetyReview, reviewer: String(flags.reviewer), reviewedAt: nowIso(), scriptHash: scriptHash(ep) };
    ep.safetyReview = s;
    const probs = safetyProblems(ep);
    saveEpisode(file, ep, { event: "safety_review", reviewer: s.reviewer, scriptHash: s.scriptHash });
    if (probs.length) { probs.forEach((x) => log(`   - ${x}`)); process.exitCode = 1; return; }
    log(`✓ safety review stamped for script ${s.scriptHash}`);
  },

  "assets:find": () => {
    need(1, "ids assets:find <query> [--episode ep.json]");
    const res = findAssets(pos.join(" "), flags.episode ? path.dirname(path.resolve(flags.episode)) : undefined);
    if (!res.length) return log("no matches — create a brief from resources/templates/asset-brief.md");
    for (const { asset, file } of res.slice(0, 20)) log(`${asset.assetId.padEnd(34)} ${asset.status.padEnd(15)} ${asset.displayName}  (${rel(file)})`);
  },

  "assets:validate": () => {
    let bad = 0;
    for (const { asset, file } of loadLibrary().values()) { const r = validateAsset(asset); if (r.errors.length || r.warnings.length) printResult(rel(file), { kind: "asset", ...r }); if (r.errors.length) bad++; }
    log(bad ? `${bad} invalid asset(s)` : `✓ ${loadLibrary().size} assets valid`);
    if (bad) process.exitCode = 1;
  },

  tts: async () => {
    need(1, "ids tts <episode.json> [--force|--import file|--demo-placeholder]");
    const { ep, file, dir } = loadEpisode(pos[0]);
    if (flags["demo-placeholder"]) {
      if (!ep.fixture) throw new IdsError("--demo-placeholder is only allowed for fictional fixtures. Real episodes use Cartesia (no substitute voice is ever used silently).");
      log("DEMO PLACEHOLDER VOICE (Windows system voice) — fixture only, never publishable");
      const r = demoPlaceholderNarration({ lines: ep.script.lines, epDir: dir, sampleRate: CFG.cartesia.sampleRate });
      ep.voice = { provider: "demo_placeholder", voiceId: "windows-sapi-default", modelId: "sapi", language: "en", audioFile: "voice/narration.wav", timestampsFile: "voice/timestamps.json", durationSec: +r.durationSec.toFixed(3), textHash: voiceHash(ep), timingSource: "estimated", generatedAt: nowIso() };
      advance(ep, "voiced");
      saveEpisode(file, ep, { event: "tts", provider: "demo_placeholder" });
      return log(`placeholder narration ${r.durationSec.toFixed(1)} s → voice/narration.wav\nnext: ids timing ${rel(file)}`);
    }
    const probs = gate(ep, dir, "voice");
    if (probs.length) { probs.forEach((x) => log(`   - ${x}`)); throw new IdsError("voice gate failed"); }
    if (flags.import) {
      const src = path.resolve(flags.import);
      if (!fs.existsSync(src)) throw new IdsError(`not found: ${flags.import}`);
      const dst = path.join(dir, "voice", "narration.wav");
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (path.resolve(src) !== dst) fs.copyFileSync(src, dst);
      const d = durationOf(dst);
      ep.voice = { provider: "cartesia", voiceId: CFG.cartesia.voiceId, modelId: CFG.cartesia.modelId, language: CFG.cartesia.languageFor[ep.language], audioFile: "voice/narration.wav", durationSec: +d.toFixed(3), textHash: voiceHash(ep), timingSource: "estimated", generatedAt: nowIso() };
      advance(ep, "voiced");
      saveEpisode(file, ep, { event: "tts_import", file: rel(src) });
      return log(`imported manual narration (${d.toFixed(1)} s). Timing will be ESTIMATED: ids timing ${rel(file)} --estimate`);
    }
    if (!getKey()) {
      ep.blockers = [...(ep.blockers ?? []).filter((x) => x.stage !== "voice"), { stage: "voice", reason: `${KEY_ENV} not set`, needs: `set ${KEY_ENV} in the environment, then ids tts` }];
      saveEpisode(file, ep, { event: "blocked", stage: "voice" });
      throw new IdsError(missingKeyMessage(), BLOCKED);
    }
    log(`Cartesia: voice ${CFG.cartesia.voiceId}, model ${CFG.cartesia.modelId}, language ${CFG.cartesia.languageFor[ep.language]}`);
    const r = await narrateEpisode(ep, dir, { transcriptFor: (l) => ttsLineText(ep, l), force: !!flags.force, log });
    ep.voice = { provider: "cartesia", voiceId: CFG.cartesia.voiceId, modelId: CFG.cartesia.modelId, language: CFG.cartesia.languageFor[ep.language], audioFile: "voice/narration.wav", timestampsFile: "voice/timestamps.json", durationSec: +r.durationSec.toFixed(3), textHash: voiceHash(ep), timingSource: "cartesia_word_timestamps", generatedAt: nowIso() };
    ep.blockers = (ep.blockers ?? []).filter((x) => x.stage !== "voice");
    advance(ep, "voiced");
    saveEpisode(file, ep, { event: "tts", provider: "cartesia", generated: r.generated, cached: r.cached });
    log(`narration ${r.durationSec.toFixed(1)} s (${r.generated} line(s) generated, ${r.cached} from cache)\nnext: ids timing ${rel(file)}`);
  },

  timing: () => {
    need(1, "ids timing <episode.json> [--estimate]");
    const { ep, file, dir } = loadEpisode(pos[0]);
    if (flags.estimate) {
      for (const l of ep.script.lines) { delete l.start; delete l.end; }
      const { times } = lineTimes(ep);
      ep.script.lines.forEach((l, i) => { l.start = +times[i].start.toFixed(3); l.end = +times[i].end.toFixed(3); });
      ep.voice = { ...(ep.voice ?? {}), timingSource: "estimated" };
      if (!ep.voice.provider) ep.voice.durationSec = +(times[times.length - 1].end + 0.2).toFixed(3);
    } else {
      if (ep.voice?.textHash && ep.voice.textHash !== voiceHash(ep)) throw new IdsError("the script changed after narration was generated — run ids tts again");
      const tf = path.join(dir, ep.voice?.timestampsFile ?? "voice/timestamps.json");
      if (!fs.existsSync(tf)) throw new IdsError(`no timestamps file (${rel(tf)}); run ids tts first, or use --estimate for silent tests`);
      const ts = readJson(tf);
      const byId = Object.fromEntries(ts.lines.map((x) => [x.lineId, x]));
      for (const l of ep.script.lines) { const t = byId[l.lineId]; if (!t) throw new IdsError(`timestamps missing line ${l.lineId} — regenerate narration`); l.start = t.start; l.end = t.end; }
      ep.voice.durationSec = ts.durationSec;
    }
    writeSrt(ep, path.join(dir, "captions.srt"));
    ep.captions = { ...(ep.captions ?? {}), file: "captions.srt" };
    const tl = computeTimeline(ep);
    advance(ep, "timed");
    saveEpisode(file, ep, { event: "timing", source: ep.voice.timingSource });
    log(`timing applied (${ep.voice.timingSource}): narration ${tl.narrationEnd.toFixed(1)} s, reveal ${tl.revealSeconds.toFixed(1)} s, total ${tl.total.toFixed(1)} s`);
    const v = CFG.video;
    if (tl.total < v.minSeconds || tl.total > v.maxSeconds) { log(`✗ total ${tl.total.toFixed(1)} s is outside ${v.minSeconds}-${v.maxSeconds} s — tighten or extend the script`); process.exitCode = 1; }
  },

  mix: () => {
    need(1, "ids mix <episode.json>");
    const { ep, file, dir } = loadEpisode(pos[0]);
    if (!ep.voice?.audioFile) throw new IdsError("no narration yet (ids tts)");
    const tl = computeTimeline(ep);
    const music = ep.music?.file ? path.resolve(dir, ep.music.file) : null;
    if (music && !ep.music.licence) throw new IdsError("music.licence is required for any music bed");
    const r = mixEpisode({ narration: path.join(dir, ep.voice.audioFile), music, out: path.join(dir, "voice", "mix.wav"), totalSec: tl.total });
    ep.voice.mixFile = "voice/mix.wav";
    saveEpisode(file, ep, { event: "mix", lufs: r.lufs, truePeak: r.truePeak });
    log(`mix → voice/mix.wav  (${r.lufs} LUFS, true peak ${r.truePeak} dBTP${music ? ", music ducked" : ", narration only"})`);
  },

  render: async () => {
    need(1, "ids render <episode.json> --profile preview|final|low_memory|high_quality [--renderer 2d|3d]");
    const { ep, file, dir } = loadEpisode(pos[0]);
    const profileName = typeof flags.profile === "string" ? flags.profile : CFG.render.defaultProfile;
    let renderer;
    if (flags.renderer !== undefined) {
      if (flags.renderer === true || !["2d", "3d"].includes(String(flags.renderer).toLowerCase())) throw new IdsError("--renderer must be '2d' or '3d'", 2);
      renderer = String(flags.renderer).toLowerCase();
    }
    const stage = profileName === "preview" ? "render-preview" : "render-final";
    const probs = gate(ep, dir, stage, { allowEstimatedTiming: !!flags["allow-estimated-timing"], allowFixture: !!flags["allow-fixture"] });
    if (probs.length) { probs.forEach((x) => log(`   - ${x}`)); throw new IdsError(`${stage} gate failed`); }
    const { plan, profile } = buildPlan(ep, dir, { profileName, renderer });
    const gl = typeof flags.gl === "string" ? flags.gl : CFG.render.gl;
    const outDir = path.join(dir, "renders", profileName);
    writeJson(path.join(outDir, "plan.json"), plan);
    const { renderVideo, renderStills } = await import("./lib/render.mjs");
    if (flags.stills) {
      const frames = String(flags.stills).split(",").map(Number).filter((n) => n >= 0);
      const files = await renderStills({ plan, profile, frames, outDir: path.join(outDir, "stills"), gl, log });
      return files.forEach((f) => log(`still → ${rel(f)}`));
    }
    log(`rendering ${plan.durationInFrames} frames (${(plan.durationInFrames / plan.fps).toFixed(1)} s) at ${Math.round(1080 * profile.scale)}x${Math.round(1920 * profile.scale)}, renderer=${plan.renderer}, gl=${gl}, concurrency ${profile.concurrency}`);
    const out = path.join(outDir, `${ep.episodeId}_${profileName}.mp4`);
    const m = await renderVideo({ plan, profile, out, gl, concurrency: flags.concurrency ? +flags.concurrency : undefined, log });
    ep.render = { ...(ep.render ?? {}), [profileName === "preview" ? "preview" : "final"]: { file: path.relative(dir, out).replace(/\\/g, "/"), profile: profileName, at: nowIso(), planHash: sha(JSON.stringify(plan)), metrics: { ...m, out: undefined }, machine: machineInfo() } };
    advance(ep, profileName === "preview" ? "preview_rendered" : "final_rendered");
    saveEpisode(file, ep, { event: "render", profile: profileName, seconds: m.seconds });
    fs.writeFileSync(path.join(outDir, "render-log.json"), JSON.stringify({ ...m, machine: machineInfo() }, null, 2));
    log(`✓ ${rel(out)}\n  ${m.frames} frames in ${m.seconds} s → ${m.renderFps} fps (${m.realtimeFactor}× realtime); node RSS peak ${m.memory.nodeRssPeakMB} MB; system memory in use peak ${m.memory.systemUsedPeakMB}/${m.memory.totalMB} MB`);
  },

  qa: async () => {
    need(1, "ids qa <episode.json> [--profile preview|final]");
    const { ep, file, dir } = loadEpisode(pos[0]);
    const which = flags.profile === "final" ? "final" : "preview";
    const rec = ep.render?.[which];
    if (!rec) throw new IdsError(`no ${which} render recorded (ids render --profile ${which})`);
    const plan = readJson(path.join(dir, "renders", rec.profile, "plan.json"));
    const { qaVideo } = await import("./lib/qa.mjs");
    const r = qaVideo({ file: path.resolve(dir, rec.file), plan, profileName: rec.profile, outDir: path.join(dir, "qa", which) });
    for (const c of r.checks) log(`${c.pass ? "✓" : c.severity === "warn" ? "!" : "✗"} ${c.name}: ${c.value ?? "—"} (expect ${c.expect})`);
    ep.qa = { ...(ep.qa ?? {}), [which]: { passed: r.passed, at: r.at, report: `qa/${which}/QA_REPORT.md` } };
    if (r.passed && which === "preview") advance(ep, "qa_passed");
    saveEpisode(file, ep, { event: "qa", which, passed: r.passed });
    log(`${r.passed ? "✓ QA PASS" : "✗ QA FAIL"} → ${rel(path.join(dir, "qa", which, "QA_REPORT.md"))}  (human checks listed there are still required)`);
    if (!r.passed) process.exitCode = 1;
  },

  deliver: () => {
    need(1, "ids deliver <episode.json>");
    const { ep, file, dir } = loadEpisode(pos[0]);
    const probs = gate(ep, dir, "deliver");
    if (probs.length) { probs.forEach((x) => log(`   - ${x}`)); throw new IdsError("deliver gate failed"); }
    const out = path.join(dir, "delivery");
    fs.mkdirSync(out, { recursive: true });
    const video = path.join(out, `${ep.episodeId}.mp4`);
    fs.copyFileSync(path.resolve(dir, ep.render.final.file), video);
    if (fs.existsSync(path.join(dir, "captions.srt"))) fs.copyFileSync(path.join(dir, "captions.srt"), path.join(out, `${ep.episodeId}.srt`));
    const usedClaims = new Set(ep.script.lines.flatMap((l) => l.claimIds));
    const usedSources = ep.research.sources.filter((s) => ep.research.claims.some((c) => usedClaims.has(c.claimId) && c.sourceIds.includes(s.sourceId)));
    const srcLines = usedSources.map((s) => `- ${s.title} — ${s.publisher}${s.author ? ` (${s.author})` : ""}, ${s.publishedDate === "unknown" ? "date unknown" : s.publishedDate}. ${s.url}`);
    const img = ep.reveal.image;
    const desc = [ep.title, "", ep.credits.descriptionNote, "", `Event date: ${ep.eventDate?.display ?? "see sources"}`, "", "Sources:", ...srcLines, "",
      "Animated scenes are illustrative reconstructions, not footage.", img ? `${img.kind === "photograph" ? "Photo" : "Image"}: ${img.credit} (${img.licence})${img.kind === "illustration" ? ", an illustration, not a photograph" : ""}.` : "",
      `Narration: AI voice (Cartesia).`].filter((x) => x !== null).join("\n");
    fs.writeFileSync(path.join(out, "description.txt"), desc + "\n");
    fs.writeFileSync(path.join(out, "sources.md"), `# Sources — ${ep.title}\n\n${srcLines.join("\n")}\n`);
    writeJson(path.join(out, "manifest.json"), { episodeId: ep.episodeId, video: path.basename(video), deliveredAt: nowIso(), qa: ep.qa, render: ep.render.final, voice: { provider: ep.voice.provider, voiceId: ep.voice.voiceId, modelId: ep.voice.modelId }, safetyReview: ep.safetyReview });
    advance(ep, "delivered");
    saveEpisode(file, ep, { event: "delivered" });
    const cl = loadContentLog();
    cl.entries.push({ date: today(), batchId: ep.approval.batchId, pitchId: ep.approval.pitchId, subject: ep.reveal.name, title: ep.title, state: "delivered", episodeId: ep.episodeId });
    writeJson(contentLogFile(), cl);
    log(`✓ delivered → ${rel(out)}`);
  },

  block: () => {
    need(1, `ids block <episode.json> --stage s --reason "..." [--needs "..."]`);
    const { ep, file } = loadEpisode(pos[0]);
    if (!flags.stage || !flags.reason) throw new IdsError("--stage and --reason are required", 2);
    ep.blockers = [...(ep.blockers ?? []), { stage: String(flags.stage), reason: String(flags.reason), ...(flags.needs ? { needs: String(flags.needs) } : {}) }];
    (ep.history ??= []).push({ at: nowIso(), event: "status_before_block", status: ep.status });
    ep.status = "blocked";
    saveEpisode(file, ep, { event: "blocked", stage: flags.stage });
    log(`episode blocked at ${flags.stage}`);
  },

  unblock: () => {
    need(1, "ids unblock <episode.json>");
    const { ep, file } = loadEpisode(pos[0]);
    const prev = [...(ep.history ?? [])].reverse().find((h) => h.event === "status_before_block");
    ep.blockers = [];
    ep.status = prev?.status && STATUS_ORDER.includes(prev.status) ? prev.status : "approved";
    saveEpisode(file, ep, { event: "unblocked" });
    log(`unblocked → ${ep.status}`);
  },

  demo: () => {
    // copy the FICTIONAL fixture into productions/ so the engine can be exercised without touching the skill folder
    const src = path.join(REPO, ".agents", "skills", "india-defence-stories", "examples", "fictional-demo", "episode");
    const ep = readJson(path.join(src, "episode.json"));
    if (!ep.fixture) throw new IdsError("demo source is not marked fixture:true — refusing");
    const dst = path.join(P.productions, "episodes", ep.episodeId);
    if (fs.existsSync(dst)) { const cur = readJson(path.join(dst, "episode.json")); if (!cur.fixture) throw new IdsError(`${rel(dst)} exists and is not a fixture`); fs.rmSync(dst, { recursive: true, force: true }); }
    fs.cpSync(src, dst, { recursive: true });
    const f = path.join(dst, "episode.json");
    const e = readJson(f);
    e.safetyReview.scriptHash = scriptHash(e);
    writeJson(f, e);
    log(`FICTIONAL demo episode → ${rel(f)}\n  ids tts ${rel(f)} --demo-placeholder   (or: ids timing ${rel(f)} --estimate   for a silent draft)\n  ids timing ${rel(f)}\n  ids render ${rel(f)} --profile preview\n  ids qa ${rel(f)}`);
  },

  benchmark: async () => {
    need(1, "ids benchmark <episode.json> [--seconds 10] [--renderer 2d|3d] [--gl angle,swiftshader] [--profiles preview,final]");
    const { ep, dir } = loadEpisode(pos[0]);
    const seconds = +(flags.seconds ?? 10);
    const gls = String(flags.gl ?? CFG.render.gl).split(",");
    const profiles = String(flags.profiles ?? "preview").split(",");
    let renderer;
    if (flags.renderer !== undefined) {
      if (flags.renderer === true || !["2d", "3d"].includes(String(flags.renderer).toLowerCase())) throw new IdsError("--renderer must be '2d' or '3d'", 2);
      renderer = String(flags.renderer).toLowerCase();
    }
    const { renderVideo } = await import("./lib/render.mjs");
    const machine = machineInfo();
    const results = [];
    for (const pn of profiles) for (const gl of gls) {
      const { plan, profile } = buildPlan(ep, dir, { profileName: pn, renderer });
      const start = Math.min(plan.shots[0]?.from ?? 0, plan.durationInFrames - 1);
      const frameRange = [start, Math.min(plan.durationInFrames - 1, start + Math.round(seconds * plan.fps) - 1)];
      log(`benchmark: profile=${pn} renderer=${plan.renderer} gl=${gl} frames ${frameRange[0]}-${frameRange[1]}`);
      const out = path.join(STUDIO, ".remotion-tmp", `bench_${pn}_${gl}.mp4`);
      try {
        const m = await renderVideo({ plan, profile, out, gl, frameRange, log: () => {} });
        results.push({ profile: pn, renderer: plan.renderer, gl, ...m, out: undefined });
        log(`  ${m.frames} frames in ${m.seconds} s → ${m.renderFps} fps, ${m.realtimeFactor}× realtime, node RSS peak ${m.memory.nodeRssPeakMB} MB, system in use peak ${m.memory.systemUsedPeakMB} MB (Δ ${m.memory.systemDeltaPeakMB} MB)`);
      } catch (e) { results.push({ profile: pn, gl, error: String(e.message).slice(0, 300) }); log(`  failed: ${String(e.message).slice(0, 200)}`); }
      fs.rmSync(out, { force: true });
    }
    const bf = path.join(P.productions, "benchmarks", `benchmark-${today()}-${Date.now() % 100000}.json`);
    writeJson(bf, { at: nowIso(), episode: ep.episodeId, seconds, machine, note: "Measured on THIS machine. Not the i3-3rd-gen target unless the machine field says so; extrapolate with care.", results });
    log(`→ ${rel(bf)}`);
  },
};

const main = async () => {
  if (!cmd || cmd === "--help" || cmd === "-h") return commands.help();
  const fn = commands[cmd];
  if (!fn) { console.error(`unknown command '${cmd}'\n`); console.error(HELP); process.exit(2); }
  await fn();
};

main().catch((e) => {
  const code = e instanceof IdsError ? e.code : 1;
  console.error(code === BLOCKED ? `\n${e.message}` : `error: ${e.message}`);
  if (!(e instanceof IdsError) && process.env.IDS_DEBUG) console.error(e.stack);
  process.exit(code);
});
