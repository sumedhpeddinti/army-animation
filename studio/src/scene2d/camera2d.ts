// 2D camera transforms, multiplane parallax layers (sky 0.2x, far 0.45x, mid 1.0x, near 1.35x),
// zoom-ins (push_in, snap_zoom, close_up), 6-frame whip_pan smear, and safe-area face framing.
// Pure module (type-only imports) so both Remotion bundler and Node `--experimental-strip-types` tests load it cleanly.
import type { ActorPlan, ShotPlan, Vec3 } from "../plan";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const smoother = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const easeOutCubic = (t: number) => {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) ** 3;
};

const FOLLOW_MOVES = new Set(["follow", "follow_behind", "lead"]);
const INTERIOR_KINDS = new Set(["command_room", "tent_interior"]);
const SUBJECT_SIZE: Record<string, number> = {
  person: 1.8,
  helicopter: 9,
  transport_aircraft: 34,
  fighter_jet: 14,
  patrol_ship: 30,
  truck: 8,
  jeep: 4,
};

export const STAGE = {
  width: 1080,
  height: 1920,
  horizonY: 760,
  groundOffset: 390,
  ppm: 220,
  xSpread: 0.66,
  depthK: 0.135,
} as const;

export const SAFE_AREA = {
  xMin: 95,
  xMax: 985,
  yMin: 230,
  yMax: 1500,
  crownMinY: 165,
  faceYMin: 270,
  faceYMax: 1140,
} as const;

/** Depth parallax multipliers across the 4 depth planes during zoom and pan. */
export const PARALLAX_FACTORS = {
  sky: 0.2,
  far: 0.45,
  mid: 1.0,
  near: 1.35,
} as const;

// Framing zooms calibrated for 9:16 portrait legibility:
// wide >= 22% subject height, medium >= 45% subject height, close >= 75% subject height / tight portrait.
export const FRAMING_ZOOM = {
  wide: 1.32,
  medium: 2.05,
  close: 3.98,
} as const;

export type ParallaxLayerState = {
  factor: number;
  scale: number;
  tx: number;
  ty: number;
  transform: string;
};

export type WhipSmearState = {
  active: boolean;
  offsetX: number;
  blurPx: number;
  progress: number;
};

export type Camera2DOpts = {
  tSec?: number;
  fps?: number;
  durationSec?: number;
  transition?: string;
};

export type Camera2D = {
  zoom: number;
  baseZoom: number;
  moveZoom: number;
  tx: number;
  ty: number;
  camX: number;
  zRef: number;
  horizonY: number;
  groundOffset: number;
  parallaxX: number;
  /** SVG group transform centered on the 1080x1920 portrait canvas (mid = 1.0x plane) */
  transform: string;
  /** True 4-layer depth parallax transforms (sky 0.2x, far 0.45x, mid 1.0x, near 1.35x) */
  layers: {
    sky: ParallaxLayerState;
    far: ParallaxLayerState;
    mid: ParallaxLayerState;
    near: ParallaxLayerState;
  };
  /** 6-frame horizontal whip-pan smear metadata */
  whip: WhipSmearState;
  /** virtual 3D cam / look vectors (used for walkFacing on moving actors) */
  cam: Vec3;
  look: Vec3;
};

export type ProjectedPoint = {
  sx: number;
  sy: number;
  scale: number;
  depth: number;
  visible: boolean;
};

export const actorPos2D = (a: Pick<ActorPlan, "x" | "z" | "walkTo">, u: number): [number, number] =>
  a.walkTo ? [lerp(a.x, a.walkTo[0], u), lerp(a.z, a.walkTo[1], u)] : [a.x, a.z];

/** Convert stage (1080x1920) coordinates through camera zoom/pan to final screen coordinates. */
export const toScreen = (sx: number, sy: number, cam: Pick<Camera2D, "zoom" | "tx" | "ty">): { x: number; y: number } => ({
  x: STAGE.width / 2 + cam.tx + (sx - STAGE.width / 2) * cam.zoom,
  y: STAGE.height / 2 + cam.ty + (sy - STAGE.height / 2) * cam.zoom,
});

