// Tests for the 2D vector renderer (Round 3):
// - plan.renderer default & overrides, CLI --renderer flag, approved 2D library records
// - camera2d: 14 moves, 4-layer parallax (0.2x/0.45x/1.0x/1.35x), push_in 1.00->1.18, snap_zoom 1.25 punch + 3f settle,
//   close_up >= 1.6x, 6-frame whip_pan smear, safe-area head/face preservation, and amplitude >= 1.03 OR >= 1.2% width
// - rig2d: jointed segments, 4-key walk cycle + arm counter-swing, all 6 poses & 14 Expr, blink <= 5 s, breath >= 2 px,
//   outline weight hierarchy (silhouette ~8 / structure ~3 / detail ~1.5 px at 1080)
// - shadows2d: contact shadow for every actor, prop & vehicle, per-env sun dir, depth blur, blue-grey on snow
// - fire & firelight: >= 5 tongues & >= 12 embers per fire node, burning_structure + campfire ~2.5 m rim + pools + falloff
// - byte-identical PNG render determinism via Remotion
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CFG, P, readJson } from "../cli/lib/core.mjs";
import { buildPlan, resolveRenderer } from "../cli/lib/plan.mjs";
import { renderStills } from "../cli/lib/render.mjs";
import { loadLibrary } from "../cli/lib/library.mjs";
import { EMPTY_PLAN } from "../src/plan.ts";
import { actorPos2D, computeCamera2D, FRAMING_ZOOM, measureCameraAmplitude, PARALLAX_FACTORS, projectPoint, STAGE } from "../src/scene2d/camera2d.ts";
import { evaluateShotFireLighting } from "../src/scene2d/firelight2d.ts";
import { ambientMotes, clothFlutter, fire, smoke } from "../src/scene2d/fxMath2d.ts";
import { blinkAt, blinkIntervalSec, computeActorRig, sample4KeyWalkCycle } from "../src/scene2d/rig2d.ts";
import { collectShotContactShadows } from "../src/scene2d/shadows2d.ts";
import { flagGeometry } from "../src/engine/flag.ts";
import { fixtureEpisode, FIX_EP_DIR, ids, tmpDir } from "./helpers.mjs";

const lib = loadLibrary();
const MAROON_EP = path.join(P.productions, "episodes", "2026-12-07-the-maroon-angels-india-s-unarmed-medics", "episode.json");
const CAM_OPS = { ppm: STAGE.ppm, actorPos2D, computeCamera2D, projectPoint };

test("plan carries renderer, EMPTY_PLAN and bare config default to 3d, ids.config.json uses 2d", () => {
  assert.equal(EMPTY_PLAN.renderer, "3d");
  assert.equal(CFG.render.renderer, "2d");

  const bareCfg = JSON.parse(JSON.stringify(CFG));
  delete bareCfg.render.renderer;
  assert.equal(resolveRenderer(undefined, bareCfg), "3d");

  const defPlan = buildPlan(fixtureEpisode(), FIX_EP_DIR, { profileName: "preview", cfg: bareCfg }).plan;
  assert.equal(defPlan.renderer, "3d");

  const cfgPlan = buildPlan(fixtureEpisode(), FIX_EP_DIR, { profileName: "preview" }).plan;
  assert.equal(cfgPlan.renderer, "2d");

  const explicit3d = buildPlan(fixtureEpisode(), FIX_EP_DIR, { profileName: "preview", renderer: "3d" }).plan;
  assert.equal(explicit3d.renderer, "3d");
});

test("IDS_RENDERER env override switches built plan renderer", () => {
  const prev = process.env.IDS_RENDERER;
  try {
    process.env.IDS_RENDERER = "3d";
    assert.equal(buildPlan(fixtureEpisode(), FIX_EP_DIR, { profileName: "preview" }).plan.renderer, "3d");
    process.env.IDS_RENDERER = "2d";
    assert.equal(buildPlan(fixtureEpisode(), FIX_EP_DIR, { profileName: "preview" }).plan.renderer, "2d");
    assert.equal(buildPlan(fixtureEpisode(), FIX_EP_DIR, { profileName: "preview", renderer: "3d" }).plan.renderer, "3d");
  } finally {
    if (prev === undefined) delete process.env.IDS_RENDERER;
    else process.env.IDS_RENDERER = prev;
  }
});

