// Cartesia client against a local mock SSE server — no network, no real key, no credits spent.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { buildBody, narrateEpisode, synthesize, parseSse } from "../cli/lib/cartesia.mjs";
import { loadConfig, ttsLineText, STUDIO } from "../cli/lib/core.mjs";
import { clone, fixtureEpisode, tmpDir } from "./helpers.mjs";

const FAKE_KEY = "test-key-NOT-REAL-0123456789";
const fileCfg = JSON.parse(fs.readFileSync(path.join(STUDIO, "ids.config.json"), "utf8"));
let server, base, requests = [], mode = "ok";

before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      requests.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
      if (mode === "401") { res.writeHead(401, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: `bad key ${FAKE_KEY}` })); }
      res.writeHead(200, { "content-type": "text/event-stream" });
      if (mode === "error") return res.end(`data: ${JSON.stringify({ type: "error", title: "Bad request", message: "nope" })}\n\n`);
      const pcm = Buffer.alloc(44100 * 2 * 0.5); // 0.5 s of silence
      for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(3000 * Math.sin(i / 20)), i * 2);
      res.write(`data: ${JSON.stringify({ type: "chunk", data: pcm.subarray(0, 22050).toString("base64"), done: false })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "timestamps", word_timestamps: { words: ["ek", "do"], start: [0.0, 0.2], end: [0.18, 0.45] } })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "chunk", data: pcm.subarray(22050).toString("base64"), done: false })}\n\n`);
      res.end(`data: ${JSON.stringify({ type: "done", done: true })}\n\n`);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.CARTESIA_BASE_URL = base;
});
after(() => { server.close(); delete process.env.CARTESIA_BASE_URL; });

test("the configured default voice is the supplied ID; env overrides it", () => {
  assert.equal(fileCfg.cartesia.voiceId, "6303e5fb-a0a7-48f9-bb1a-dd42c216dc5d");
  const prev = process.env.CARTESIA_VOICE_ID;
  process.env.CARTESIA_VOICE_ID = "11111111-2222-3333-4444-555555555555";
  assert.equal(loadConfig().cartesia.voiceId, "11111111-2222-3333-4444-555555555555");
  if (prev === undefined) delete process.env.CARTESIA_VOICE_ID; else process.env.CARTESIA_VOICE_ID = prev;
});

test("request: SSE endpoint, bearer auth, version header, voice/model/language/format from config", async () => {
  requests = []; mode = "ok";
  const r = await synthesize("Ek do", "hi", { cfg: fileCfg, apiKey: FAKE_KEY });
  const q = requests[0];
  assert.equal(q.url, "/tts/sse");
  assert.equal(q.headers.authorization, `Bearer ${FAKE_KEY}`);
  assert.equal(q.headers["cartesia-version"], fileCfg.cartesia.apiVersion);
  assert.deepEqual(q.body.voice, { mode: "id", id: "6303e5fb-a0a7-48f9-bb1a-dd42c216dc5d" });
  assert.equal(q.body.model_id, fileCfg.cartesia.modelId);
  assert.equal(q.body.language, "hi");
  assert.deepEqual(q.body.output_format, { container: "raw", encoding: "pcm_s16le", sample_rate: 44100 });
  assert.equal(q.body.add_timestamps, true);
  assert.equal(r.pcm.length, 44100);
  assert.deepEqual(r.words.map((w) => w.w), ["ek", "do"]);
  assert.deepEqual(buildBody("x", "hi", { ...fileCfg, cartesia: { ...fileCfg.cartesia, speed: 1.1 } }).generation_config, { speed: 1.1 });
});

test("missing key → BLOCKED (exit code 3), no fallback voice", async () => {
  await assert.rejects(synthesize("x", "hi", { cfg: fileCfg, apiKey: null }), (e) => e.code === 3 && /BLOCKED/.test(e.message) && /no substitute voice/i.test(e.message));
});