/** Project world coordinates (x, y, z) to 1080x1920 stage coordinates using unified perspective scale = 1 / (1 + depth * k). */
export const projectPoint = (
  x: number,
  y: number,
  z: number,
  cam: Pick<Camera2D, "camX" | "zRef" | "horizonY"> & { groundOffset?: number }
): ProjectedPoint => {
  const depth = cam.zRef - z;
  const raw = 1 + depth * STAGE.depthK;
  const scale = 1 / Math.max(0.24, raw);
  const groundOffset = cam.groundOffset ?? STAGE.groundOffset;
  return {
    sx: STAGE.width / 2 + (x - cam.camX) * STAGE.ppm * STAGE.xSpread * scale,
    sy: cam.horizonY + (groundOffset - y * STAGE.ppm) * scale,
    scale,
    depth,
    visible: raw > 0.14,
  };
};

export type ShotCameraInput = Pick<ShotPlan, "env" | "camera" | "actors" | "vehicles"> &
  Partial<Pick<ShotPlan, "from" | "to" | "transition">>;

const buildLayer = (
  factor: number,
  moveZoom: number,
  midZoom: number,
  tx: number,
  ty: number,
  parallaxX: number,
  anchorY: number
): ParallaxLayerState => {
  const cx = STAGE.width / 2;
  if (factor === 1.0) {
    const cy = STAGE.height / 2;
    return {
      factor,
      scale: midZoom,
      tx,
      ty,
      transform: `translate(${(cx + tx).toFixed(2)}, ${(cy + ty).toFixed(2)}) scale(${midZoom.toFixed(4)}) translate(${-cx}, ${-cy})`,
    };
  }
  const scale = Math.max(0.85, 1 + (moveZoom - 1) * factor);
  const ltx = tx * factor + parallaxX * factor;
  const lty = ty * factor * 0.45;
  return {
    factor,
    scale,
    tx: ltx,
    ty: lty,
    transform: `translate(${(cx + ltx).toFixed(2)}, ${(anchorY + lty).toFixed(2)}) scale(${scale.toFixed(4)}) translate(${-cx}, ${-anchorY})`,
  };
};