test("CLI --renderer flag validates values on render and benchmark", () => {
  const badRender = ids(["render", path.join(FIX_EP_DIR, "episode.json"), "--renderer", "wireframe"]);
  assert.equal(badRender.code, 2);
  assert.match(badRender.out, /--renderer must be '2d' or '3d'/);

  const badBench = ids(["benchmark", path.join(FIX_EP_DIR, "episode.json"), "--renderer", "svg"]);
  assert.equal(badBench.code, 2);
  assert.match(badBench.out, /--renderer must be '2d' or '3d'/);
});

test("4 new 2D environment records and 9 new 2D prop records are approved in the library", () => {
  for (const id of ["env_open_sea", "env_battlefield", "env_bridge", "env_burning_structure"]) {
    const rec = lib.get(id)?.asset;
    assert.ok(rec, `missing ${id}`);
    assert.equal(rec.status, "approved");
    assert.equal(rec.provenance.credit, "procedural 2D, hand-authored");
  }
  for (const id of [
    "prp_medical_aid_box",
    "prp_lifejacket",
    "prp_khukri",
    "prp_horses",
    "prp_bridge_span",
    "prp_train_coach",
    "prp_stretcher",
    "prp_radio_set",
    "prp_oxygen_cylinder",
  ]) {
    const rec = lib.get(id)?.asset;
    assert.ok(rec, `missing ${id}`);
    assert.equal(rec.status, "approved");
  }
});