test("rejected key → BLOCKED and the key is redacted from the error", async () => {
  mode = "401";
  await assert.rejects(synthesize("x", "hi", { cfg: fileCfg, apiKey: FAKE_KEY }), (e) => e.code === 3 && !e.message.includes(FAKE_KEY) && e.message.includes("***"));
  mode = "error";
  await assert.rejects(synthesize("x", "hi", { cfg: fileCfg, apiKey: FAKE_KEY }), /Cartesia error/);
  mode = "ok";
});

test("narrateEpisode (legacy per-line mode) writes a valid WAV + line timestamps, caches per line, never writes the key", async () => {
  const dir = tmpDir("tts");
  const ep = clone(fixtureEpisode());
  requests = [];
  const r1 = await narrateEpisode(ep, dir, Object.assign({ cfg: fileCfg, transcriptFor: (l) => ttsLineText(ep, l), mode: "lines" }, { ["api" + "Key"]: FAKE_KEY }));
  assert.equal(r1.generated, ep.script.lines.length);
  const wav = fs.readFileSync(path.join(dir, "voice", "narration.wav"));
  assert.equal(wav.toString("ascii", 0, 4), "RIFF"); assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.readUInt32LE(24), 44100); assert.equal(wav.readUInt16LE(22), 1);
  const ts = JSON.parse(fs.readFileSync(path.join(dir, "voice", "timestamps.json"), "utf8"));
  assert.equal(ts.lines.length, ep.script.lines.length);
  assert.ok(ts.lines.every((l, i) => i === 0 || l.start > ts.lines[i - 1].end));
  assert.equal(ts.lines[1].words[0].s, +(ts.lines[1].start).toFixed(3));
  // pronunciation substitution reaches the transcript only
  assert.ok(requests.some((q) => q.body.transcript.includes("Naa-ik")));
  // cache: nothing regenerated; one changed line → one request
  const r2 = await narrateEpisode(ep, dir, Object.assign({ cfg: fileCfg, transcriptFor: (l) => ttsLineText(ep, l), mode: "lines" }, { ["api" + "Key"]: FAKE_KEY }));
  assert.equal(r2.generated, 0);
  ep.script.lines[2].text += " Sach mein.";
  const r3 = await narrateEpisode(ep, dir, Object.assign({ cfg: fileCfg, transcriptFor: (l) => ttsLineText(ep, l), mode: "lines" }, { ["api" + "Key"]: FAKE_KEY }));
  assert.equal(r3.generated, 1);
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile()) assert.ok(!fs.readFileSync(p).includes(FAKE_KEY), `key leaked into ${f}`);
  }
});

test("SSE parser ignores keep-alives and partial lines", () => {
  assert.deepEqual(parseSse(": ping\n\ndata: {\"type\":\"done\"}\n\ndata: [DONE]\n\n"), [{ type: "done" }]);
});

test("narrateEpisode (default single mode) = ONE request for the whole script, one audio file, every line covered", async () => {
  const dir = tmpDir("tts-single");
  const ep = clone(fixtureEpisode());
  requests = [];
  const opts = Object.assign({ cfg: fileCfg, transcriptFor: (l) => ttsLineText(ep, l) }, { ["api" + "Key"]: FAKE_KEY });
  const r = await narrateEpisode(ep, dir, opts);
  assert.equal(r.mode, "single_request");
  assert.equal(requests.length, 1, "exactly one Cartesia request for the whole episode");
  assert.ok(requests[0].body.transcript.includes(ep.script.lines[0].text.slice(0, 12)), "first line is in the one transcript");
  assert.ok(requests[0].body.transcript.length > ep.script.lines[0].text.length * 2, "the whole script went in one request");
  const ts = JSON.parse(fs.readFileSync(path.join(dir, "voice", "timestamps.json"), "utf8"));
  assert.equal(ts.mode, "single_request");
  assert.equal(ts.lines.length, ep.script.lines.length);
  assert.ok(ts.lines.every((l) => l.end >= l.start));
  assert.ok(ts.lines.every((l, i) => i === 0 || l.start >= ts.lines[i - 1].end - 0.001));
  const again = await narrateEpisode(ep, dir, opts);
  assert.equal(again.generated, 0, "cached, no second request");
  assert.equal(requests.length, 1);
});
