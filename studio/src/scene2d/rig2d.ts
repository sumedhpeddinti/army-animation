// Pure 2D articulated character rig solver: computes jointed segment coordinates (head, torso, upper/lower arm,
// thigh/shin, boot), 4-key contact/down/passing/lift walk cycle with arm counter-swing, idle breathing (>=2 px at 1080),
// weight shift, blink (2.5-5 s), all 6 poses, all 14 Expr facial configs, and 8 / 3 / 1.5 px outline weight hierarchy.
// Pure .ts module (no JSX) so both TSX components and Node tests inspect rig metrics directly.
import type { ActorPlan } from "../plan";
import type { Build, Expr, Outfit } from "../engine/toon";

const mix = (a: string, b: string, t: number): string => {
  const A = parseInt(a.slice(1), 16);
  const B = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
};

export type P2 = [number, number];
export type RigPoseName = ActorPlan["pose"];
export type RigFacing = "left" | "right" | "front" | "back";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rad = (deg: number) => (deg * Math.PI) / 180;
const fract = (x: number) => x - Math.floor(x);
const hash01 = (seed: number, k: number) => fract(Math.sin(seed * 127.1 + k * 311.7) * 43758.5453);

const DEF_SKIN = "#f0c8a0";
const DEF_HAIR = "#1e1714";

export const MILITARY_HATS = new Set([
  "beret",
  "peakcap",
  "helmet",
  "patka",
  "sailor",
  "flight_helmet",
  "fieldcap",
  "shako",
  "shako_tall",
]);

/** Deterministic blink interval strictly in [2.6, 4.7] s (satisfies 2.5 - 5 s requirement). */
export const blinkIntervalSec = (seed: number): number => {
  const h = hash01(Math.abs(seed) + 11, 3);
  return +(2.6 + h * 2.1).toFixed(3);
};

/** Continuous blink lid closure in [0, 1] at time tSec (0 = open, 1 = closed). */
export const blinkAt = (tSec: number, seed: number): number => {
  const period = blinkIntervalSec(seed);
  const offset = hash01(Math.abs(seed) + 5, 7) * period;
  const ph = (((tSec + offset) % period) + period) % period;
  // Crisp ~0.16 s natural blink: 0.045 s close, 0.055 s hold, 0.06 s open
  if (ph < 0.015 || ph > 0.175) return 0;
  if (ph < 0.06) return +((ph - 0.015) / 0.045).toFixed(3);
  if (ph <= 0.115) return 1;
  return +(1 - (ph - 0.115) / 0.06).toFixed(3);
};

// ---------------------------------------------------------------- 4-key gait cycle (Contact -> Down -> Passing -> Lift)
export type WalkKeyName = "contact" | "down" | "passing" | "lift";

type HalfGaitKey = {
  name: WalkKeyName;
  leadThighDeg: number; // + = forward swing, - = back trailing
  leadKneeDeg: number; // + = knee bend backward (anatomical flexion)
  leadLift: number; // foot height above sole (rig units)
  leadFootPitchDeg: number; // + = heel strike toe up, - = toe push down
  trailThighDeg: number;
  trailKneeDeg: number;
  trailLift: number;
  trailFootPitchDeg: number;
  pelvisBob: number; // + = down, - = up
  oppArmDeg: number; // opposite arm to lead leg (+ = forward)
  oppElbowDeg: number; // forward forearm bend
  sameArmDeg: number;
  sameElbowDeg: number;
  torsoLeanDeg: number;
  torsoTwist: number; // + = lead hip forward / opposite shoulder forward
};

const HALF_GAIT_KEYS: HalfGaitKey[] = [
  {
    name: "contact",
    leadThighDeg: 28,
    leadKneeDeg: 6,
    leadLift: 4,
    leadFootPitchDeg: 18,
    trailThighDeg: -24,
    trailKneeDeg: 16,
    trailLift: 12,
    trailFootPitchDeg: -24,
    pelvisBob: 6,
    oppArmDeg: 28,
    oppElbowDeg: 26,
    sameArmDeg: -24,
    sameElbowDeg: 14,
    torsoLeanDeg: 5.5,
    torsoTwist: 1.0,
  },
  {
    name: "down",
    leadThighDeg: 14,
    leadKneeDeg: 22,
    leadLift: 0,
    leadFootPitchDeg: 0,
    trailThighDeg: -17,
    trailKneeDeg: 38,
    trailLift: 28,
    trailFootPitchDeg: -34,
    pelvisBob: 15,
    oppArmDeg: 32,
    oppElbowDeg: 30,
    sameArmDeg: -28,
    sameElbowDeg: 18,
    torsoLeanDeg: 6.5,
    torsoTwist: 0.72,
  },
  {
    name: "passing",
    leadThighDeg: -3,
    leadKneeDeg: 6,
    leadLift: 0,
    leadFootPitchDeg: 0,
    trailThighDeg: 20,
    trailKneeDeg: 62,
    trailLift: 58,
    trailFootPitchDeg: -14,
    pelvisBob: -5,
    oppArmDeg: -2,
    oppElbowDeg: 22,
    sameArmDeg: 4,
    sameElbowDeg: 24,
    torsoLeanDeg: 3.5,
    torsoTwist: 0.0,
  },
  {
    name: "lift",
    leadThighDeg: -18,
    leadKneeDeg: 10,
    leadLift: 4,
    leadFootPitchDeg: -14,
    trailThighDeg: 33,
    trailKneeDeg: 26,
    trailLift: 34,
    trailFootPitchDeg: 12,
    pelvisBob: -14,
    oppArmDeg: -20,
    oppElbowDeg: 16,
    sameArmDeg: 22,
    sameElbowDeg: 28,
    torsoLeanDeg: 4.5,
    torsoTwist: -0.68,
  },
];

