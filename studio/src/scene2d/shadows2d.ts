// Deterministic contact shadow geometry & sun direction per environment.
// Pure module (zero runtime imports) so both TSX components and Node tests inspect shadows directly.
import type { ActorPlan, PropPlan, ShotPlan, Vec3, VehiclePlan } from "../plan";
import type { Camera2D, Camera2DOpts, ProjectedPoint, ShotCameraInput } from "./camera2d";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type ShadowCamOps = {
  ppm: number;
  actorPos2D: (a: Pick<ActorPlan, "x" | "z" | "walkTo">, u: number) => [number, number];
  computeCamera2D: (shot: ShotCameraInput, uRaw: number, opts?: Camera2DOpts) => Camera2D;
  projectPoint: (x: number, y: number, z: number, cam: Pick<Camera2D, "camX" | "zRef" | "horizonY"> & { groundOffset?: number }) => ProjectedPoint;
};

export type SunDirSpec = {
  /** Horizontal ground shadow direction (+1 = cast right, -1 = cast left) */
  dx: number;
  /** Vertical ground depth shadow direction (-1 = cast away from camera, +1 = toward camera) */
  dz: number;
  /** Sun elevation in degrees (affects shadow offset reach) */
  elevationDeg: number;
};

/** One canonical sun direction per environment so all actors, props, vehicles & set pieces agree. */
export const SUN_DIR_BY_ENV: Record<string, SunDirSpec> = {
  himalaya_snow: { dx: 0.74, dz: -0.28, elevationDeg: 34 },
  tent_camp_snow: { dx: 0.72, dz: -0.3, elevationDeg: 36 },
  tent_camp: { dx: 0.68, dz: -0.26, elevationDeg: 40 },
  tent_interior: { dx: 0.28, dz: -0.18, elevationDeg: 58 },
  command_room: { dx: 0.24, dz: -0.14, elevationDeg: 64 },
  coast: { dx: 0.7, dz: -0.25, elevationDeg: 38 },
  forest: { dx: 0.62, dz: -0.32, elevationDeg: 42 },
  desert: { dx: 0.78, dz: -0.22, elevationDeg: 32 },
  village: { dx: 0.66, dz: -0.28, elevationDeg: 40 },
  city: { dx: 0.64, dz: -0.26, elevationDeg: 42 },
  airfield: { dx: 0.72, dz: -0.24, elevationDeg: 38 },
  parade_ground: { dx: 0.7, dz: -0.26, elevationDeg: 37 },
  memorial: { dx: 0.68, dz: -0.28, elevationDeg: 36 },
  open_sea: { dx: 0.66, dz: -0.24, elevationDeg: 35 },
  battlefield: { dx: 0.65, dz: -0.3, elevationDeg: 38 },
  bridge: { dx: 0.68, dz: -0.26, elevationDeg: 39 },
  burning_structure: { dx: 0.56, dz: -0.34, elevationDeg: 36 },
};

export const sunDirectionForEnv = (envKind: string): SunDirSpec =>
  SUN_DIR_BY_ENV[envKind] ?? { dx: 0.68, dz: -0.26, elevationDeg: 40 };

export const isSnowGround = (envKind: string, weather?: string): boolean =>
  envKind === "himalaya_snow" || envKind === "tent_camp_snow" || weather === "snow";

export const PROP_FOOTPRINT_M: Record<string, number> = {
  flag_india: 0.62,
  tent: 2.65,
  bell_tent: 1.95,
  crates: 1.05,
  campfire: 0.72,
  wreath: 0.52,
  signpost: 0.34,
  memorial_stone: 0.92,
  bench: 1.05,
  field_gun_display: 2.15,
  medical_aid_box: 0.62,
  lifejacket: 0.48,
  khukri: 0.72,
  horses: 1.95,
  bridge_span: 3.9,
  train_coach: 4.85,
  stretcher: 1.15,
  radio_set: 0.62,
  oxygen_cylinder: 0.48,
};