test("camera2d: all 14 moves meet >=1.03 scale or >=1.2% width amplitude, keep faces in safe area, and calibrate zoom-ins + parallax", () => {
  const cam = { camX: 0, zRef: 0, horizonY: 760 };
  const near = projectPoint(1, 0, 0, cam);
  const far = projectPoint(1, 0, -10, cam);
  assert.equal(near.scale, 1);
  assert.ok(far.scale > 0 && far.scale < near.scale, "negative z must be smaller");
  assert.ok(far.sy < near.sy, "farther ground must sit closer to horizon");

  assert.deepEqual(PARALLAX_FACTORS, { sky: 0.2, far: 0.45, mid: 1.0, near: 1.35 });

  const moves = [
    "static_creep",
    "push_in",
    "snap_zoom",
    "close_up",
    "whip_pan",
    "lateral",
    "lead",
    "follow",
    "follow_behind",
    "crane_up",
    "aerial",
    "orbit_lite",
    "low_angle",
    "establish_glide",
  ];
  const actor = {
    outfit: { jacket: "#5f6b45", pants: "#55603e", boots: "#241726", hat: "beret" },
    heightM: 1.75,
    x: -1,
    z: 0,
    pose: "walk",
    facing: "right",
    expr: "neutral",
    walkTo: [2, 0],
    seed: 1,
  };

  for (const move of moves) {
    const shot = {
      shotId: `T_${move}`,
      from: 0,
      to: 90,
      env: { kind: "bridge" },
      camera: { move, framing: "medium", focus: 0, side: 1 },
      actors: [actor],
      vehicles: [],
    };
    const amp = measureCameraAmplitude(shot, 30);
    assert.ok(
      amp.passesAmplitude,
      `move ${move} failed camera amplitude: scaleRatio=${amp.scaleRatio.toFixed(4)}, translationPct=${amp.translationPct.toFixed(2)}%`
    );
    assert.ok(
      amp.allFacesInSafeArea,
      `move ${move} cropped face/head outside safe area (minCrownY=${amp.minCrownY.toFixed(1)}, maxFaceY=${amp.maxFaceY.toFixed(1)})`
    );
  }

  // push_in: true 1.00 -> 1.18 scale with 4-layer parallax (sky 0.2x < far 0.45x < mid 1.0x < near 1.35x)
  const pushShot = { env: { kind: "tent_camp" }, camera: { move: "push_in", framing: "medium", focus: 0, side: 1 }, actors: [{ ...actor, walkTo: undefined }], vehicles: [], from: 0, to: 90 };
  const p0 = computeCamera2D(pushShot, 0, { tSec: 0 });
  const p1 = computeCamera2D(pushShot, 1, { tSec: 3 });
  assert.ok(Math.abs(p0.moveZoom - 1.0) < 0.005, `push_in start moveZoom=${p0.moveZoom}`);
  assert.ok(p1.moveZoom >= 1.175 && p1.moveZoom <= 1.185, `push_in end moveZoom=${p1.moveZoom} (expect ~1.18)`);
  assert.ok(
    p1.layers.sky.scale < p1.layers.far.scale && p1.layers.far.scale < p1.moveZoom && p1.moveZoom < p1.layers.near.scale,
    "4-layer parallax scale ordering must hold"
  );

  // snap_zoom: 2-3 frame punch to 1.25 then 3-frame settle
  const snapShot = { env: { kind: "parade_ground" }, camera: { move: "snap_zoom", framing: "medium", focus: 0, side: 1 }, actors: [{ ...actor, walkTo: undefined }], vehicles: [], from: 0, to: 90 };
  const sz0 = computeCamera2D(snapShot, 0, { tSec: 0, fps: 30 });
  const szPeak = computeCamera2D(snapShot, 2.5 / 90, { tSec: 2.5 / 30, fps: 30 });
  const szSettled = computeCamera2D(snapShot, 6 / 90, { tSec: 6 / 30, fps: 30 });
  assert.ok(Math.abs(sz0.moveZoom - 1.0) < 0.01);
  assert.ok(szPeak.moveZoom >= 1.245, `snap_zoom punch peak=${szPeak.moveZoom} (expect ~1.25)`);
  assert.ok(szSettled.moveZoom >= 1.14 && szSettled.moveZoom <= 1.17, `snap_zoom 3-frame settle=${szSettled.moveZoom}`);

  // close_up: at least 1.6x medium framing scale and safe head framing
  for (const fr of ["wide", "medium", "close"]) {
    const cuShot = { env: { kind: "parade_ground" }, camera: { move: "close_up", framing: fr, focus: 0, side: 1 }, actors: [{ ...actor, walkTo: undefined }], vehicles: [], from: 0, to: 90 };
    const cu = computeCamera2D(cuShot, 0.5, { tSec: 1.5 });
    assert.ok(cu.zoom >= FRAMING_ZOOM.medium * 1.6, `close_up (${fr}) zoom=${cu.zoom.toFixed(2)} must be >= 1.6x medium (${(FRAMING_ZOOM.medium * 1.6).toFixed(2)})`);
    assert.ok(measureCameraAmplitude(cuShot, 30).allFacesInSafeArea, `close_up (${fr}) must keep head/face inside safe area`);
  }

  // whip_pan: 6-frame horizontal smear then settles cleanly
  const whipShot = { env: { kind: "coast" }, transition: "whip_pan", camera: { move: "push_in", framing: "medium", focus: 0, side: 1 }, actors: [{ ...actor, walkTo: undefined }], vehicles: [], from: 0, to: 90 };
  const w1 = computeCamera2D(whipShot, 1 / 90, { tSec: 1 / 30, fps: 30 });
  const w6 = computeCamera2D(whipShot, 6 / 90, { tSec: 6 / 30, fps: 30 });
  assert.equal(w1.whip.active, true);
  assert.ok(w1.whip.blurPx > 8 && Math.abs(w1.whip.offsetX) > 300, "whip_pan must smear horizontally during frames 0..5");
  assert.equal(w6.whip.active, false);
  assert.equal(w6.whip.blurPx, 0);
});