const lerpHalfKey = (a: HalfGaitKey, b: HalfGaitKey, t: number): Omit<HalfGaitKey, "name"> => {
  const s = t * t * (3 - 2 * t); // smoothstep
  return {
    leadThighDeg: lerp(a.leadThighDeg, b.leadThighDeg, s),
    leadKneeDeg: lerp(a.leadKneeDeg, b.leadKneeDeg, s),
    leadLift: lerp(a.leadLift, b.leadLift, s),
    leadFootPitchDeg: lerp(a.leadFootPitchDeg, b.leadFootPitchDeg, s),
    trailThighDeg: lerp(a.trailThighDeg, b.trailThighDeg, s),
    trailKneeDeg: lerp(a.trailKneeDeg, b.trailKneeDeg, s),
    trailLift: lerp(a.trailLift, b.trailLift, s),
    trailFootPitchDeg: lerp(a.trailFootPitchDeg, b.trailFootPitchDeg, s),
    pelvisBob: lerp(a.pelvisBob, b.pelvisBob, s),
    oppArmDeg: lerp(a.oppArmDeg, b.oppArmDeg, s),
    oppElbowDeg: lerp(a.oppElbowDeg, b.oppElbowDeg, s),
    sameArmDeg: lerp(a.sameArmDeg, b.sameArmDeg, s),
    sameElbowDeg: lerp(a.sameElbowDeg, b.sameElbowDeg, s),
    torsoLeanDeg: lerp(a.torsoLeanDeg, b.torsoLeanDeg, s),
    torsoTwist: lerp(a.torsoTwist, b.torsoTwist, s),
  };
};

export const sample4KeyWalkCycle = (cycle01: number, isMarch: boolean) => {
  const cyc = fract(cycle01);
  const firstHalf = cyc < 0.5;
  const sub = (firstHalf ? cyc : cyc - 0.5) * 2; // [0, 1) within half-stride
  const idxF = sub * 4;
  const i0 = Math.floor(idxF) % 4;
  const i1 = (i0 + 1) % 4;
  const t = idxF - Math.floor(idxF);
  const curKeyName = HALF_GAIT_KEYS[i0].name;

  // When wrapping from i0=3 (lift) -> i1=0 (next half-cycle contact), lead and trail swap roles cleanly!
  let k: Omit<HalfGaitKey, "name">;
  if (i0 < 3) {
    k = lerpHalfKey(HALF_GAIT_KEYS[i0], HALF_GAIT_KEYS[i1], t);
  } else {
    const nxt = HALF_GAIT_KEYS[0];
    const swappedNext: HalfGaitKey = {
      name: nxt.name,
      leadThighDeg: nxt.trailThighDeg,
      leadKneeDeg: nxt.trailKneeDeg,
      leadLift: nxt.trailLift,
      leadFootPitchDeg: nxt.trailFootPitchDeg,
      trailThighDeg: nxt.leadThighDeg,
      trailKneeDeg: nxt.leadKneeDeg,
      trailLift: nxt.leadLift,
      trailFootPitchDeg: nxt.leadFootPitchDeg,
      pelvisBob: nxt.pelvisBob,
      oppArmDeg: nxt.sameArmDeg,
      oppElbowDeg: nxt.sameElbowDeg,
      sameArmDeg: nxt.oppArmDeg,
      sameElbowDeg: nxt.oppElbowDeg,
      torsoLeanDeg: nxt.torsoLeanDeg,
      torsoTwist: -nxt.torsoTwist,
    };
    k = lerpHalfKey(HALF_GAIT_KEYS[3], swappedNext, t);
  }

  const strideAmp = isMarch ? 1.24 : 1.04;
  const liftAmp = isMarch ? 1.38 : 1.05;
  const armAmp = isMarch ? 1.28 : 1.06;

  // Map lead/trail onto anatomical Right/Left depending on half-cycle
  const left = firstHalf
    ? { thighDeg: k.leadThighDeg * strideAmp, kneeDeg: k.leadKneeDeg, lift: k.leadLift * liftAmp, footPitchDeg: k.leadFootPitchDeg }
    : { thighDeg: k.trailThighDeg * strideAmp, kneeDeg: k.trailKneeDeg, lift: k.trailLift * liftAmp, footPitchDeg: k.trailFootPitchDeg };
  const right = firstHalf
    ? { thighDeg: k.trailThighDeg * strideAmp, kneeDeg: k.trailKneeDeg, lift: k.trailLift * liftAmp, footPitchDeg: k.trailFootPitchDeg }
    : { thighDeg: k.leadThighDeg * strideAmp, kneeDeg: k.leadKneeDeg, lift: k.leadLift * liftAmp, footPitchDeg: k.leadFootPitchDeg };
  const armL = firstHalf
    ? { swingDeg: k.sameArmDeg * armAmp, elbowDeg: k.sameElbowDeg }
    : { swingDeg: k.oppArmDeg * armAmp, elbowDeg: k.oppElbowDeg };
  const armR = firstHalf
    ? { swingDeg: k.oppArmDeg * armAmp, elbowDeg: k.oppElbowDeg }
    : { swingDeg: k.sameArmDeg * armAmp, elbowDeg: k.sameElbowDeg };

  return {
    keyName: curKeyName,
    left,
    right,
    armL,
    armR,
    pelvisBob: k.pelvisBob * (isMarch ? 1.22 : 1.0),
    torsoLeanDeg: k.torsoLeanDeg * (isMarch ? 0.55 : 1.0),
    torsoTwist: (firstHalf ? 1 : -1) * k.torsoTwist,
  };
};

