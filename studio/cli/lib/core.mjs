// Shared helpers: config, paths, JSON IO, hashing, episode history. No secrets are ever read here except for
// presence checks (the Cartesia key is read only inside cartesia.mjs and never logged or written).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const REPO = path.resolve(STUDIO, "..");

export const loadConfig = () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(STUDIO, "ids.config.json"), "utf8"));
  if (process.env.CARTESIA_VOICE_ID) cfg.cartesia.voiceId = process.env.CARTESIA_VOICE_ID;
  if (process.env.CARTESIA_MODEL_ID) cfg.cartesia.modelId = process.env.CARTESIA_MODEL_ID;
  if (process.env.IDS_GL) cfg.render.gl = process.env.IDS_GL;
  if (process.env.IDS_RENDERER) cfg.render.renderer = process.env.IDS_RENDERER;
  return cfg;
};
export const CFG = loadConfig();
export const P = {
  productions: path.resolve(STUDIO, process.env.IDS_PRODUCTIONS || CFG.paths.productions),
  library: path.resolve(STUDIO, CFG.paths.library),
  schemas: path.resolve(STUDIO, CFG.paths.schemas),
  templates: path.resolve(STUDIO, CFG.paths.templates),
  publicEp: path.resolve(STUDIO, CFG.paths.publicEpisodes),
  tmp: path.resolve(STUDIO, process.env.REMOTION_TMP || CFG.paths.remotionTmp),
};

export const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
export const writeJson = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2) + "\n", "utf8"); };
export const sha = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16);
export const nowIso = () => new Date().toISOString();
export const today = () => new Date().toISOString().slice(0, 10);
export const rel = (f) => path.relative(REPO, f).replace(/\\/g, "/");

export class IdsError extends Error {
  constructor(msg, code = 1) { super(msg); this.code = code; }
}
/** exit code 3 = BLOCKED (missing credential/tool): a recorded, resumable state, not a failure of the agent */
export const BLOCKED = 3;

export const episodeDir = (epFile) => path.dirname(path.resolve(epFile));
export const loadEpisode = (epFile) => {
  const f = path.resolve(epFile);
  if (!fs.existsSync(f)) throw new IdsError(`episode not found: ${epFile}`);
  return { file: f, dir: path.dirname(f), ep: readJson(f) };
};
export const saveEpisode = (file, ep, event) => {
  if (event) (ep.history ??= []).push({ at: nowIso(), ...event });
  writeJson(file, ep);
};

/** text actually sent to TTS (pronunciation `say` spellings substituted), per line */
export const ttsLineText = (ep, line) => {
  let t = line.text;
  for (const p of ep.script.pronunciation ?? []) {
    const esc = p.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, "giu"), p.say);
  }
  return t;
};
/** hash of everything that changes the narration audio */
export const voiceHash = (ep, cfg = CFG) => sha(JSON.stringify({
  lines: ep.script.lines.map((l) => ttsLineText(ep, l)), v: cfg.cartesia.voiceId, m: cfg.cartesia.modelId,
  lang: cfg.cartesia.languageFor[ep.language], speed: cfg.cartesia.speed, emo: cfg.cartesia.emotion, dict: cfg.cartesia.pronunciationDictId,
}));
/** hash of the reviewable content (script text + on-screen text) for the safety sign-off */
export const scriptHash = (ep) => sha(JSON.stringify({ l: ep.script.lines.map((l) => l.text), o: ep.storyboard.shots.map((s) => s.onScreenText?.text ?? ""), r: [ep.reveal?.name, ep.reveal?.designationAtTime, ep.reveal?.idLine] }));

export const words = (s) => s.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

export const STATUS_ORDER = ["approved", "researched", "scripted", "storyboarded", "assets_ready", "voiced", "timed", "preview_rendered", "qa_passed", "final_rendered", "delivered"];
export const statusAtLeast = (ep, s) => STATUS_ORDER.indexOf(ep.status) >= STATUS_ORDER.indexOf(s);
export const advance = (ep, s) => { if (STATUS_ORDER.indexOf(s) > STATUS_ORDER.indexOf(ep.status)) ep.status = s; };
