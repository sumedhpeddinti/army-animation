// Cartesia TTS client (POST /tts/sse, raw pcm_s16le + word timestamps).
// SECURITY: the API key is read ONLY from process.env.CARTESIA_API_KEY, passed in the Authorization header and
// never printed, logged, written to disk or included in error messages (redact() scrubs it from server replies).
import fs from "node:fs";
import path from "node:path";
import { CFG, IdsError, BLOCKED, sha } from "./core.mjs";

export const KEY_ENV = "CARTESIA_API_KEY";

export const missingKeyMessage = () => [
  `BLOCKED: ${KEY_ENV} is not set, so Cartesia narration cannot be generated.`,
  "",
  "Fix (the key is never stored in the repo):",
  `  PowerShell (this session):   $env:${KEY_ENV} = "<your key>"`,
  `  PowerShell (persist, user):  [Environment]::SetEnvironmentVariable("${KEY_ENV}", "<your key>", "User")   then open a new terminal`,
  `  bash:                        export ${KEY_ENV}=<your key>`,
  "Then re-run: ids doctor   and   ids tts <episode.json>",
  "",
  "Manual fallback (no substitute voice is used automatically):",
  "  1. Generate the narration yourself in the Cartesia playground with the configured voice ID, one clip per",
  "     script line or one clip for the whole script (Roman-script Hinglish, language 'hi').",
  "  2. Save it as <episode>/voice/narration.wav (44.1 kHz mono WAV).",
  "  3. Run: ids tts <episode.json> --import voice/narration.wav   (line timing is then estimated and must be",
  "     checked; the final render refuses estimated timing unless you pass --allow-estimated-timing).",
].join("\n");

export const getKey = () => {
  const k = process.env[KEY_ENV];
  return k && k.trim() ? k.trim() : null;
};

const redact = (s, key) => (key ? String(s).split(key).join("***") : String(s));

/** request body for one transcript (exported for tests) */
export const buildBody = (transcript, language, cfg = CFG) => {
  const c = cfg.cartesia;
  const body = {
    model_id: c.modelId,
    transcript,
    voice: { mode: "id", id: c.voiceId },
    output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: c.sampleRate },
    language,
    add_timestamps: true,
  };
  const gen = {};
  if (typeof c.speed === "number" && c.speed !== 1) gen.speed = c.speed;
  if (typeof c.volume === "number" && c.volume !== 1) gen.volume = c.volume;
  if (c.emotion) gen.emotion = c.emotion;
  if (Object.keys(gen).length) body.generation_config = gen;
  if (c.pronunciationDictId) body.pronunciation_dict_id = c.pronunciationDictId;
  return body;
};

/** parse an SSE text body into Cartesia events */
export const parseSse = (text) => {
  const events = [];
  for (const block of text.replace(/\r\n/g, "\n").split("\n\n")) {
    const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
    if (!data || data === "[DONE]") continue;
    try { events.push(JSON.parse(data)); } catch { /* ignore keep-alives / partial lines */ }
  }
  return events;
};

/** synthesize one transcript → { pcm: Buffer (s16le mono), words: [{w,s,e}] } */
export const synthesize = async (transcript, language, { cfg = CFG, apiKey = getKey(), fetchImpl = globalThis.fetch } = {}) => {
  if (!apiKey) throw new IdsError(missingKeyMessage(), BLOCKED);
  const c = cfg.cartesia;
  const url = `${(process.env.CARTESIA_BASE_URL || c.baseUrl).replace(/\/$/, "")}/tts/sse`;
  let res;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Cartesia-Version": c.apiVersion, "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(buildBody(transcript, language, cfg)),
    });
  } catch (e) {
    throw new IdsError(`BLOCKED: could not reach Cartesia (${redact(e.message, apiKey)}). Check the network and retry; no other voice is substituted.`, BLOCKED);
  }
  const text = await res.text();
  if (!res.ok) {
    const auth = res.status === 401 || res.status === 403;
    throw new IdsError(`${auth ? "BLOCKED: " : ""}Cartesia HTTP ${res.status}${auth ? " (the API key was rejected — check CARTESIA_API_KEY; it is not shown here)" : ""}: ${redact(text, apiKey).slice(0, 300)}`, auth || res.status === 402 || res.status === 429 ? BLOCKED : 1);
  }
  const chunks = [];
  const words = [];
  for (const ev of parseSse(text)) {
    if (ev.type === "error" || ev.error) throw new IdsError(`Cartesia error: ${redact(ev.title ?? "", apiKey)} ${redact(ev.message ?? ev.error ?? "", apiKey)}`.trim());
    if (ev.type === "chunk" && typeof ev.data === "string") chunks.push(Buffer.from(ev.data, "base64"));
    const wt = ev.word_timestamps;
    if (ev.type === "timestamps" && wt?.words) wt.words.forEach((w, i) => words.push({ w, s: wt.start[i], e: wt.end[i] }));
  }
  const pcm = Buffer.concat(chunks);
  if (!pcm.length) throw new IdsError("Cartesia returned no audio for a line (empty stream)");
  return { pcm, words };
};