// ---------------------------------------------------------------- Facial expressions mapped onto vector paths
export type FaceSpec = {
  expr: Expr;
  eyeShape: "open" | "wide" | "happy" | "squeeze" | "spiral" | "dash";
  upperLidFrac: number; // 0 = full open, 0.35 = calm heavy lid, 1 = closed
  browInnerY: number; // + down (furrow), - up (surprise)
  browOuterY: number;
  pupilScale: number;
  lookX: number;
  mouthKind: "neutral" | "frown" | "smirk" | "smile" | "grin" | "laugh" | "o" | "O" | "wave" | "teeth" | "lick";
  sweatDrop: boolean;
};

const EXPR_TABLE: Record<Expr, Omit<FaceSpec, "expr" | "lookX">> = {
  neutral: { eyeShape: "open", upperLidFrac: 0.2, browInnerY: 0, browOuterY: -1, pupilScale: 1.0, mouthKind: "neutral", sweatDrop: false },
  stern: { eyeShape: "open", upperLidFrac: 0.32, browInnerY: 4.5, browOuterY: -2.5, pupilScale: 0.95, mouthKind: "frown", sweatDrop: false },
  grin: { eyeShape: "happy", upperLidFrac: 0.1, browInnerY: -3.5, browOuterY: -3.5, pupilScale: 1.05, mouthKind: "grin", sweatDrop: false },
  laugh: { eyeShape: "squeeze", upperLidFrac: 0.5, browInnerY: -4.5, browOuterY: -4.5, pupilScale: 1.0, mouthKind: "laugh", sweatDrop: false },
  whistle: { eyeShape: "dash", upperLidFrac: 0.5, browInnerY: -2.5, browOuterY: -4, pupilScale: 0.95, mouthKind: "o", sweatDrop: false },
  nervous: { eyeShape: "open", upperLidFrac: 0.08, browInnerY: -4, browOuterY: 2.5, pupilScale: 0.78, mouthKind: "wave", sweatDrop: true },
  shock: { eyeShape: "wide", upperLidFrac: 0.0, browInnerY: -8, browOuterY: -7, pupilScale: 0.72, mouthKind: "O", sweatDrop: false },
  relief: { eyeShape: "open", upperLidFrac: 0.25, browInnerY: -2.5, browOuterY: 1, pupilScale: 1.0, mouthKind: "smile", sweatDrop: false },
  relief_open: { eyeShape: "happy", upperLidFrac: 0.1, browInnerY: -3, browOuterY: 1, pupilScale: 1.0, mouthKind: "grin", sweatDrop: false },
  dazed: { eyeShape: "spiral", upperLidFrac: 0.0, browInnerY: -3.5, browOuterY: 2.5, pupilScale: 0.9, mouthKind: "wave", sweatDrop: false },
  pained: { eyeShape: "squeeze", upperLidFrac: 0.38, browInnerY: -3.5, browOuterY: 3, pupilScale: 0.85, mouthKind: "teeth", sweatDrop: false },
  smile: { eyeShape: "open", upperLidFrac: 0.14, browInnerY: -1, browOuterY: -1.5, pupilScale: 1.05, mouthKind: "smirk", sweatDrop: false },
  smile_closed: { eyeShape: "happy", upperLidFrac: 0.2, browInnerY: -1.5, browOuterY: -1.5, pupilScale: 1.0, mouthKind: "smile", sweatDrop: false },
  lick: { eyeShape: "open", upperLidFrac: 0.12, browInnerY: -1, browOuterY: -1.5, pupilScale: 1.05, mouthKind: "lick", sweatDrop: false },
};

const VALID_EXPRS = new Set<string>(Object.keys(EXPR_TABLE));

export const resolveFaceSpec = (rawExpr: string, blink: number, lookX = 0): FaceSpec => {
  const expr = (VALID_EXPRS.has(rawExpr) ? rawExpr : "neutral") as Expr;
  const base = EXPR_TABLE[expr];
  const lid = clamp(Math.max(base.upperLidFrac, blink), 0, 1);
  return {
    expr,
    ...base,
    upperLidFrac: lid,
    lookX: clamp(lookX, -1, 1),
  };
};

// ---------------------------------------------------------------- Jointed 2D Rig Output Types
export type SegmentChain = {
  start: P2;
  mid: P2;
  end: P2;
  rStart: number;
  rMid: number;
  rEnd: number;
};

export type BootSpec = {
  ankle: P2;
  heel: P2;
  toe: P2;
  soleY: number;
  cuffTop: P2;
  cuffWidth: number;
  pitchDeg: number;
  scale: number;
};

export type StrokeHierarchy = {
  /** ~8 px at 1080 wide (expressed in rig design units for current actor scale) */
  silhouetteRig: number;
  /** ~3 px at 1080 wide */
  structureRig: number;
  /** ~1.5 px at 1080 wide */
  detailRig: number;
  /** Resulting screen pixels at 1080 wide */
  silhouettePxAt1080: number;
  structurePxAt1080: number;
  detailPxAt1080: number;
};