/** Keep actor heads/faces cleanly inside the 9:16 safe area without cropping crowns. */
const applySafeAreaGuard = (
  shot: ShotCameraInput,
  u: number,
  camBase: { camX: number; zRef: number; horizonY: number; groundOffset: number },
  zoomIn: number,
  txIn: number,
  tyIn: number,
  effectiveMove: string,
  focusActor: ActorPlan | undefined
): { zoom: number; tx: number; ty: number } => {
  if (shot.actors.length === 0) return { zoom: zoomIn, tx: txIn, ty: tyIn };

  // When focus is a high sky target (e.g. aircraft flyby in SH08), keep framing only if actors remain inside bounds.
  const isClose = effectiveMove === "close_up" || shot.camera.framing === "close";
  const targetActors = isClose
    ? [focusActor ?? shot.actors[0]]
    : typeof shot.camera.focus === "number" && shot.actors[shot.camera.focus]
      ? [shot.actors[shot.camera.focus]]
      : shot.actors;

  let zoom = zoomIn;
  let tx = txIn;
  let ty = tyIn;

  const measure = (z: number, xOff: number, yOff: number) => {
    let minCrownY = Infinity;
    let minFaceY = Infinity;
    let maxFaceY = -Infinity;
    let minFaceX = Infinity;
    let maxFaceX = -Infinity;
    let sumFaceX = 0;
    let sumFaceY = 0;
    let count = 0;

    for (const a of targetActors) {
      const [ax, az] = actorPos2D(a, u);
      const hM = a.heightM ?? 1.75;
      // Head/hat crown sits slightly above anatomical heightM (beret/turban/shako); face center at ~0.82 * hM
      const crownM = hM * (a.outfit?.hat === "turban" || a.outfit?.hat === "shako_tall" ? 1.13 : 1.07);
      const faceM = hM * 0.83;
      const pCrown = projectPoint(ax, crownM, az, camBase);
      const pFace = projectPoint(ax, faceM, az, camBase);
      if (!pFace.visible) continue;
      const camStub = { zoom: z, tx: xOff, ty: yOff };
      const sCrown = toScreen(pCrown.sx, pCrown.sy, camStub);
      const sFace = toScreen(pFace.sx, pFace.sy, camStub);
      minCrownY = Math.min(minCrownY, sCrown.y);
      minFaceY = Math.min(minFaceY, sFace.y);
      maxFaceY = Math.max(maxFaceY, sFace.y);
      minFaceX = Math.min(minFaceX, sFace.x);
      maxFaceX = Math.max(maxFaceX, sFace.x);
      sumFaceX += sFace.x;
      sumFaceY += sFace.y;
      count++;
    }
    return { count, minCrownY, minFaceY, maxFaceY, minFaceX, maxFaceX, avgFaceX: count ? sumFaceX / count : 540, avgFaceY: count ? sumFaceY / count : 680 };
  };

  const m0 = measure(zoom, tx, ty);
  if (m0.count === 0) return { zoom, tx, ty };

  if (isClose) {
    // Portrait close-up: keep full crown below top safe edge (~245 px) and face comfortably in upper-mid frame (~650-780 px, well above 1180 px captions)
    const desiredCrownY = 265;
    if (m0.minCrownY < desiredCrownY) {
      ty += desiredCrownY - m0.minCrownY;
    } else if (m0.avgFaceY > 920) {
      ty -= Math.min(m0.avgFaceY - 760, m0.minCrownY - desiredCrownY);
    }
    const m1 = measure(zoom, tx, ty);
    if (m1.minFaceX < SAFE_AREA.xMin + 55) tx += SAFE_AREA.xMin + 55 - m1.minFaceX;
    else if (m1.maxFaceX > SAFE_AREA.xMax - 55) tx -= m1.maxFaceX - (SAFE_AREA.xMax - 55);
    return { zoom, tx, ty };
  }

  // Wide / medium safe-area vertical guard: keep heads uncropped at top without breaking sky/low-angle composition
  if (m0.minCrownY < SAFE_AREA.crownMinY) {
    const pushDown = SAFE_AREA.crownMinY - m0.minCrownY;
    const roomDown = Math.max(0, 1300 - m0.maxFaceY);
    ty += Math.min(pushDown, roomDown);
  }
  const mVert = measure(zoom, tx, ty);
  if (mVert.minFaceY < SAFE_AREA.faceYMin) {
    const pushDown = SAFE_AREA.faceYMin - mVert.minFaceY;
    const roomDown = Math.max(0, 1300 - mVert.maxFaceY);
    ty += Math.min(pushDown, roomDown);
  } else if (mVert.maxFaceY > 1380) {
    const pushUp = mVert.maxFaceY - 1380;
    const roomUp = Math.max(0, mVert.minCrownY - SAFE_AREA.crownMinY);
    ty -= Math.min(pushUp, roomUp);
  }

  // Horizontal safe-area guard: keep focused faces inside [SAFE_AREA.xMin, SAFE_AREA.xMax]
  // without cancelling deliberate horizontal pan moves (lateral, orbit_lite, establish_glide, aerial).
  const isPanMove = effectiveMove === "lateral" || effectiveMove === "orbit_lite" || effectiveMove === "establish_glide" || effectiveMove === "aerial";
  if (!isPanMove) {
    const mHoriz = measure(zoom, tx, ty);
    const safeSpan = SAFE_AREA.xMax - SAFE_AREA.xMin - 40;
    const span = mHoriz.maxFaceX - mHoriz.minFaceX;
    if (span <= safeSpan) {
      if (mHoriz.minFaceX < SAFE_AREA.xMin + 15) tx += SAFE_AREA.xMin + 15 - mHoriz.minFaceX;
      else if (mHoriz.maxFaceX > SAFE_AREA.xMax - 15) tx -= mHoriz.maxFaceX - (SAFE_AREA.xMax - 15);
    } else if (focusActor) {
      const [ax, az] = actorPos2D(focusActor, u);
      const pF = projectPoint(ax, (focusActor.heightM ?? 1.75) * 0.83, az, camBase);
      if (pF.visible) {
        const sf = toScreen(pF.sx, pF.sy, { zoom, tx, ty });
        if (sf.x < SAFE_AREA.xMin + 40) tx += SAFE_AREA.xMin + 40 - sf.x;
        else if (sf.x > SAFE_AREA.xMax - 40) tx -= sf.x - (SAFE_AREA.xMax - 40);
      }
    }
  }

  return { zoom, tx, ty };
};