// ---------- WAV helpers (16-bit mono PCM) ----------
export const wavHeader = (dataBytes, sampleRate, channels = 1) => {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + dataBytes, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * channels * 2, 28); h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(dataBytes, 40);
  return h;
};
export const writeWav = (file, pcm, sampleRate) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.concat([wavHeader(pcm.length, sampleRate), pcm])); };
export const silence = (seconds, sampleRate) => Buffer.alloc(Math.round(seconds * sampleRate) * 2);

/** per-line cache key: everything that changes this line's audio */
export const lineCacheKey = (transcript, language, cfg = CFG) => { const c = cfg.cartesia; return sha(JSON.stringify({ t: transcript, v: c.voiceId, m: c.modelId, l: language, sp: c.speed, e: c.emotion, d: c.pronunciationDictId, sr: c.sampleRate, av: c.apiVersion })); };

export const LEAD_IN = 0.3;
export const GAP = 0.35;

// ---------- single-request narration: align one word stream back onto the script lines ----------
const normWord = (w) => String(w).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
export const tokenize = (text) => String(text).split(/\s+/).map(normWord).filter(Boolean);

/** longest-common-subsequence alignment of expected tokens against a stream window → [[expectIdx, streamIdx], ...] */
const lcsAlign = (expect, stream) => {
  const n = expect.length, m = stream.length;
  if (!n || !m) return [];
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = expect[i] === stream[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (expect[i] === stream[j]) { pairs.push([i, j]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  return pairs;
};

/** order-preserving mapping of line transcripts onto the word stream; unmatched lines split the gap evenly */
export const alignLinesToWords = (transcripts, words, durationSec) => {
  const segs = transcripts.map((t) => ({ tokens: tokenize(t), matched: null }));
  let ptr = 0;
  for (const seg of segs) {
    if (!seg.tokens.length) continue;
    const windowEnd = Math.min(words.length, ptr + seg.tokens.length * 4 + 16);
    const stream = words.slice(ptr, windowEnd).map((w) => normWord(w.w));
    const pairs = lcsAlign(seg.tokens, stream);
    if (!pairs.length) continue;
    const first = ptr + pairs[0][1], last = ptr + pairs[pairs.length - 1][1];
    seg.matched = { first, last };
    ptr = last + 1;
  }
  const anchors = segs.map((s) => (s.matched ? { start: words[s.matched.first].s, end: words[s.matched.last].e } : null));
  const filled = anchors.map((a) => (a ? { ...a } : null));
  let prevEnd = 0;
  for (let i = 0; i < filled.length;) {
    if (filled[i]) { prevEnd = Math.max(prevEnd, filled[i].end); i++; continue; }
    let j = i; while (j < filled.length && !filled[j]) j++;
    const start = Math.max(prevEnd, i === 0 ? 0 : anchors[i - 1] ? anchors[i - 1].end : 0);
    const end = j < filled.length && anchors[j] ? Math.max(anchors[j].start, start) : Math.max(durationSec, start);
    const n = j - i, span = Math.max(end - start, 0);
    for (let k = 0; k < n; k++) filled[i + k] = { start: start + (span * k) / n, end: start + (span * (k + 1)) / n };
    prevEnd = Math.max(prevEnd, end);
    i = j;
  }
  for (let i = 1; i < filled.length; i++) {
    if (filled[i].start < filled[i - 1].end) filled[i].start = filled[i - 1].end;
    if (filled[i].end < filled[i].start) filled[i].end = filled[i].start;
  }
  return filled.map((f, i) => {
    const m = segs[i].matched;
    const ws = m ? words.slice(m.first, m.last + 1) : words.filter((w) => { const mid = (w.s + w.e) / 2; return mid >= f.start - 1e-6 && mid <= f.end + 1e-6; });
    return { start: f.start, end: f.end, words: ws };
  });
};

/**
 * Narrate the WHOLE script in ONE Cartesia request (one audio file), then map the returned word timestamps back onto
 * the script lines so line/shot timing stays exact. Cached as one clip keyed on the full transcript + voice config.
 */
export const narrateSingle = async (ep, epDir, { cfg = CFG, apiKey = getKey(), fetchImpl, transcriptFor, force = false, log = () => {} } = {}) => {
  if (!apiKey) throw new IdsError(missingKeyMessage(), BLOCKED);
  const sr = cfg.cartesia.sampleRate;
  const language = cfg.cartesia.languageFor[ep.language];
  const cacheDir = path.join(epDir, "voice", "cache");
  fs.mkdirSync(cacheDir, { recursive: true });
  const transcripts = ep.script.lines.map((l) => transcriptFor(l));
  const fullText = transcripts.join(" ");
  const key = lineCacheKey(fullText, language, cfg);
  const pf = path.join(cacheDir, `single-${key}.pcm`), jf = path.join(cacheDir, `single-${key}.json`);
  let pcm, words, generated = 0, cached = 0;
  if (!force && fs.existsSync(pf) && fs.existsSync(jf)) { pcm = fs.readFileSync(pf); words = JSON.parse(fs.readFileSync(jf, "utf8")).words; cached = 1; }
  else {
    log(`  one request for the whole script (${transcripts.length} lines, ${fullText.length} chars)`);
    ({ pcm, words } = await synthesize(fullText, language, { cfg, apiKey, fetchImpl }));
    fs.writeFileSync(pf, pcm); fs.writeFileSync(jf, JSON.stringify({ transcript: fullText, words }));
    generated = 1;
  }
  const speechSec = pcm.length / 2 / sr;
  const segs = alignLinesToWords(transcripts, words, speechSec);
  const pcmAll = Buffer.concat([silence(LEAD_IN, sr), pcm]);
  const audioFile = path.join(epDir, "voice", "narration.wav");
  writeWav(audioFile, pcmAll, sr);
  const total = pcmAll.length / 2 / sr;
  const lines = ep.script.lines.map((line, i) => ({
    lineId: line.lineId,
    start: +(segs[i].start + LEAD_IN).toFixed(3),
    end: +(segs[i].end + LEAD_IN).toFixed(3),
    words: segs[i].words.map((w) => ({ w: w.w, s: +(w.s + LEAD_IN).toFixed(3), e: +(w.e + LEAD_IN).toFixed(3) })),
  }));
  const tsFile = path.join(epDir, "voice", "timestamps.json");
  fs.writeFileSync(tsFile, JSON.stringify({ source: "cartesia_word_timestamps", mode: "single_request", sampleRate: sr, durationSec: +total.toFixed(3), lines }, null, 2));
  return { audioFile, tsFile, durationSec: total, generated, cached, mode: "single_request" };
};

/**
 * Legacy path: one request per line (per-line cache in <epDir>/voice/cache), assembled with fixed gaps.
 * Kept for offline/partial regeneration; `mode: "single"` is the default because the voice should be one take.
 */
export const narrateLines = async (ep, epDir, { cfg = CFG, apiKey = getKey(), fetchImpl, transcriptFor, force = false, log = () => {} } = {}) => {
  if (!apiKey) throw new IdsError(missingKeyMessage(), BLOCKED);
  const sr = cfg.cartesia.sampleRate;
  const language = cfg.cartesia.languageFor[ep.language];
  const cacheDir = path.join(epDir, "voice", "cache");
  fs.mkdirSync(cacheDir, { recursive: true });
  const parts = [silence(LEAD_IN, sr)];
  let t = LEAD_IN, generated = 0, cached = 0;
  const lines = [];
  for (const [i, line] of ep.script.lines.entries()) {
    const transcript = transcriptFor(line);
    const key = lineCacheKey(transcript, language, cfg);
    const pf = path.join(cacheDir, `${key}.pcm`), jf = path.join(cacheDir, `${key}.json`);
    let pcm, words;
    if (!force && fs.existsSync(pf) && fs.existsSync(jf)) { pcm = fs.readFileSync(pf); words = JSON.parse(fs.readFileSync(jf, "utf8")).words; cached++; }
    else {
      log(`  ${line.lineId}: synthesizing (${transcript.length} chars)`);
      ({ pcm, words } = await synthesize(transcript, language, { cfg, apiKey, fetchImpl }));
      fs.writeFileSync(pf, pcm); fs.writeFileSync(jf, JSON.stringify({ lineId: line.lineId, transcript, words }));
      generated++;
    }
    const dur = pcm.length / 2 / sr;
    lines.push({ lineId: line.lineId, start: +t.toFixed(3), end: +(t + dur).toFixed(3), words: words.map((w) => ({ w: w.w, s: +(t + w.s).toFixed(3), e: +(t + w.e).toFixed(3) })) });
    parts.push(pcm);
    t += dur;
    if (i < ep.script.lines.length - 1) { parts.push(silence(GAP, sr)); t += GAP; }
  }
  const pcmAll = Buffer.concat(parts);
  const audioFile = path.join(epDir, "voice", "narration.wav");
  writeWav(audioFile, pcmAll, sr);
  const tsFile = path.join(epDir, "voice", "timestamps.json");
  fs.writeFileSync(tsFile, JSON.stringify({ source: "cartesia_word_timestamps", sampleRate: sr, durationSec: +(pcmAll.length / 2 / sr).toFixed(3), lines }, null, 2));
  return { audioFile, tsFile, durationSec: pcmAll.length / 2 / sr, generated, cached };
};

/**
 * Narrate an episode. Default `mode: "single"` = ONE request for the whole script → one continuous narration.wav
 * (the voice performs the script as a single take, no per-line clips stitched together). `mode: "lines"` keeps the
 * legacy per-line path for partial/offline regeneration.
 */
export const narrateEpisode = async (ep, epDir, opts = {}) => {
  const mode = opts.mode ?? "single";
  const fn = mode === "lines" ? narrateLines : narrateSingle;
  const r = await fn(ep, epDir, opts);
  return { ...r, mode: mode === "lines" ? "per_line" : "single_request" };
};
