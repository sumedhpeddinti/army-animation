// episode.json + library + timing → resolved render plan (inputProps for the DefenceShort composition).
import fs from "node:fs";
import path from "node:path";
import { CFG, P, IdsError } from "./core.mjs";
import { computeTimeline } from "./timeline.mjs";
import { loadLibrary } from "./library.mjs";

/** camera moves that track a walking actor (mirrors FOLLOW_MOVES in src/scene/camera.ts) */
export const FOLLOW_MOVES = new Set(["follow", "follow_behind", "lead"]);
/** environment kinds that are interiors (mirrors INTERIOR in src/scene/environments.ts) */
export const INTERIOR_KINDS = new Set(["command_room", "tent_interior"]);

const hashSeed = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) % 100000; };

const mulberry = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** crowd → deterministic members (jittered grid inside the area, mixed variants, height and phase variety) */
export const expandCrowd = (cr, getAsset) => {
  const r = mulberry(cr.seed ?? 7);
  const variants = cr.pool.map((id) => { const rp = getAsset(id).renderer.params ?? {}; return { outfit: rp.outfit, heightM: rp.heightM ?? 1.75 }; });
  const [x0, z0, x1, z1] = cr.area, w = x1 - x0, d = z1 - z0;
  const cols = Math.max(1, Math.round(Math.sqrt((cr.count * w) / d))), rows = Math.ceil(cr.count / cols);
  const members = [];
  for (let i = 0; i < cr.count; i++) {
    const cx = (i % cols) + 0.5, rz = Math.floor(i / cols) + 0.5;
    members.push({ v: Math.floor(r() * variants.length), x: +(x0 + (cx / cols) * w + (r() - 0.5) * (w / cols) * 0.8).toFixed(3), z: +(z0 + (rz / rows) * d + (r() - 0.5) * (d / rows) * 0.8).toFixed(3), k: Math.floor(r() * 8), s: +(0.9 + r() * 0.18).toFixed(3) });
  }
  return { variants, members, pose: cr.pose ?? "stand", heading: cr.heading ?? [1, 0], speed: cr.speed ?? (cr.pose === "walk" ? 1.1 : 0), area: cr.area };
};

/** split a line into caption chunks (≤ maxWords) spread over its time window by character length */
export const captionChunks = (text, start, end, maxWords = 6) => {
  const w = text.split(/\s+/).filter(Boolean), chunks = [];
  const n = Math.ceil(w.length / maxWords), per = Math.ceil(w.length / Math.max(1, n));
  for (let i = 0; i < w.length; i += per) chunks.push(w.slice(i, i + per).join(" "));
  const total = chunks.reduce((s, c) => s + c.length, 0) || 1;
  let t = start;
  return chunks.map((c) => { const d = ((end - start) * c.length) / total; const r = { start: t, end: t + d, text: c }; t += d; return r; });
};

/** resolve renderer ('3d' | '2d'): explicit option > IDS_RENDERER env > cfg.render.renderer > '3d' default */
export const resolveRenderer = (explicit, cfg = CFG) => {
  const envR = cfg === CFG ? process.env.IDS_RENDERER : undefined;
  const raw = explicit ?? envR ?? cfg.render?.renderer ?? "3d";
  const r = String(raw).toLowerCase();
  if (r !== "2d" && r !== "3d") throw new IdsError(`unknown renderer '${raw}' (expected 2d or 3d)`, 2);
  return r;
};