/** Compute deterministic 2D camera state for a shot at normalized progress u in [0, 1]. */
export const computeCamera2D = (shot: ShotCameraInput, uRaw: number, opts?: Camera2DOpts): Camera2D => {
  const uClip = clamp(uRaw, 0, 1);
  const u = smoother(uClip);
  const { move, framing = "medium", side = 1, focus } = shot.camera;
  const focusActor = typeof focus === "number" ? shot.actors[focus] : undefined;
  const dir: [number, number] | null = focusActor?.walkTo
    ? [focusActor.walkTo[0] - focusActor.x, focusActor.walkTo[1] - focusActor.z]
    : null;

  const fps = opts?.fps ?? 30;
  const shotFrames =
    shot.to !== undefined && shot.from !== undefined && shot.to > shot.from
      ? shot.to - shot.from
      : Math.max(1, Math.round((opts?.durationSec ?? 3.0) * fps));
  const localFrame = opts?.tSec !== undefined ? Math.max(0, opts.tSec * fps) : uClip * shotFrames;

  const actorCoords = shot.actors.map((a) => actorPos2D(a, u));
  const vehicleMid = (v: ShotCameraInput["vehicles"][number]): Vec3 => {
    const to = v.to ?? v.from;
    const t = v.motion !== "parked" && v.motion !== "hover" ? u : 0;
    return [lerp(v.from[0], to[0], t), lerp(v.from[1], to[1], t), lerp(v.from[2], to[2], t)];
  };

  const F: Vec3 = focusActor
    ? (() => {
        const [x, z] = actorPos2D(focusActor, u);
        return [x, 0, z];
      })()
    : Array.isArray(focus)
      ? focus
      : actorCoords.length > 0
        ? [
            actorCoords.reduce((s, [x]) => s + x, 0) / actorCoords.length,
            0,
            actorCoords.reduce((s, [, z]) => s + z, 0) / actorCoords.length,
          ]
        : shot.vehicles.length > 0
          ? vehicleMid(shot.vehicles[0])
          : [0, 0, 0];

  const avgActorZ = actorCoords.length > 0 ? actorCoords.reduce((s, [, z]) => s + z, 0) / actorCoords.length : F[2];

  const isFollow = FOLLOW_MOVES.has(move) && !!focusActor;
  // On `lead`, slightly lag zRef behind the walking actor so background depth expands perceptibly each frame
  const zRef =
    move === "lead" && focusActor?.walkTo
      ? lerp(focusActor.z, F[2], 0.72)
      : isFollow
        ? F[2]
        : actorCoords.length > 0
          ? avgActorZ
          : F[2];

  // Preserve actor framing scale when actors are present; scale down only for vehicle-only shots.
  const subject =
    shot.actors.length > 0 ? 1.8 : Math.max(1.8, ...shot.vehicles.map((v) => (SUBJECT_SIZE[v.type] ?? 4) * (v.scale ?? 1)));
  const subjectZoom = shot.actors.length > 0 ? 1.0 : 1 / Math.max(1, subject / 5.2);

  const interior = INTERIOR_KINDS.has(shot.env.kind);

  const dl = dir ? Math.hypot(dir[0], dir[1]) : 0;
  const [dx] = dir && dl > 1e-6 ? [dir[0] / dl, dir[1] / dl] : [1, 0];

  const camX = isFollow ? F[0] + dx * 0.35 : F[0];
  const baseZoom = FRAMING_ZOOM[framing] * subjectZoom;
  const focusBiasY = clamp((F[1] - 1.0) * (baseZoom > 1.8 ? 115 : 42), -55, baseZoom > 1.8 ? 245 : 120);

  let zoomMul = 1.0;
  let tx = 0;
  let ty = focusBiasY;
  let horizonShift = 0;
  let groundOffset: number = STAGE.groundOffset;
  let parallaxX = -camX * 56;

  const panScale = framing === "wide" ? 0.9 : framing === "close" ? 0.45 : 0.75;
  const effectiveMove = dl > 1e-6 || !FOLLOW_MOVES.has(move) ? move : "static_creep";

  switch (effectiveMove) {
    case "establish_glide":
      zoomMul = lerp(0.90, 1.06, u);
      tx = -side * lerp(115, 0, u) * panScale;
      ty = focusBiasY + lerp(50, 0, u) * (interior ? 0.4 : 1);
      horizonShift = lerp(-45, 0, u) * (interior ? 0.4 : 1);
      groundOffset = lerp(420, STAGE.groundOffset, u);
      parallaxX += side * lerp(-85, 0, u);
      break;
    case "push_in":
      // True 1.00 -> 1.18 scale push-in (multiplane parallax handled by 0.2x / 0.45x / 1.0x / 1.35x layers)
      zoomMul = lerp(1.00, 1.18, u);
      tx = side * lerp(16, 0, u);
      ty = focusBiasY + lerp(-6, 8, u);
      parallaxX += side * lerp(-22, 16, u);
      break;
    case "snap_zoom": {
      // 2-3 frame punch from 1.00 to 1.25, then a 3-frame settle to ~1.15, followed by gentle living creep
      const punchFrames = 2.5;
      const settleFrames = 3.0;
      if (localFrame <= punchFrames) {
        zoomMul = lerp(1.0, 1.25, easeOutCubic(localFrame / punchFrames));
      } else if (localFrame <= punchFrames + settleFrames) {
        zoomMul = lerp(1.25, 1.15, smoother((localFrame - punchFrames) / settleFrames));
      } else {
        const restT = smoother((localFrame - punchFrames - settleFrames) / Math.max(1, shotFrames - punchFrames - settleFrames));
        zoomMul = lerp(1.15, 1.19, restT);
      }
      const impactKick = localFrame <= punchFrames + settleFrames ? Math.sin(clamp(localFrame / 5.5, 0, 1) * Math.PI) : 0;
      tx = side * lerp(10, 0, u) - side * 8 * impactKick;
      ty = focusBiasY + 6 * impactKick;
      parallaxX += side * lerp(-18, 12, u);
      break;
    }
    case "close_up": {
      // At least 1.6x scale over medium framing (and >= 1.6x baseZoom when framing isn't already close)
      const closeTarget =
        shot.actors.length > 0 ? Math.max(FRAMING_ZOOM.close, baseZoom * 1.62) : Math.max(baseZoom * 1.62, FRAMING_ZOOM.medium * 1.6 * subjectZoom);
      zoomMul = (closeTarget / baseZoom) * lerp(1.0, 1.07, u);
      tx = side * lerp(18, -6, u);
      ty = focusBiasY * 0.4;
      horizonShift = 25;
      break;
    }
    case "whip_pan":
      zoomMul = lerp(1.0, 1.06, u);
      tx = side * lerp(24, 0, u);
      ty = focusBiasY;
      parallaxX += side * lerp(-40, 20, u);
      break;
    case "lateral":
      zoomMul = 1.0;
      tx = side * lerp(155, -155, u) * panScale;
      ty = focusBiasY;
      parallaxX += side * lerp(-125, 125, u) * panScale;
      break;
    case "crane_up":
      zoomMul = lerp(1.06, 0.96, u);
      tx = side * lerp(-18, 18, u);
      ty = focusBiasY + lerp(32, -26, u) * (interior ? 0.45 : 1);
      horizonShift = lerp(55, -90, u) * (interior ? 0.45 : 1);
      groundOffset = lerp(340, 445, u);
      break;
    case "aerial":
      zoomMul = 0.92 * lerp(0.96, 1.06, u);
      tx = side * lerp(-60, 45, u) * panScale;
      ty = focusBiasY + lerp(-20, -35, u) * (interior ? 0.4 : 1);
      horizonShift = lerp(-140, -170, u) * (interior ? 0.35 : 1);
      groundOffset = 460;
      parallaxX += side * lerp(55, -45, u);
      break;
    case "orbit_lite":
      zoomMul = 1.0 + 0.05 * Math.sin(u * Math.PI);
      tx = side * lerp(105, -105, u) * panScale;
      ty = focusBiasY + 14 * Math.sin(u * Math.PI);
      parallaxX += side * lerp(-105, 105, u) * panScale;
      break;
    case "low_angle":
      zoomMul = lerp(0.99, 1.06, u);
      tx = side * lerp(20, -8, u);
      ty = focusBiasY + lerp(145, 165, u);
      horizonShift = 225;
      groundOffset = 115;
      break;
    case "follow":
      zoomMul = lerp(0.98, 1.05, u);
      tx = side * 22;
      ty = focusBiasY;
      break;
    case "follow_behind":
      zoomMul = lerp(0.96, 1.06, u);
      tx = side * lerp(24, 6, u);
      ty = focusBiasY + lerp(-8, 6, u);
      break;
    case "lead":
      zoomMul = lerp(1.07, 0.95, u);
      tx = side * lerp(-24, 14, u);
      ty = focusBiasY + lerp(10, -10, u);
      parallaxX += side * lerp(36, -24, u);
      break;
    case "static_creep":
    default:
      zoomMul = lerp(1.0, 1.06, u);
      tx = side * lerp(18, 0, u);
      ty = focusBiasY;
      break;
  }

  const horizonY = STAGE.horizonY + horizonShift;
  const guarded = applySafeAreaGuard(
    shot,
    u,
    { camX, zRef, horizonY, groundOffset },
    baseZoom * zoomMul,
    tx,
    ty,
    effectiveMove,
    focusActor
  );

  let zoom = guarded.zoom;
  tx = guarded.tx;
  ty = guarded.ty;

  // 6-frame horizontal whip_pan smear transition (either as shot.transition === "whip_pan" or move === "whip_pan")
  const hasWhip = (opts?.transition ?? shot.transition) === "whip_pan" || effectiveMove === "whip_pan";
  let whip: WhipSmearState = { active: false, offsetX: 0, blurPx: 0, progress: 1 };
  if (hasWhip && localFrame < 6) {
    const wp = clamp(localFrame / 6, 0, 1);
    const offsetX = side * (1 - smoother(wp)) * 680;
    const blurPx = 34 * (1 - wp) * Math.sin(clamp(wp + 0.12, 0.12, 0.95) * Math.PI);
    whip = { active: true, offsetX, blurPx: +blurPx.toFixed(2), progress: wp };
    tx += offsetX;
  }

  const moveZoom = zoom / Math.max(0.1, baseZoom);
  const midLayer = buildLayer(PARALLAX_FACTORS.mid, moveZoom, zoom, tx, ty, parallaxX, STAGE.height / 2);
  const horizonAnchorY = toScreen(STAGE.width / 2, horizonY, { zoom, tx, ty }).y;
  const skyLayer = buildLayer(PARALLAX_FACTORS.sky, moveZoom, zoom, tx, ty, parallaxX, horizonAnchorY);
  const farLayer = buildLayer(PARALLAX_FACTORS.far, moveZoom, zoom, tx, ty, parallaxX, horizonAnchorY);
  const nearLayer = buildLayer(PARALLAX_FACTORS.near, moveZoom, zoom, tx, ty, parallaxX, STAGE.height / 2);

  const cam: Vec3 = [camX, 1.4, zRef + 8];
  const look: Vec3 = [camX, 1.0, zRef];

  return {
    zoom,
    baseZoom,
    moveZoom,
    tx,
    ty,
    camX,
    zRef,
    horizonY,
    groundOffset,
    parallaxX,
    transform: midLayer.transform,
    layers: {
      sky: skyLayer,
      far: farLayer,
      mid: midLayer,
      near: nearLayer,
    },
    whip,
    cam,
    look,
  };
};