export type ActorRig = {
  pose: RigPoseName;
  facing: RigFacing;
  sideView: boolean;
  backView: boolean;
  outfit: Outfit;
  skin: string;
  skinShadow: string;
  build: Build;
  blink: number;
  blinkIntervalSec: number;
  face: FaceSpec;
  strokes: StrokeHierarchy;
  /** Explicit jointed anatomical skeleton */
  joints: {
    pelvis: P2;
    hipL: P2;
    hipR: P2;
    kneeL: P2;
    kneeR: P2;
    ankleL: P2;
    ankleR: P2;
    spineMid: P2;
    chest: P2;
    neckBase: P2;
    headCenter: P2;
    crown: P2;
    shoulderL: P2;
    shoulderR: P2;
    elbowL: P2;
    elbowR: P2;
    handL: P2;
    handR: P2;
  };
  /** Tapered limb segments */
  segments: {
    head: { cx: number; cy: number; rx: number; ry: number; tiltDeg: number };
    torso: {
      shoulderL: P2;
      shoulderR: P2;
      chestL: P2;
      chestR: P2;
      waistL: P2;
      waistR: P2;
      hipL: P2;
      hipR: P2;
      centerTop: P2;
      centerBot: P2;
      widthScale: number;
    };
    armL: SegmentChain;
    armR: SegmentChain;
    legL: SegmentChain;
    legR: SegmentChain;
    bootL: BootSpec;
    bootR: BootSpec;
  };
  rifle?: { butt: P2; muzzle: P2; magSide: 1 | -1 };
  sword?: { hilt: P2; tip: P2 };
  breathOffsetRig: number;
  breathExpandFrac: number;
  weightShiftRig: number;
  metrics: {
    chestBreathPxAt1080: number;
    blinkIntervalSec: number;
    walkKey: WalkKeyName | null;
    armCounterSwingDeg: number;
  };
};

const BUILD_DIM: Record<Build, { headRx: number; headRy: number; shoulderW: number; waistW: number; hipW: number; torsoH: number; thighLen: number; shinLen: number; upperArm: number; forearm: number; limbScale: number }> = {
  adult: { headRx: 66, headRy: 78, shoulderW: 92, waistW: 64, hipW: 72, torsoH: 256, thighLen: 194, shinLen: 190, upperArm: 132, forearm: 124, limbScale: 1.0 },
  stout: { headRx: 70, headRy: 80, shoulderW: 106, waistW: 84, hipW: 84, torsoH: 262, thighLen: 186, shinLen: 182, upperArm: 132, forearm: 122, limbScale: 1.12 },
  kid: { headRx: 64, headRy: 74, shoulderW: 72, waistW: 54, hipW: 58, torsoH: 196, thighLen: 146, shinLen: 142, upperArm: 102, forearm: 96, limbScale: 0.84 },
};

const rotVec = (x: number, y: number, deg: number): P2 => {
  const a = rad(deg);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
};

const solve2BoneIK = (root: P2, target: P2, l1: number, l2: number, bendDir: number): P2 => {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const d = clamp(Math.hypot(dx, dy), 4, l1 + l2 - 0.5);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const a = Math.acos(cosA);
  const baseAngle = Math.atan2(dy, dx);
  const jointAngle = baseAngle + bendDir * a;
  return [root[0] + l1 * Math.cos(jointAngle), root[1] + l1 * Math.sin(jointAngle)];
};

export type ComputeRigOpts = {
  outfit: Outfit;
  pose: RigPoseName;
  facing: RigFacing;
  expr: Expr | string;
  seed: number;
  tSec: number;
  /** Scale factor from 1000-unit rig space to 1080-wide screen pixels: (actorStageH / 1000) * cam.zoom */
  rigToScreen?: number;
  isCrowd?: boolean;
};

