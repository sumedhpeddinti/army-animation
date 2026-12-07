// Pure deterministic firelight evaluation: collects campfire & burning_structure sources,
// evaluates directional rim light (~2.5 m reach + structure reach), warm face/chest bounce,
// lit ground pools, and background distance falloff. Zero runtime imports for Node test compatibility.
import type { ActorPlan, PropPlan, ShotPlan, Vec3, VehiclePlan } from "../plan";
import type { Camera2D, Camera2DOpts, ProjectedPoint, ShotCameraInput } from "./camera2d";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type FireCamOps = {
  ppm: number;
  actorPos2D: (a: Pick<ActorPlan, "x" | "z" | "walkTo">, u: number) => [number, number];
  computeCamera2D: (shot: ShotCameraInput, uRaw: number, opts?: Camera2DOpts) => Camera2D;
  projectPoint: (x: number, y: number, z: number, cam: Pick<Camera2D, "camX" | "zRef" | "horizonY"> & { groundOffset?: number }) => ProjectedPoint;
};

export type FireSource = {
  kind: "campfire" | "burning_structure";
  x: number;
  y: number;
  z: number;
  reachM: number;
  sizeM: number;
  strength: number;
  tips: { x: number; y: number; z: number; sizeM: number }[];
};

export type FireLightHit = {
  intensity: number;
  distM: number;
  nx: number;
  ny: number;
  fx: number;
  fy: number;
  /** -1 = fire is to screen-left of subject, +1 = fire to screen-right, 0 = aligned */
  fireSide: -1 | 0 | 1;
  rimColor: string;
  bounceColor: string;
};

export const collectFireSources = (shot: Pick<ShotPlan, "env" | "props">): FireSource[] => {
  const out: FireSource[] = [];
  for (const pr of shot.props) {
    if (pr.type === "campfire") {
      const sz = 0.95 * (pr.scale ?? 1);
      out.push({
        kind: "campfire",
        x: pr.x,
        y: (pr.y ?? 0) + 0.45,
        z: pr.z,
        reachM: 2.75,
        sizeM: sz,
        strength: 1.0,
        tips: [{ x: pr.x, y: (pr.y ?? 0) + 1.05 * sz, z: pr.z, sizeM: sz }],
      });
    }
  }
  if (shot.env.kind === "burning_structure") {
    out.push({
      kind: "burning_structure",
      x: 0,
      y: 1.05,
      z: -4.5,
      reachM: 5.2,
      sizeM: 1.6,
      strength: 1.35,
      tips: [
        { x: 0, y: 1.35, z: -4.5, sizeM: 1.28 },
        { x: -0.9, y: 3.45, z: -4.5, sizeM: 1.18 },
        { x: 0.55, y: 3.95, z: -4.5, sizeM: 1.45 },
      ],
    });
  }
  return out;
};

export const evaluateFireLight = (
  wx: number,
  wy: number,
  wz: number,
  fires: FireSource[],
  cam: Camera2D,
  tSec: number,
  projectPoint: FireCamOps["projectPoint"]
): FireLightHit | null => {
  if (fires.length === 0) return null;
  let bestStrength = 0;
  let bestFire: FireSource | null = null;
  let bestDist = Infinity;

  for (const f of fires) {
    const dist = Math.hypot(wx - f.x, wz - f.z);
    if (dist > f.reachM + 0.55) continue;
    // Full intensity within ~2.5 m (reachM * 0.8), smooth falloff across boundary
    const core = f.kind === "campfire" ? 2.5 : f.reachM * 0.72;
    const falloff = dist <= core ? 1.0 : clamp(1 - (dist - core) / (f.reachM + 0.55 - core), 0, 1);
    const s = falloff * f.strength;
    if (s > bestStrength) {
      bestStrength = s;
      bestFire = f;
      bestDist = dist;
    }
  }
  if (!bestFire || bestStrength <= 0.06) return null;

  const pObj = projectPoint(wx, wy, wz, cam);
  const pFire = projectPoint(bestFire.x, bestFire.y, bestFire.z, cam);
  const dx = pFire.sx - pObj.sx;
  const dy = pFire.sy - pObj.sy;
  const len = Math.hypot(dx, dy) || 1;
  const flick = 0.86 + 0.14 * Math.sin(tSec * 12.4 + wx * 3.1 + wz * 2.3);
  const fireSide: -1 | 0 | 1 = dx < -14 ? -1 : dx > 14 ? 1 : 0;

  return {
    intensity: clamp(bestStrength * flick, 0, 1),
    distM: +bestDist.toFixed(3),
    nx: dx / len,
    ny: dy / len,
    fx: pFire.sx,
    fy: pFire.sy,
    fireSide,
    rimColor: "#ff9b36",
    bounceColor: "#ff7220",
  };
};

type ShotFireInput = Pick<ShotPlan, "env" | "timeOfDay" | "weather" | "camera" | "actors" | "vehicles" | "props"> &
  Partial<Pick<ShotPlan, "from" | "to" | "transition">>;

/** Evaluate firelight across all actors, props, vehicles, ground pools and background falloff in a shot. */
export const evaluateShotFireLighting = (shot: ShotFireInput, u: number, tSec: number, camOps: FireCamOps) => {
  const cam = camOps.computeCamera2D(shot, u, { tSec });
  const fires = collectFireSources(shot);

  const actors = shot.actors.map((a, i) => {
    const [ax, az] = camOps.actorPos2D(a, u);
    const hit = evaluateFireLight(ax, 1.0, az, fires, cam, tSec, camOps.projectPoint);
    return { index: i, x: ax, z: az, hit };
  });

  const props = shot.props.map((pr: PropPlan, i: number) => {
    const hit = pr.type === "campfire" ? null : evaluateFireLight(pr.x, (pr.y ?? 0) + 0.4, pr.z, fires, cam, tSec, camOps.projectPoint);
    return { index: i, type: pr.type, x: pr.x, z: pr.z, hit };
  });

  const vehicles = shot.vehicles.map((v: VehiclePlan, i: number) => {
    const to = v.to ?? v.from;
    const moving = v.motion !== "parked" && v.motion !== "hover";
    const t = moving ? u : 0;
    const pos: Vec3 = [lerp(v.from[0], to[0], t), lerp(v.from[1], to[1], t), lerp(v.from[2], to[2], t)];
    const hit = evaluateFireLight(pos[0], pos[1] + 1.0, pos[2], fires, cam, tSec, camOps.projectPoint);
    return { index: i, type: v.type, hit };
  });

  const groundPools = fires
    .map((f, fi) => {
      const gp = camOps.projectPoint(f.x, 0, f.z, cam);
      if (!gp.visible) return null;
      const pulse = 1 + 0.08 * Math.sin(tSec * 11 + fi * 2.1);
      const rx = f.reachM * camOps.ppm * gp.scale * pulse;
      return {
        index: fi,
        kind: f.kind,
        cx: gp.sx,
        cy: gp.sy + 4 * gp.scale,
        rx,
        ry: rx * 0.27,
        opacity: clamp(0.78 * f.strength, 0.55, 0.96),
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  const darkAlpha = shot.timeOfDay === "night" ? 0.48 : shot.timeOfDay === "dawn" || shot.timeOfDay === "golden" ? 0.34 : 0.24;

  return {
    fires,
    groundPools,
    hasBackgroundFalloff: fires.length > 0,
    backgroundDarkAlpha: fires.length > 0 ? darkAlpha : 0,
    actors,
    props,
    vehicles,
  };
};