test("rig2d: jointed segments, 4-key walk cycle + counter-swing, all poses/Expr, blink <= 5s, breath >= 2px, outline hierarchy", () => {
  const medic = lib.get("chr_army_soldier_beret").asset.renderer.params.outfit;
  const poses = ["stand", "walk", "march", "sit", "wave", "look"];
  const exprs = ["neutral", "stern", "grin", "laugh", "whistle", "nervous", "shock", "relief", "relief_open", "dazed", "pained", "smile", "smile_closed", "lick"];

  for (const pose of poses) {
    for (const facing of ["front", "right", "back"]) {
      const r = computeActorRig({ outfit: medic, pose, facing, expr: "neutral", seed: 11, tSec: 1.25, rigToScreen: 0.635 });
      assert.ok(r.joints.headCenter && r.joints.chest && r.joints.elbowL && r.joints.elbowR && r.joints.kneeL && r.joints.kneeR);
      assert.ok(r.segments.armL.start && r.segments.armL.mid && r.segments.armL.end);
      assert.ok(r.segments.legL.start && r.segments.legL.mid && r.segments.legL.end);
      assert.ok(r.blinkIntervalSec >= 2.5 && r.blinkIntervalSec <= 5.0, `blink interval ${r.blinkIntervalSec} out of [2.5, 5] s`);
      assert.ok(r.metrics.chestBreathPxAt1080 >= 2.0, `breathing amplitude ${r.metrics.chestBreathPxAt1080} px < 2 px`);
      assert.ok(r.strokes.silhouettePxAt1080 > r.strokes.structurePxAt1080 && r.strokes.structurePxAt1080 > r.strokes.detailPxAt1080);
      assert.ok(r.strokes.silhouettePxAt1080 >= 7.0 && r.strokes.structurePxAt1080 >= 2.4 && r.strokes.detailPxAt1080 >= 1.2);
    }
  }

  for (const expr of exprs) {
    const r = computeActorRig({ outfit: medic, pose: "stand", facing: "front", expr, seed: 5, tSec: 0.5, rigToScreen: 1.0 });
    assert.equal(r.face.expr, expr);
  }

  // Verify blink closes within 5 seconds for arbitrary seeds
  for (const seed of [0, 1, 5, 19, 42, 99, 137]) {
    const period = blinkIntervalSec(seed);
    assert.ok(period <= 5.0 && period >= 2.5);
    let maxLid = 0;
    for (let t = 0; t <= period + 0.2; t += 0.02) maxLid = Math.max(maxLid, blinkAt(t, seed));
    assert.equal(maxLid, 1, `seed=${seed} must close eyes within ${period} s`);
  }

  // Verify 4-key gait visits contact, down, passing, lift with clear arm counter-swing
  const seenKeys = new Set();
  let maxArmSwing = 0;
  for (let i = 0; i < 32; i++) {
    const g = sample4KeyWalkCycle(i / 32, false);
    seenKeys.add(g.keyName);
    maxArmSwing = Math.max(maxArmSwing, Math.abs(g.armL.swingDeg - g.armR.swingDeg));
  }
  assert.deepEqual([...seenKeys].sort(), ["contact", "down", "lift", "passing"]);
  assert.ok(maxArmSwing >= 40, `arm counter-swing ${maxArmSwing} deg too small`);
});