/** Compute full jointed 2D rig geometry and animation metrics for an actor at time tSec. */
export const computeActorRig = (opts: ComputeRigOpts): ActorRig => {
  const { outfit, pose, facing, expr, seed, tSec, rigToScreen = 0.75, isCrowd = false } = opts;
  const build: Build = outfit.build ?? "adult";
  const dim = BUILD_DIM[build];
  const skin = outfit.skin ?? DEF_SKIN;
  const skinShadow = mix(skin, "#5c2a24", 0.24);
  const sideView = facing === "left" || facing === "right";
  const backView = facing === "back";
  const cleanOutfit: Outfit = backView
    ? { ...outfit, pockets: false, ribbons: undefined, collar: undefined, buttons: undefined, beard: undefined, scarf: undefined, sash: undefined, belt: undefined }
    : outfit;

  // Stroke weight hierarchy calibrated to 1080-wide screen space (~8 px silhouette, ~3 px structure, ~1.5 px detail)
  const rts = Math.max(0.18, rigToScreen);
  const silhouetteRig = +clamp(8.0 / rts, 3.8, 16.0).toFixed(2);
  const structureRig = +clamp(3.0 / rts, 1.6, 6.2).toFixed(2);
  const detailRig = +clamp(1.5 / rts, 0.9, 3.4).toFixed(2);
  const strokes: StrokeHierarchy = {
    silhouetteRig,
    structureRig,
    detailRig,
    silhouettePxAt1080: +(silhouetteRig * rts).toFixed(2),
    structurePxAt1080: +(structureRig * rts).toFixed(2),
    detailPxAt1080: +(detailRig * rts).toFixed(2),
  };

  // Blinking (period in [2.6, 4.7] s)
  const blinkInt = blinkIntervalSec(seed);
  const blink = blinkAt(tSec, seed);

  // Breathing: chest vertical lift & ribcage expansion guaranteed >= 2.2 px at 1080 wide
  const breathPeriod = 2.75 + hash01(seed + 5, 1) * 0.65;
  const breathPhase = (tSec * Math.PI * 2) / breathPeriod + seed * 1.13;
  const breathSin = Math.sin(breathPhase);
  const chestLiftAmp = clamp(4.2 / Math.max(0.24, rts), 3.4, 11.0);
  const chestBreathPxAt1080 = +(chestLiftAmp * rts).toFixed(2);
  const breathOffsetRig = -chestLiftAmp * 0.5 * (1 + breathSin); // moves chest up on inhale
  const breathExpandFrac = 0.024 * (0.5 + 0.5 * breathSin);

  // Idle weight shift & subtle crowd shuffle
  const moving = pose === "walk" || pose === "march";
  const isSit = pose === "sit";
  const weightPeriod = 2.8 + hash01(seed + 13, 2) * 0.7;
  const shiftWave = Math.sin((tSec * Math.PI * 2) / weightPeriod + seed * 0.81);
  const shuffleAmp = isCrowd ? 11.5 : 8.0;
  const weightShiftRig = !moving && !isSit ? shuffleAmp * shiftWave : 0;

  const soleY = 975;
  const ankGroundY = soleY - 24;
  const standingLegH = dim.thighLen + dim.shinLen - 2;

  // Walk cycle or idle pose kinematics
  const walkFreq = pose === "march" ? 1.12 : 0.98;
  const gait = moving ? sample4KeyWalkCycle(tSec * walkFreq + hash01(seed, 9), pose === "march") : null;

  let pelvisX = 300 + weightShiftRig;
  let pelvisY = isSit ? soleY - 178 : ankGroundY - standingLegH + (gait ? gait.pelvisBob : 0);
  let torsoLeanDeg = gait ? gait.torsoLeanDeg : !isSit ? -2.2 * shiftWave : 5.0;
  let torsoTwist = gait ? gait.torsoTwist : pose === "look" ? 0.35 * Math.sin(tSec * 1.4 + seed) : 0.14 * shiftWave;

  // Subtle idle knee micro-bob during weight shift
  if (!moving && !isSit) {
    pelvisY += 2.2 * Math.abs(shiftWave);
  }

  // Head look & tilt
  const lookScan = pose === "look" ? Math.sin(tSec * 1.6 + seed) : isCrowd ? 0.45 * Math.sin(tSec * 1.1 + seed) : 0.18 * shiftWave;
  const headTiltDeg = gait
    ? -0.35 * torsoLeanDeg + 1.5 * Math.sin(tSec * 4.2 + seed)
    : pose === "wave"
      ? -4.0 + 2.5 * Math.sin(tSec * 3.8 + seed)
      : pose === "look"
        ? 3.2 * lookScan
        : 1.8 * shiftWave;

  const face = resolveFaceSpec(String(expr), blink, sideView ? 0.55 : lookScan * 0.75);

  // ---- Leg & Boot joints ----
  let hipL: P2, hipR: P2, kneeL: P2, kneeR: P2, ankleL: P2, ankleR: P2;
  let bootL: BootSpec, bootR: BootSpec;

  const thighR0 = 22 * dim.limbScale;
  const kneeR0 = 15.5 * dim.limbScale;
  const ankR0 = 12 * dim.limbScale;

  if (sideView) {
    // Profile view (defaults facing right; World2D mirrors via scale(-1, 1) for facing === "left")
    hipL = [pelvisX - 6, pelvisY];
    hipR = [pelvisX + 4, pelvisY];

    if (isSit) {
      kneeL = [hipL[0] + dim.thighLen * 0.88, hipL[1] + 24];
      kneeR = [hipR[0] + dim.thighLen * 0.92, hipR[1] + 18];
      ankleL = [kneeL[0] + 18, soleY - 26];
      ankleR = [kneeR[0] + 22, soleY - 24];
    } else if (gait) {
      const solveSideLeg = (hip: P2, angDeg: number, kneeFlexDeg: number, lift: number, pitchDeg: number) => {
        const a1 = rad(angDeg); // + forward (+x), - back (-x)
        const kPt: P2 = [hip[0] + Math.sin(a1) * dim.thighLen, hip[1] + Math.cos(a1) * dim.thighLen];
        const a2 = rad(angDeg - kneeFlexDeg);
        const aPt: P2 = [kPt[0] + Math.sin(a2) * dim.shinLen, Math.min(ankGroundY - lift, kPt[1] + Math.cos(a2) * dim.shinLen)];
        // Use 2-bone IK if ground clamping altered length
        const kneeSolved = solve2BoneIK(hip, aPt, dim.thighLen, dim.shinLen, -1);
        return { knee: kneeSolved, ankle: aPt, pitchDeg };
      };
      const lSolved = solveSideLeg(hipL, gait.left.thighDeg, gait.left.kneeDeg, gait.left.lift, gait.left.footPitchDeg);
      const rSolved = solveSideLeg(hipR, gait.right.thighDeg, gait.right.kneeDeg, gait.right.lift, gait.right.footPitchDeg);
      kneeL = lSolved.knee;
      ankleL = lSolved.ankle;
      kneeR = rSolved.knee;
      ankleR = rSolved.ankle;
    } else {
      const sOff = pose === "look" ? 16 : 9;
      ankleL = [300 - sOff + weightShiftRig * 0.25, ankGroundY];
      ankleR = [300 + sOff + weightShiftRig * 0.25, ankGroundY];
      kneeL = solve2BoneIK(hipL, ankleL, dim.thighLen, dim.shinLen, -1);
      kneeR = solve2BoneIK(hipR, ankleR, dim.thighLen, dim.shinLen, -1);
    }

    const makeSideBoot = (ank: P2, pitchDeg: number): BootSpec => ({
      ankle: ank,
      heel: [ank[0] - 18, ank[1] + 22],
      toe: [ank[0] + 46, ank[1] + 22],
      soleY: ank[1] + 24,
      cuffTop: [ank[0], ank[1] - 18],
      cuffWidth: 28 * dim.limbScale,
      pitchDeg,
      scale: 1,
    });
    bootL = makeSideBoot(ankleL, gait ? gait.left.footPitchDeg : 0);
    bootR = makeSideBoot(ankleR, gait ? gait.right.footPitchDeg : 0);
  } else {
    // 3/4-Front / Back view
    const hipSpread = dim.hipW * 0.44;
    hipL = [pelvisX - hipSpread, pelvisY];
    hipR = [pelvisX + hipSpread, pelvisY];

    if (isSit) {
      kneeL = [hipL[0] - 28, hipL[1] + 64];
      kneeR = [hipR[0] + 28, hipR[1] + 64];
      ankleL = [kneeL[0] - 8, soleY - 26];
      ankleR = [kneeR[0] + 8, soleY - 26];
      bootL = { ankle: ankleL, heel: [ankleL[0] - 16, soleY - 2], toe: [ankleL[0] - 38, soleY - 4], soleY, cuffTop: [ankleL[0], ankleL[1] - 18], cuffWidth: 28 * dim.limbScale, pitchDeg: -8, scale: 1.04 };
      bootR = { ankle: ankleR, heel: [ankleR[0] + 16, soleY - 2], toe: [ankleR[0] + 38, soleY - 4], soleY, cuffTop: [ankleR[0], ankleR[1] - 18], cuffWidth: 28 * dim.limbScale, pitchDeg: 8, scale: 1.04 };
    } else if (gait) {
      // Foreshortened 3/4-front walk: forward leg steps slightly larger/wider with knee lift, trailing leg tucks back slightly higher/smaller
      const frontLeg = (hip: P2, sideSign: number, leg: typeof gait.left) => {
        const fwd = Math.sin(rad(leg.thighDeg)); // + forward, - back
        const lift = leg.lift;
        const fScale = 1 + 0.08 * fwd;
        const ankX = hip[0] + sideSign * (10 + 4 * fwd) + sideSign * (isCrowd ? 4 : 6) * (lift / 50);
        const ankY = ankGroundY - lift * 0.92 + fwd * 10;
        const kneeX = lerp(hip[0], ankX, 0.52) + sideSign * (4 + leg.kneeDeg * 0.14);
        const kneeY = lerp(hip[1], ankY, 0.48) - lift * 0.42 - Math.max(0, fwd) * 10;
        return {
          knee: [kneeX, kneeY] as P2,
          ankle: [ankX, ankY] as P2,
          boot: {
            ankle: [ankX, ankY] as P2,
            heel: [ankX - sideSign * 14 * fScale, ankY + 22 * fScale] as P2,
            toe: [ankX + sideSign * 30 * fScale, ankY + 22 * fScale] as P2,
            soleY: ankY + 24 * fScale,
            cuffTop: [ankX, ankY - 18 * fScale] as P2,
            cuffWidth: 28 * dim.limbScale * fScale,
            pitchDeg: sideSign * 4 + leg.footPitchDeg * 0.28,
            scale: fScale,
          },
        };
      };
      const lF = frontLeg(hipL, -1, gait.left);
      const rF = frontLeg(hipR, 1, gait.right);
      kneeL = lF.knee;
      ankleL = lF.ankle;
      bootL = lF.boot;
      kneeR = rF.knee;
      ankleR = rF.ankle;
      bootR = rF.boot;
    } else {
      const stanceW = pose === "look" ? dim.hipW * 0.56 : dim.hipW * 0.48;
      // Subtle crowd shuffle alternates foot weight gently
      const shuffL = isCrowd ? Math.max(0, shiftWave) * 8 : Math.max(0, shiftWave) * 3;
      const shuffR = isCrowd ? Math.max(0, -shiftWave) * 8 : Math.max(0, -shiftWave) * 3;
      ankleL = [300 - stanceW + weightShiftRig * 0.2, ankGroundY - shuffL];
      ankleR = [300 + stanceW + weightShiftRig * 0.2, ankGroundY - shuffR];
      kneeL = [lerp(hipL[0], ankleL[0], 0.5) - 3 + weightShiftRig * 0.4, lerp(hipL[1], ankleL[1], 0.5) - shuffL * 0.5];
      kneeR = [lerp(hipR[0], ankleR[0], 0.5) + 3 + weightShiftRig * 0.4, lerp(hipR[1], ankleR[1], 0.5) - shuffR * 0.5];
      bootL = { ankle: ankleL, heel: [ankleL[0] - 12, ankleL[1] + 22], toe: [ankleL[0] - 32, ankleL[1] + 22], soleY: ankleL[1] + 24, cuffTop: [ankleL[0], ankleL[1] - 18], cuffWidth: 28 * dim.limbScale, pitchDeg: -4, scale: 1 };
      bootR = { ankle: ankleR, heel: [ankleR[0] + 12, ankleR[1] + 22], toe: [ankleR[0] + 32, ankleR[1] + 22], soleY: ankleR[1] + 24, cuffTop: [ankleR[0], ankleR[1] - 18], cuffWidth: 28 * dim.limbScale, pitchDeg: 4, scale: 1 };
    }
  }

  // ---- Torso & Head joints (with breathing expansion + lean) ----
  const spineDir = rotVec(0, -1, torsoLeanDeg);
  const perpDir: P2 = [-spineDir[1], spineDir[0]];

  const spineLen = dim.torsoH;
  const spineMid: P2 = [pelvisX + spineDir[0] * spineLen * 0.44, pelvisY + spineDir[1] * spineLen * 0.44];
  const chest: P2 = [
    pelvisX + spineDir[0] * (spineLen * 0.72) + breathOffsetRig * spineDir[0] * 0.3,
    pelvisY + spineDir[1] * (spineLen * 0.72) + breathOffsetRig,
  ];
  const neckBase: P2 = [
    pelvisX + spineDir[0] * spineLen,
    pelvisY + spineDir[1] * spineLen + breathOffsetRig * 0.85,
  ];

  const tAspect = sideView ? 0.62 : 1.0 - 0.1 * Math.abs(torsoTwist);
  const shW = dim.shoulderW * tAspect * (1 + breathExpandFrac * 0.55);
  const chW = dim.shoulderW * 0.92 * tAspect * (1 + breathExpandFrac);
  const waW = dim.waistW * tAspect;
  const hpW = dim.hipW * tAspect;

  const torsoShoulderTop = spineLen * 0.92;
  const ptAt = (hFrac: number, xOff: number, yShift = 0): P2 => [
    pelvisX + spineDir[0] * spineLen * hFrac + perpDir[0] * xOff,
    pelvisY + spineDir[1] * spineLen * hFrac + perpDir[1] * xOff + yShift,
  ];

  const twistShift = sideView ? 0 : torsoTwist * 12;
  const shoulderL = ptAt(0.89, -shW * 0.88 + twistShift * 0.4, breathOffsetRig * 0.75);
  const shoulderR = ptAt(0.89, shW * 0.88 + twistShift * 0.4, breathOffsetRig * 0.75);
  const chestL = ptAt(0.7, -chW * 0.9 + twistShift * 0.3, breathOffsetRig * 0.9);
  const chestR = ptAt(0.7, chW * 0.9 + twistShift * 0.3, breathOffsetRig * 0.9);
  const waistL = ptAt(0.36, -waW);
  const waistR = ptAt(0.36, waW);
  const tHipL = ptAt(0.02, -hpW);
  const tHipR = ptAt(0.02, hpW);

  const headOff = rotVec(0, -(dim.headRy + 10), torsoLeanDeg * 0.5 + headTiltDeg);
  const headCenter: P2 = [neckBase[0] + headOff[0] + (sideView ? 4 : 0), neckBase[1] + headOff[1]];
  const crown: P2 = [headCenter[0], headCenter[1] - dim.headRy * 1.12];

  // ---- Arms (Upper arm + Forearm + Hand) ----
  const uArmR = 16.5 * dim.limbScale;
  const elbR = 13.5 * dim.limbScale;
  const wrR = 11.0 * dim.limbScale;
  const rifle = !!outfit.rifle && (pose === "stand" || pose === "walk" || pose === "march" || pose === "look");
  const rifleButt: P2 = [chestR[0] + 8, pelvisY + 26];
  const rifleMuzzle: P2 = [chestR[0] + 24, crown[1] - 46];

  const computeArm = (sideSign: -1 | 1, shoulder: P2, swingDeg: number, elbowFlexDeg: number): SegmentChain => {
    if (isSit) {
      const elb: P2 = [shoulder[0] + (sideView ? 28 : sideSign * 30), shoulder[1] + dim.upperArm * 0.78];
      const hnd: P2 = [sideView ? kneeR[0] - 28 : elb[0] - sideSign * 14, elb[1] + dim.forearm * 0.48];
      return { start: shoulder, mid: elb, end: hnd, rStart: uArmR, rMid: elbR, rEnd: wrR };
    }
    if (pose === "wave" && sideSign === 1 && !backView) {
      const waveAng = 32 * Math.sin(tSec * 7.2 + seed);
      const elb: P2 = [shoulder[0] + (sideView ? 54 : 56), shoulder[1] - 48];
      const fVec = rotVec(14, -dim.forearm * 0.92, waveAng);
      const hnd: P2 = [elb[0] + fVec[0], elb[1] + fVec[1]];
      return { start: shoulder, mid: elb, end: hnd, rStart: uArmR, rMid: elbR, rEnd: wrR };
    }
    if (pose === "look" && sideSign === (sideView ? 1 : -1) && !backView) {
      // Alert lookout pose: arm bent slightly toward chest/collar/brow shade
      const elb: P2 = [shoulder[0] + (sideView ? 32 : -44), shoulder[1] + dim.upperArm * 0.65];
      const hnd: P2 = [shoulder[0] + (sideView ? 46 : -14), shoulder[1] + 22];
      return { start: shoulder, mid: elb, end: hnd, rStart: uArmR, rMid: elbR, rEnd: wrR };
    }
    if (rifle && sideSign === 1) {
      const grip: P2 = sideView
        ? [chest[0] + 22, chest[1] + 28]
        : [lerp(rifleButt[0], rifleMuzzle[0], 0.14), lerp(rifleButt[1], rifleMuzzle[1], 0.14)];
      const elb = solve2BoneIK(shoulder, grip, dim.upperArm, dim.forearm, sideView ? -1 : 1);
      return { start: shoulder, mid: elb, end: grip, rStart: uArmR, rMid: elbR, rEnd: wrR };
    }

    if (sideView) {
      const a1 = rad(swingDeg); // + forward (+x), - back (-x)
      const elb: P2 = [shoulder[0] + Math.sin(a1) * dim.upperArm, shoulder[1] + Math.cos(a1) * dim.upperArm];
      const a2 = rad(swingDeg + elbowFlexDeg);
      const hnd: P2 = [elb[0] + Math.sin(a2) * dim.forearm, elb[1] + Math.cos(a2) * dim.forearm];
      return { start: shoulder, mid: elb, end: hnd, rStart: uArmR, rMid: elbR, rEnd: wrR };
    }

    // 3/4-front view: swingDeg > 0 = arm swings forward (foreshortens up & slightly inward); < 0 = swings back (slightly smaller/behind)
    const idleSway = 3.5 * Math.sin(tSec * 2.1 + seed + sideSign * 1.4);
    const sw = moving ? swingDeg : idleSway;
    const fwd = Math.sin(rad(sw));
    const upperYScale = 1 - 0.24 * Math.abs(fwd);
    const elb: P2 = [
      shoulder[0] + sideSign * (24 - 10 * Math.max(0, fwd) + 8 * Math.max(0, -fwd)),
      shoulder[1] + dim.upperArm * upperYScale,
    ];
    const foreYScale = 1 - 0.38 * Math.max(0, fwd) - 0.12 * Math.max(0, -fwd);
    const hnd: P2 = [
      elb[0] - sideSign * (12 * Math.max(0, fwd) - 6 * Math.max(0, -fwd)) + sideSign * 4,
      elb[1] + dim.forearm * foreYScale - Math.max(0, fwd) * 28,
    ];
    const handDepthScale = 1 + 0.1 * fwd;
    return {
      start: shoulder,
      mid: elb,
      end: hnd,
      rStart: uArmR,
      rMid: elbR * handDepthScale,
      rEnd: wrR * handDepthScale,
    };
  };

  // Seat glenohumeral arm pivot inside shoulder slope so sleeve caps align flush with collarbone instead of bulging above
  const armAnchorL: P2 = [shoulderL[0] + (sideView ? 0 : 2), shoulderL[1] + 9];
  const armAnchorR: P2 = [shoulderR[0] - (sideView ? 0 : 2), shoulderR[1] + 9];
  const armL = computeArm(-1, armAnchorL, gait ? gait.armL.swingDeg : 0, gait ? gait.armL.elbowDeg : 12);
  const armR = computeArm(1, armAnchorR, gait ? gait.armR.swingDeg : 0, gait ? gait.armR.elbowDeg : 12);

  const armCounterSwingDeg = gait ? +Math.abs(gait.armL.swingDeg - gait.armR.swingDeg).toFixed(1) : 0;

  return {
    pose,
    facing,
    sideView,
    backView,
    outfit: cleanOutfit,
    skin,
    skinShadow,
    build,
    blink,
    blinkIntervalSec: blinkInt,
    face,
    strokes,
    joints: {
      pelvis: [pelvisX, pelvisY],
      hipL,
      hipR,
      kneeL,
      kneeR,
      ankleL,
      ankleR,
      spineMid,
      chest,
      neckBase,
      headCenter,
      crown,
      shoulderL,
      shoulderR,
      elbowL: armL.mid,
      elbowR: armR.mid,
      handL: armL.end,
      handR: armR.end,
    },
    segments: {
      head: { cx: headCenter[0], cy: headCenter[1], rx: dim.headRx, ry: dim.headRy, tiltDeg: headTiltDeg + torsoLeanDeg * 0.4 },
      torso: {
        shoulderL,
        shoulderR,
        chestL,
        chestR,
        waistL,
        waistR,
        hipL: tHipL,
        hipR: tHipR,
        centerTop: neckBase,
        centerBot: [pelvisX, pelvisY],
        widthScale: tAspect,
      },
      armL,
      armR,
      legL: { start: hipL, mid: kneeL, end: ankleL, rStart: thighR0, rMid: kneeR0, rEnd: ankR0 },
      legR: { start: hipR, mid: kneeR, end: ankleR, rStart: thighR0, rMid: kneeR0, rEnd: ankR0 },
      bootL,
      bootR,
    },
    rifle: rifle ? { butt: rifleButt, muzzle: rifleMuzzle, magSide: sideView ? 1 : -1 } : undefined,
    sword: cleanOutfit.sword && !isSit ? { hilt: [tHipL[0], tHipL[1] - 12], tip: [tHipL[0] - 66, tHipL[1] + 185] } : undefined,
    breathOffsetRig,
    breathExpandFrac,
    weightShiftRig,
    metrics: {
      chestBreathPxAt1080,
      blinkIntervalSec: blinkInt,
      walkKey: gait ? gait.keyName : null,
      armCounterSwingDeg,
    },
  };
};