export const VEHICLE_FOOTPRINT_M: Record<string, number> = {
  patrol_ship: 10.5,
  transport_aircraft: 7.5,
  fighter_jet: 5.5,
  helicopter: 3.2,
  truck: 4.1,
  jeep: 2.0,
};

export type ContactShadowSpec = {
  kind: "actor" | "prop" | "vehicle" | "set";
  id: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  offsetX: number;
  offsetY: number;
  blurPx: number;
  opacity: number;
  coreColor: string;
  midColor: string;
  isSnowShadow: boolean;
  sunDir: SunDirSpec;
  depth: number;
  skewDeg: number;
};

export const computeContactShadow = (opts: {
  kind: ContactShadowSpec["kind"];
  id: string;
  envKind: string;
  timeOfDay: string;
  weather?: string;
  wx: number;
  wy: number;
  wz: number;
  footprintM: number;
  heightM?: number;
  cam: Camera2D;
  projectPoint: ShadowCamOps["projectPoint"];
  ppm?: number;
  waterSurface?: boolean;
}): ContactShadowSpec | null => {
  const { kind, id, envKind, timeOfDay, weather, wx, wy, wz, footprintM, heightM = 1.6, cam, projectPoint, ppm = 220, waterSurface = false } = opts;
  const gPt = projectPoint(wx, 0, wz, cam);
  if (!gPt.visible) return null;

  const sunDir = sunDirectionForEnv(envKind);
  const snow = !waterSurface && isSnowGround(envKind, weather);
  const todSoft = timeOfDay === "overcast" || timeOfDay === "night" ? 1.35 : timeOfDay === "golden" || timeOfDay === "dawn" ? 1.15 : 1.0;
  const todReach = timeOfDay === "golden" || timeOfDay === "dawn" ? 1.35 : timeOfDay === "overcast" || timeOfDay === "night" ? 0.65 : 1.0;

  const altM = Math.max(0, wy);
  const depth = Math.max(0, gPt.depth);
  const altScale = 1 + altM * 0.12;

  const rx = Math.max(6, footprintM * ppm * gPt.scale * altScale);
  const ry = Math.max(3, rx * (waterSurface ? 0.16 : 0.24));

  // Sun-driven offset and depth-dependent softness
  const reachFactor = (0.18 + Math.min(1.4, heightM * 0.08)) * todReach;
  const offsetX = sunDir.dx * rx * reachFactor + sunDir.dx * altM * 14 * gPt.scale;
  const offsetY = sunDir.dz * ry * 0.45 + 3 * gPt.scale;
  const blurPx = +clamp((2.2 + depth * 0.45 + altM * 0.45) * todSoft, 2.0, 12.0).toFixed(2);

  const baseOp = kind === "actor" ? 0.62 : kind === "vehicle" ? 0.54 : 0.48;
  const altFade = altM > 0.35 ? clamp(1 - altM / 18, 0.16, 0.46) : 1.0;
  const depthFade = clamp(1 - depth * 0.015, 0.62, 1.0);
  const todOp = timeOfDay === "overcast" ? 0.78 : timeOfDay === "night" ? 0.72 : 1.0;
  const opacity = +clamp(baseOp * altFade * depthFade * todOp, 0.15, 0.74).toFixed(3);

  // On snow, use cool blue-grey shadow tones instead of black
  const coreColor = snow ? "#49688c" : waterSurface ? "#0a2238" : "#1c1824";
  const midColor = snow ? "#6e8db0" : waterSurface ? "#113352" : "#2b2535";
  const skewDeg = +clamp(sunDir.dx * -38 * todReach, -48, 48).toFixed(1);

  return {
    kind,
    id,
    cx: gPt.sx + offsetX,
    cy: gPt.sy + offsetY,
    rx,
    ry,
    offsetX,
    offsetY,
    blurPx,
    opacity,
    coreColor,
    midColor,
    isSnowShadow: snow,
    sunDir,
    depth,
    skewDeg,
  };
};