export type CameraAmplitudeReport = {
  scaleRatio: number;
  minZoom: number;
  maxZoom: number;
  maxTxSpanPx: number;
  translationPct: number;
  passesAmplitude: boolean;
  allFacesInSafeArea: boolean;
  minCrownY: number;
  maxFaceY: number;
};

/** Inspect camera amplitude & face safe-area compliance across a shot (used by tests & QA). */
export const measureCameraAmplitude = (shot: ShotCameraInput, fps = 30): CameraAmplitudeReport => {
  const shotFrames =
    shot.to !== undefined && shot.from !== undefined && shot.to > shot.from ? shot.to - shot.from : Math.round(3.0 * fps);
  const sampleCount = Math.max(16, Math.min(48, shotFrames));
  let minZoom = Infinity;
  let maxZoom = -Infinity;
  let minTx = Infinity;
  let maxTx = -Infinity;
  let minCrownY = Infinity;
  let maxFaceY = -Infinity;
  let allFacesInSafeArea = true;

  const sampleU = new Set<number>();
  for (let i = 0; i <= sampleCount; i++) sampleU.add(i / sampleCount);
  // Ensure frame-accurate sampling for snap_zoom / whip_pan punch frames
  for (let f = 0; f <= Math.min(8, shotFrames); f++) sampleU.add(f / Math.max(1, shotFrames));

  for (const u of [...sampleU].sort((a, b) => a - b)) {
    const cam = computeCamera2D(shot, u, { tSec: (u * shotFrames) / fps, fps });
    minZoom = Math.min(minZoom, cam.zoom);
    maxZoom = Math.max(maxZoom, cam.zoom);
    minTx = Math.min(minTx, cam.tx);
    maxTx = Math.max(maxTx, cam.tx);

    // Check face safe-area once any 6-frame whip transition settles
    if (!cam.whip.active) {
      const focusIdx = typeof shot.camera.focus === "number" ? shot.camera.focus : null;
      const isPan = shot.camera.move === "lateral" || shot.camera.move === "orbit_lite" || shot.camera.move === "establish_glide" || shot.camera.move === "aerial";
      const focusList =
        shot.camera.move === "close_up" || shot.camera.framing === "close"
          ? [shot.actors[focusIdx ?? 0]].filter(Boolean)
          : focusIdx !== null && shot.actors[focusIdx]
            ? [shot.actors[focusIdx]]
            : shot.actors;

      // Vertical crown check applies to ALL visible actors (never crop heads at top/bottom)
      for (const a of shot.actors) {
        const [ax, az] = actorPos2D(a, smoother(u));
        const hM = a.heightM ?? 1.75;
        const crownM = hM * (a.outfit?.hat === "turban" || a.outfit?.hat === "shako_tall" ? 1.13 : 1.07);
        const pCrown = projectPoint(ax, crownM, az, cam);
        const pFace = projectPoint(ax, hM * 0.83, az, cam);
        if (!pFace.visible) continue;
        const sCrown = toScreen(pCrown.sx, pCrown.sy, cam);
        const sFace = toScreen(pFace.sx, pFace.sy, cam);
        minCrownY = Math.min(minCrownY, sCrown.y);
        maxFaceY = Math.max(maxFaceY, sFace.y);
        if (sCrown.y < 140 || sFace.y > SAFE_AREA.yMax) {
          allFacesInSafeArea = false;
        }
      }

      // Horizontal & strict face box check on the camera's focused subject(s)
      let anyVisibleInside = false;
      for (const a of focusList) {
        const [ax, az] = actorPos2D(a, smoother(u));
        const hM = a.heightM ?? 1.75;
        const pFace = projectPoint(ax, hM * 0.83, az, cam);
        if (!pFace.visible) continue;
        const sFace = toScreen(pFace.sx, pFace.sy, cam);
        if (sFace.x >= SAFE_AREA.xMin - 15 && sFace.x <= SAFE_AREA.xMax + 15 && sFace.y >= SAFE_AREA.yMin - 20 && sFace.y <= SAFE_AREA.yMax) {
          anyVisibleInside = true;
        } else if (!isPan && focusIdx !== null) {
          allFacesInSafeArea = false;
        }
      }
      if (focusList.length > 0 && !anyVisibleInside) {
        allFacesInSafeArea = false;
      }
    }
  }

  const scaleRatio = maxZoom / Math.max(1e-6, minZoom);
  const maxTxSpanPx = maxTx - minTx;
  const translationPct = (maxTxSpanPx / STAGE.width) * 100;
  const passesAmplitude = scaleRatio >= 1.03 || translationPct >= 1.2;

  return {
    scaleRatio,
    minZoom,
    maxZoom,
    maxTxSpanPx,
    translationPct,
    passesAmplitude,
    allFacesInSafeArea,
    minCrownY,
    maxFaceY,
  };
};