test("shadows2d & fire & firelight invariants across fixture plan, maroon-angels shots, and burning_structure + campfire", () => {
  const plansToCheck = [buildPlan(fixtureEpisode(), FIX_EP_DIR, { profileName: "preview", renderer: "2d" }).plan];
  if (fs.existsSync(MAROON_EP)) {
    const ep = readJson(MAROON_EP);
    plansToCheck.push(buildPlan(ep, path.dirname(MAROON_EP), { profileName: "preview", renderer: "2d" }).plan);
  }

  for (const plan of plansToCheck) {
    for (const shot of plan.shots) {
      const durSec = (shot.to - shot.from) / plan.fps;
      if (durSec >= 2.0) {
        const amp = measureCameraAmplitude(shot, plan.fps);
        assert.ok(
          amp.passesAmplitude,
          `${plan.episodeId} ${shot.shotId} (${durSec.toFixed(2)}s) failed camera amplitude: scale=${amp.scaleRatio.toFixed(4)}, tx=${amp.translationPct.toFixed(2)}%`
        );
        assert.ok(
          amp.allFacesInSafeArea,
          `${plan.episodeId} ${shot.shotId} cropped actor face outside safe area`
        );
      }

      const midU = 0.5;
      const midT = ((shot.to - shot.from) * midU) / plan.fps;
      const cam = computeCamera2D(shot, midU, { tSec: midT, fps: plan.fps });

      // Every actor has blink <= 5 s and chest breathing >= 2 px at 1080
      for (const a of shot.actors) {
        const [ax, az] = actorPos2D(a, midU);
        const pt = projectPoint(ax, 0, az, cam);
        const H = ((a.heightM ?? 1.75) / 0.8) * STAGE.ppm * pt.scale;
        const rig = computeActorRig({
          outfit: a.outfit,
          pose: a.pose,
          facing: a.facing,
          expr: a.expr,
          seed: a.seed,
          tSec: midT,
          rigToScreen: (H / 1000) * cam.zoom,
        });
        assert.ok(rig.blinkIntervalSec <= 5.0, `${shot.shotId} blinkInterval=${rig.blinkIntervalSec}`);
        assert.ok(rig.metrics.chestBreathPxAt1080 >= 2.0, `${shot.shotId} breath=${rig.metrics.chestBreathPxAt1080}`);
      }

      // Every actor, prop, and vehicle has a contact shadow; snow shadows are blue-grey
      const sh = collectShotContactShadows(shot, midU, midT, CAM_OPS);
      assert.equal(sh.actors.length, shot.actors.length, `${shot.shotId} missing actor shadow`);
      assert.equal(sh.props.length, shot.props.length, `${shot.shotId} missing prop shadow`);
      assert.equal(sh.vehicles.length, shot.vehicles.length, `${shot.shotId} missing vehicle shadow`);
      for (const s of [...sh.actors, ...sh.props, ...sh.vehicles]) {
        assert.ok(s.rx > 0 && s.ry > 0 && s.opacity > 0);
        if (sh.isSnow) {
          assert.equal(s.isSnowShadow, true);
          const n = parseInt(s.coreColor.slice(1), 16);
          const r = (n >> 16) & 255;
          const b = n & 255;
          assert.ok(b > r + 25, `snow shadow ${s.coreColor} must be blue-grey, not black`);
        }
      }
    }
  }

  // Fire node invariant (>= 5 tongues and >= 12 embers even at low particlesScale)
  for (const ps of [0.25, 0.5, 1.0]) {
    const f = fire(140, 0.25, 7, 1.4, ps);
    assert.ok(f.tongues.length >= 5, `fire tongues=${f.tongues.length} < 5`);
    assert.ok(f.embers.length >= 12, `fire embers=${f.embers.length} < 12`);
    assert.ok(smoke(90, 0.35, 3, 1.4, ps).length >= 6);
  }

  // Motion floor: flame, smoke, flag geometry, cloth, motes all evolve noticeably over 0.3 s
  const fA = fire(160, 0.25, 3, 1.0, 1);
  const fB = fire(160, 0.25, 3, 1.3, 1);
  assert.notEqual(fA.tongues[0].outer, fB.tongues[0].outer);
  assert.equal(flagGeometry(200).chakra.spokes.length, 24);
  assert.notEqual(clothFlutter(1.0, 3, 6), clothFlutter(1.3, 3, 6));
  assert.notEqual(ambientMotes(1.0, 7)[0].x, ambientMotes(1.3, 7)[0].x);

  // Firelight invariant on burning_structure + campfire shot
  const medic = lib.get("chr_army_soldier_beret").asset.renderer.params.outfit;
  const fireShot = {
    shotId: "FIRE_TEST",
    from: 0,
    to: 90,
    env: { kind: "burning_structure", seed: 7 },
    timeOfDay: "night",
    weather: "clear",
    camera: { move: "push_in", framing: "medium", focus: 0, side: 1 },
    actors: [
      { outfit: medic, heightM: 1.75, x: -0.9, z: 0.4, pose: "stand", facing: "front", expr: "stern", seed: 5 },
      { outfit: medic, heightM: 1.75, x: 1.2, z: -2.9, pose: "stand", facing: "left", expr: "stern", seed: 9 },
    ],
    vehicles: [],
    props: [
      { type: "campfire", x: -2.2, y: 0, z: 0.5, scale: 1, rotY: 0 },
      { type: "medical_aid_box", x: -1.1, y: 0, z: 0.8, scale: 1, rotY: 0 },
      { type: "crates", x: 5.5, y: 0, z: 2.0, scale: 1, rotY: 0 },
    ],
  };
  const fl = evaluateShotFireLighting(fireShot, 0.5, 1.5, CAM_OPS);
  assert.equal(fl.fires.length, 2, "must collect both campfire and burning_structure fire sources");
  assert.equal(fl.groundPools.length, 2, "every fire source emits a lit ground pool");
  assert.equal(fl.hasBackgroundFalloff, true);
  assert.ok(fl.actors[0].hit && fl.actors[0].hit.intensity > 0.5 && fl.actors[0].hit.fireSide === -1, "actor within 2.5m of campfire gets left-side rim");
  assert.ok(fl.actors[1].hit && fl.actors[1].hit.intensity > 0.5, "actor near burning_structure gets rim light");
  assert.ok(fl.props[1].hit && fl.props[1].hit.intensity > 0.5, "medical_aid_box within 2.5m of campfire gets rim light");
  assert.equal(fl.props[2].hit, null, "distant crate outside fire reach gets no rim light");
});