export const buildPlan = (ep, epDir, { profileName = "preview", cfg = CFG, publicRel, renderer } = {}) => {
  const chosenRenderer = resolveRenderer(renderer, cfg);
  const prof = cfg.render.profiles[profileName];
  if (!prof) throw new IdsError(`unknown render profile '${profileName}' (have: ${Object.keys(cfg.render.profiles).join(", ")})`);
  const fps = cfg.video.fps, F = (s) => Math.round(s * fps);
  const tl = computeTimeline(ep, cfg);
  if (tl.errors.length) throw new IdsError(`timeline errors:\n  ${tl.errors.join("\n  ")}`);
  const lib = loadLibrary(epDir);
  const get = (id, type) => {
    const rec = lib.get(id)?.asset;
    if (!rec) throw new IdsError(`asset ${id} not found`);
    if (type && rec.assetType !== type) throw new IdsError(`asset ${id} is a ${rec.assetType}, expected ${type}`);
    return rec;
  };
  const envOf = (id) => { const a = get(id, "environment"); return { ...(a.renderer.params ?? {}), kind: a.renderer.params?.kind ?? "default", seed: a.renderer.params?.seed ?? hashSeed(id) }; };
  const shotsById = Object.fromEntries(ep.storyboard.shots.map((s) => [s.shotId, s]));
  let prevSide = 1;
  const shots = tl.shots.map((t, i) => {
    const s = shotsById[t.shotId];
    // an unset side alternates for variety — except on follow moves, where it carries over to keep screen direction
    const side = s.camera.side ?? (FOLLOW_MOVES.has(s.camera.move) ? prevSide : i % 2 ? -1 : 1);
    prevSide = side;
    return {
      shotId: s.shotId, from: F(t.start), to: F(t.end), env: envOf(s.environment), timeOfDay: s.timeOfDay, weather: s.weather ?? "clear",
      transition: s.transition ?? "dip",
      camera: { move: s.camera.move, framing: s.camera.framing ?? "medium", focus: s.camera.focus ?? null, side },
      actors: s.actors.map((a, k) => {
        const rec = get(a.assetId, "character"), rp = rec.renderer.params ?? {};
        return { outfit: rp.outfit, heightM: rp.heightM ?? 1.75, x: a.x ?? (k - (s.actors.length - 1) / 2) * 1.4, z: a.z ?? 0, pose: a.pose ?? "stand",
          facing: a.facing ?? "front", expr: a.expr ?? rp.expr ?? "neutral", walkTo: a.walkTo, seed: (rp.seed ?? hashSeed(a.assetId)) + k * 13 };
      }),
      vehicles: (s.vehicles ?? []).map((v) => { const rp = get(v.assetId, "vehicle").renderer.params ?? {}; return { type: rp.type, colors: rp.colors, params: { ...rp, markings: rp.markings !== false }, scale: rp.scale ?? 1, motion: v.motion, from: v.from, to: v.to }; }),
      props: (s.props ?? []).map((pr) => { const rp = get(pr.assetId, "prop").renderer.params ?? {}; return { type: rp.type, params: rp, x: pr.x, y: pr.y ?? 0, z: pr.z, scale: pr.scale ?? rp.scale ?? 1, rotY: pr.rotY ?? 0 }; }),
      crowd: s.crowd ? expandCrowd(s.crowd, (id) => get(id, "character")) : null,
      onScreenText: s.onScreenText ?? null, reconstruction: !!s.reconstruction,
    };
  });
  // media → public/ep/<id>/ (served by Remotion's staticFile)
  const pubDir = path.join(P.publicEp, ep.episodeId);
  const pub = publicRel ?? `ep/${ep.episodeId}`;
  fs.mkdirSync(pubDir, { recursive: true });
  const stage = (src, name) => { fs.copyFileSync(src, path.join(pubDir, name)); return `${pub}/${name}`; };
  let audio = null;
  const mix = ep.voice?.mixFile && path.resolve(epDir, ep.voice.mixFile), dry = ep.voice?.audioFile && path.resolve(epDir, ep.voice.audioFile);
  if (mix && fs.existsSync(mix)) audio = stage(mix, "audio.wav");
  else if (dry && fs.existsSync(dry)) audio = stage(dry, "audio.wav");
  const r = ep.reveal;
  let image = null;
  if (r.image) {
    const src = path.resolve(epDir, r.image.file);
    if (!fs.existsSync(src)) throw new IdsError(`reveal image not found: ${r.image.file}`);
    image = { src: stage(src, `reveal${path.extname(src).toLowerCase()}`), kind: r.image.kind, credit: r.image.credit, licence: r.image.licence, aiGenerated: !!r.image.aiGenerated };
  }
  const captions = ep.captions?.show === false ? [] : ep.script.lines.flatMap((l) => {
    const t = tl.lines.find((x) => x.lineId === l.lineId);
    return captionChunks(l.text, t.start, t.end).map((c) => ({ from: F(c.start), to: F(c.end), text: c.text }));
  });
  const banners = [];
  if (ep.fixture) banners.push("FICTIONAL TEST · NOT A REAL STORY");
  if (ep.voice?.provider === "demo_placeholder") banners.push("DEMO PLACEHOLDER VOICE · NOT FOR PUBLICATION");
  if (!audio) banners.push("SILENT DRAFT · NO NARRATION YET");
  const lastShot = ep.storyboard.shots[ep.storyboard.shots.length - 1];
  const plan = {
    planVersion: 1, renderer: chosenRenderer, episodeId: ep.episodeId, title: ep.title, channelName: cfg.channelName, fps, width: cfg.video.width, height: cfg.video.height,
    durationInFrames: F(tl.total), profile: { scale: prof.scale, antialias: prof.antialias, outline: prof.outline, particles: prof.particles },
    audio, captions, showCaptions: ep.captions?.show !== false, shots,
    reveal: { from: F(tl.revealStart), to: F(tl.revealEnd), mode: r.mode, name: r.name, designationAtTime: r.designationAtTime ?? null, idLine: r.idLine, image,
      backdrop: r.backdropEnvironment ? envOf(r.backdropEnvironment) : null, timeOfDay: lastShot?.timeOfDay ?? "golden" },
    slate: { from: F(tl.revealEnd), to: F(tl.total), lines: ep.credits.slateLines },
    banners,
  };
  return { plan, timeline: tl, profile: prof };
};