type ShotShadowInput = Pick<ShotPlan, "env" | "timeOfDay" | "weather" | "camera" | "actors" | "vehicles" | "props"> &
  Partial<Pick<ShotPlan, "from" | "to" | "transition">>;

// Collect contact shadows for every actor, prop and vehicle in a shot (guaranteeing 100% coverage).
export const collectShotContactShadows = (
  shot: ShotShadowInput,
  u: number,
  tSec: number,
  camOps: ShadowCamOps
): {
  sunDir: SunDirSpec;
  isSnow: boolean;
  actors: ContactShadowSpec[];
  props: ContactShadowSpec[];
  vehicles: ContactShadowSpec[];
} => {
  const cam = camOps.computeCamera2D(shot, u, { tSec });
  const envKind = shot.env.kind;
  const sunDir = sunDirectionForEnv(envKind);
  const snow = isSnowGround(envKind, shot.weather);

  const actors: ContactShadowSpec[] = [];
  shot.actors.forEach((a, i) => {
    const [ax, az] = camOps.actorPos2D(a, u);
    const spec = computeContactShadow({
      kind: "actor",
      id: `actor_${i}`,
      envKind,
      timeOfDay: shot.timeOfDay,
      weather: shot.weather,
      wx: ax,
      wy: 0,
      wz: az,
      footprintM: 0.44 * ((a.heightM ?? 1.75) / 1.75),
      heightM: a.heightM ?? 1.75,
      cam,
      projectPoint: camOps.projectPoint,
      ppm: camOps.ppm,
    });
    if (spec) actors.push(spec);
  });

  const props: ContactShadowSpec[] = [];
  shot.props.forEach((pr: PropPlan, i: number) => {
    const sc = pr.scale ?? 1;
    const fp = (PROP_FOOTPRINT_M[pr.type] ?? 0.65) * sc;
    const spec = computeContactShadow({
      kind: "prop",
      id: `prop_${i}_${pr.type}`,
      envKind,
      timeOfDay: shot.timeOfDay,
      weather: shot.weather,
      wx: pr.x,
      wy: pr.y ?? 0,
      wz: pr.z,
      footprintM: fp,
      heightM: fp * 1.4,
      cam,
      projectPoint: camOps.projectPoint,
      ppm: camOps.ppm,
      waterSurface: pr.type === "bridge_span" || envKind === "open_sea",
    });
    if (spec) props.push(spec);
  });

  const vehicles: ContactShadowSpec[] = [];
  shot.vehicles.forEach((v: VehiclePlan, i: number) => {
    const to = v.to ?? v.from;
    const moving = v.motion !== "parked" && v.motion !== "hover";
    const t = moving ? u : 0;
    const pos: Vec3 = [
      lerp(v.from[0], to[0], t),
      lerp(v.from[1], to[1], t) + (v.motion === "hover" ? 0.25 * Math.sin(tSec * 1.6) : 0),
      lerp(v.from[2], to[2], t),
    ];
    const fp = (VEHICLE_FOOTPRINT_M[v.type] ?? 2.2) * (v.scale ?? 1);
    const spec = computeContactShadow({
      kind: "vehicle",
      id: `vehicle_${i}_${v.type}`,
      envKind,
      timeOfDay: shot.timeOfDay,
      weather: shot.weather,
      wx: pos[0],
      wy: pos[1],
      wz: pos[2],
      footprintM: fp,
      heightM: 2.4 * (v.scale ?? 1),
      cam,
      projectPoint: camOps.projectPoint,
      ppm: camOps.ppm,
      waterSurface: v.type === "patrol_ship" || envKind === "open_sea",
    });
    if (spec) vehicles.push(spec);
  });

  return { sunDir, isSnow: snow, actors, props, vehicles };
};