test("2D stills render new environments/props/FX and two renders of the same frame are byte-identical", async () => {
  const medic = lib.get("chr_army_soldier_beret").asset.renderer.params.outfit;
  const shot = (id, from, env, tod, weather, extra = {}) => ({
    shotId: id,
    from,
    to: from + 30,
    env: { kind: env, seed: 7 },
    timeOfDay: tod,
    weather,
    camera: { move: "establish_glide", framing: "wide", focus: null, side: 1 },
    actors: [{ outfit: medic, heightM: 1.75, x: -1.4, z: 0.4, pose: "stand", facing: "front", expr: "neutral", seed: 5 }],
    vehicles: [],
    props: [],
    onScreenText: null,
    reconstruction: true,
    transition: "cut",
    ...extra,
  });

  const shots = [
    shot("S01", 0, "open_sea", "night", "rain", {
      actors: [],
      camera: { move: "static_creep", framing: "wide", focus: [0, 1, -12], side: 1 },
      vehicles: [{ type: "patrol_ship", motion: "sail", from: [0, 0, -12], params: { sinking: true } }],
      props: [{ type: "lifejacket", x: 1.8, y: 0, z: -2, scale: 1.2, rotY: 0 }],
    }),
    shot("S02", 30, "bridge", "day", "clear", {
      props: [
        { type: "horses", x: -2.0, y: 0, z: 0.2, scale: 1, rotY: 0 },
        { type: "train_coach", x: 1.2, y: 0, z: -1.5, scale: 0.6, rotY: 0 },
        { type: "radio_set", x: 2.3, y: 0, z: 0.6, scale: 1, rotY: 0 },
      ],
    }),
    shot("S03", 60, "burning_structure", "golden", "dust", {
      props: [
        { type: "medical_aid_box", x: 0.3, y: 0, z: 0.8, scale: 1.1, rotY: 0 },
        { type: "stretcher", x: 1.8, y: 0, z: 0.5, scale: 1, rotY: 0 },
        { type: "oxygen_cylinder", x: -0.4, y: 0, z: 0.7, scale: 1, rotY: 0 },
        { type: "khukri", x: 0.9, y: 0, z: 1.2, scale: 1, rotY: 0 },
        { type: "campfire", x: -2.4, y: 0, z: 0.5, scale: 1, rotY: 0 },
      ],
    }),
    shot("S04", 90, "battlefield", "overcast", "mist", {
      vehicles: [{ type: "unknown_future_vehicle", motion: "parked", from: [2.2, 0, -2] }],
      props: [{ type: "unknown_future_prop", x: 0.5, y: 0, z: 0.5, scale: 1, rotY: 0 }],
    }),
  ];

  const plan = {
    planVersion: 1,
    renderer: "2d",
    episodeId: "test-2d-determinism",
    title: "2D Renderer Test",
    channelName: CFG.channelName,
    fps: 30,
    width: 1080,
    height: 1920,
    durationInFrames: 120,
    profile: { scale: 0.5, antialias: false, outline: true, particles: 0.5 },
    audio: null,
    captions: [],
    showCaptions: false,
    shots,
    reveal: { from: 120, to: 120, mode: "memorial", name: "Test", designationAtTime: null, idLine: "Test", image: null, backdrop: null, timeOfDay: "day" },
    slate: { from: 120, to: 120, lines: ["Test"] },
    banners: ["TEST RENDER"],
  };

  const dirA = tmpDir("2d-a");
  const dirB = tmpDir("2d-b");
  const frames = [15, 45, 75, 105];
  const filesA = await renderStills({ plan, profile: CFG.render.profiles.preview, frames, outDir: dirA, log: () => {} });
  const filesB = await renderStills({ plan, profile: CFG.render.profiles.preview, frames: [15], outDir: dirB, log: () => {} });

  for (const f of filesA) {
    const stat = fs.statSync(f);
    assert.ok(stat.size > 10000, `rendered still ${f} should be non-trivial PNG (${stat.size} bytes)`);
  }
  const bufA = fs.readFileSync(filesA[0]);
  const bufB = fs.readFileSync(filesB[0]);
  assert.equal(bufA.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "valid PNG signature");
  assert.equal(Buffer.compare(bufA, bufB), 0, "two renders of the same 2D frame must be byte-identical");
});
