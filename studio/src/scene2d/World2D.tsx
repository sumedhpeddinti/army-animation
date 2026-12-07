// Flat 2D vector World renderer: drop-in counterpart to 3D World.tsx with identical props ({ shot, tSec, u, profile }).
// Applies true 4-layer depth parallax (sky 0.2x, far 0.45x, mid 1.0x, near 1.35x), zoom-ins & 6-frame whip_pan smear,
// articulated vector 2D character rigs (8/3/1.5 px outline hierarchy, 4-key gait, continuous breathing & blinking),
// sun-directional contact shadows on every actor/prop/vehicle (blue-grey on snow), firelight rim/bounce/pools,
// ambient floating dust motes, and depth-parallax weather.
import React from "react";
import type { ActorPlan, Profile, PropPlan, ShotPlan, Vec3, VehiclePlan } from "../plan";
import { walkFacing } from "../engine/cards";
import { lerp } from "../engine/geo";
import { SKY, type TimeOfDay } from "../scene/environments";
import { actorPos2D, computeCamera2D, projectPoint, STAGE, toScreen } from "./camera2d";
import { Actor2D } from "./Actor2D";
import {
  ContactShadow2D,
  EnvForeground2D,
  EnvGroundDetails2D,
  EnvSkyAndGround2D,
  envStageDrawables,
  INTERIOR_2D,
  skyPaletteFor,
} from "./env2d";
import { collectFireSources, evaluateFireLight, type FireLightHit } from "./firelight2d";
import { AmbientMotes2D, Weather2D } from "./fx2d";
import { Prop2D, Vehicle2D } from "./props2d";
import { computeActorRig, type RigFacing } from "./rig2d";
import { collectShotContactShadows, isSnowGround, sunDirectionForEnv } from "./shadows2d";

export type World2DProps = {
  shot: Pick<ShotPlan, "env" | "timeOfDay" | "weather" | "camera" | "actors" | "vehicles" | "props"> &
    Partial<Pick<ShotPlan, "crowd" | "from" | "to" | "transition" | "onScreenText">>;
  tSec: number;
  u: number;
  profile: Profile;
};

type Drawable = {
  key: string;
  z: number;
  isFireSource?: boolean;
  render: () => React.ReactNode;
};

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

const todMatrix = (tod: TimeOfDay): string | null => {
  if (tod === "day") return null;
  const [r, g, b] = hexRgb(SKY[tod].tint);
  const strength = tod === "night" ? 0.52 : 0.42;
  const mr = (1 - strength + r * strength).toFixed(3);
  const mg = (1 - strength + g * strength).toFixed(3);
  const mb = (1 - strength + b * strength).toFixed(3);
  return `${mr} 0 0 0 0  0 ${mg} 0 0 0  0 0 ${mb} 0 0  0 0 0 1 0`;
};

const isShipSinking = (v: VehiclePlan, shot: World2DProps["shot"]): boolean => {
  if (v.type !== "patrol_ship") return false;
  if (v.params?.sinking || v.motion === "sinking" || /sink/i.test(String(v.params?.state ?? ""))) return true;
  const txt = shot.onScreenText?.text ?? "";
  return /sink|doob/i.test(txt);
};

type RimDef = { id: string; dx: number; dy: number; intensity: number };

export const World2D: React.FC<World2DProps> = ({ shot, tSec, u, profile }) => {
  const cam = computeCamera2D(shot, u, { tSec, transition: shot.transition });
  const tod = (shot.timeOfDay as TimeOfDay) ?? "day";
  const interior = INTERIOR_2D.has(shot.env.kind);
  const framing = shot.camera.framing ?? "medium";
  const isSnowy = isSnowGround(shot.env.kind, shot.weather);
  const isWet = shot.weather === "rain";
  const sunDir = sunDirectionForEnv(shot.env.kind);

  const tintMat = todMatrix(tod);
  const filterId = `tod-${tod}`;
  const shadowFilterId = `ground-cast-${tod}`;
  const skyHaze = skyPaletteFor(tod, shot.env.kind).low;
  const hyScreen = toScreen(STAGE.width / 2, cam.horizonY, cam).y;

  // Subtle living camera micro-drift so even calm holds feel alive (disabled during 6-frame whip smear)
  const driftX = cam.whip.active ? 0 : 2.8 * Math.sin(tSec * 0.96);
  const driftY = cam.whip.active ? 0 : 2.1 * Math.cos(tSec * 0.74);
  const liveCamTransform = `translate(${driftX.toFixed(2)}, ${driftY.toFixed(2)}) ${cam.transform}`;

  const fires = collectFireSources(shot);
  const camOps = { ppm: STAGE.ppm, actorPos2D, computeCamera2D, projectPoint };
  const contactSet = collectShotContactShadows(shot, u, tSec, camOps);

  const rimDefs: RimDef[] = [];
  const registerRim = (key: string, fl: FireLightHit | null): string | undefined => {
    if (!fl || fl.intensity <= 0.08) return undefined;
    const id = `rim_${key}`;
    rimDefs.push({
      id,
      dx: -fl.nx * 4.5,
      dy: -fl.ny * 2.5,
      intensity: fl.intensity,
    });
    return `url(#${id})`;
  };

  // Detect sinking ship waterline wake so Water2D draws live ripples & foam around the sinking hull
  let sinkingWake: { cx: number; cy: number; width: number; progress: number } | null = null;
  for (const v of shot.vehicles) {
    if (isShipSinking(v, shot)) {
      const to = v.to ?? v.from;
      const t = v.motion !== "parked" && v.motion !== "hover" ? u : 0;
      const vx = lerp(v.from[0], to[0], t);
      const vy = lerp(v.from[1], to[1], t);
      const vz = lerp(v.from[2], to[2], t);
      const pv = projectPoint(vx, vy, vz, cam);
      if (pv.visible) {
        const sp = toScreen(pv.sx, pv.sy, cam);
        sinkingWake = { cx: sp.x, cy: sp.y, width: 20 * STAGE.ppm * pv.scale * (v.scale ?? 1) * cam.zoom, progress: u };
      }
      break;
    }
  }

  // Atmospheric fade buckets (25-44% mix toward sky horizon for far drawables)
  const atmoBucketFilter = (depth: number, isFireSource = false): string | undefined => {
    if (interior || isFireSource || depth <= 5.5) return undefined;
    if (depth > 22) return "url(#atmo-3)";
    if (depth > 13) return "url(#atmo-2)";
    return "url(#atmo-1)";
  };

  const drawables: Drawable[] = [];

  // 1. Environment mid-stage props/architecture
  for (const d of envStageDrawables(shot.env, tSec, u, profile.particles, shot.weather, tod)) {
    drawables.push({
      key: `env_${d.key}`,
      z: d.z,
      isFireSource: d.isFireSource,
      render: () => {
        const depth = cam.zRef - d.z;
        const fl = d.isFireSource ? null : evaluateFireLight(0, 0.8, d.z, fires, cam, tSec, projectPoint);
        const rimF = registerRim(`env_${d.key}`, fl);
        const atmoF = rimF ? undefined : atmoBucketFilter(depth, d.isFireSource);
        return <g filter={rimF ?? atmoF}>{d.render(cam)}</g>;
      },
    });
  }

  // 2. Storyboard props (every prop guaranteed a contact shadow via contactSet.props)
  shot.props.forEach((pr: PropPlan, i: number) => {
    const isFire = pr.type === "campfire";
    const cSpec = contactSet.props[i] ?? null;
    drawables.push({
      key: `prop_${i}`,
      z: pr.z,
      isFireSource: isFire,
      render: () => {
        const p = projectPoint(pr.x, pr.y ?? 0, pr.z, cam);
        if (!p.visible) return null;
        const sc = pr.scale ?? 1;
        const s = p.scale * sc;
        const fl = isFire ? null : evaluateFireLight(pr.x, (pr.y ?? 0) + 0.4, pr.z, fires, cam, tSec, projectPoint);
        const rimF = registerRim(`pr_${i}`, fl);
        const atmoF = rimF ? undefined : atmoBucketFilter(p.depth, isFire);
        return (
          <g key={`pr_${i}`}>
            <ContactShadow2D spec={cSpec} />
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${s.toFixed(4)})`} filter={rimF ?? atmoF}>
              <Prop2D
                pr={pr}
                tSec={tSec}
                u={u}
                particlesScale={profile.particles}
                seed={(shot.env.seed ?? 1) + i * 17}
                snow={isSnowy}
                wet={isWet}
              />
            </g>
          </g>
        );
      },
    });
  });

  // 3. Storyboard vehicles (every vehicle guaranteed a contact shadow via contactSet.vehicles)
  shot.vehicles.forEach((v: VehiclePlan, i: number) => {
    const to = v.to ?? v.from;
    const moving = v.motion !== "parked" && v.motion !== "hover";
    const t = moving ? u : 0;
    const pos: Vec3 = [
      lerp(v.from[0], to[0], t),
      lerp(v.from[1], to[1], t) + (v.motion === "hover" ? 0.25 * Math.sin(tSec * 1.6) : 0),
      lerp(v.from[2], to[2], t),
    ];
    const cSpec = contactSet.vehicles[i] ?? null;
    drawables.push({
      key: `veh_${i}`,
      z: pos[2],
      render: () => {
        const p = projectPoint(pos[0], pos[1], pos[2], cam);
        if (!p.visible) return null;
        const s = p.scale * (v.scale ?? 1);
        const fl = evaluateFireLight(pos[0], pos[1] + 1.0, pos[2], fires, cam, tSec, projectPoint);
        const rimF = registerRim(`vh_${i}`, fl);
        const atmoF = rimF ? undefined : atmoBucketFilter(p.depth, false);
        return (
          <g key={`vh_${i}`}>
            <ContactShadow2D spec={cSpec} />
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${s.toFixed(4)})`} filter={rimF ?? atmoF}>
              <Vehicle2D
                v={v}
                tSec={tSec}
                u={u}
                particlesScale={profile.particles}
                sinkingHint={isShipSinking(v, shot)}
                uid={`v${i}_${Math.round(tSec * 30)}`}
                wet={isWet}
              />
            </g>
          </g>
        );
      },
    });
  });

  // 4. Actors (proper articulated vector 2D rigs with 8/3/1.5 px outline hierarchy, 4-key gait, breathing & blinking)
  shot.actors.forEach((a: ActorPlan, i: number) => {
    const [x, z] = actorPos2D(a, u);
    const cSpec = contactSet.actors[i] ?? null;
    drawables.push({
      key: `act_${i}`,
      z,
      render: () => {
        const p = projectPoint(x, 0, z, cam);
        if (!p.visible) return null;
        const pose = a.walkTo && a.pose === "stand" ? "walk" : a.pose;
        const walking = !!a.walkTo && Math.hypot(a.walkTo[0] - a.x, a.walkTo[1] - a.z) > 0.05;
        const facing: RigFacing = walking ? walkFacing([a.walkTo![0] - a.x, a.walkTo![1] - a.z], cam.cam, cam.look) : a.facing;

        const H = ((a.heightM ?? 1.75) / 0.8) * STAGE.ppm * p.scale;
        const rigScale = H / 1000;
        const rigToScreen = rigScale * cam.zoom;
        const rig = computeActorRig({
          outfit: a.outfit,
          pose,
          facing,
          expr: a.expr,
          seed: a.seed,
          tSec,
          rigToScreen,
        });

        const fl = evaluateFireLight(x, 1.0, z, fires, cam, tSec, projectPoint);
        const rimF = registerRim(`act_${i}`, fl);
        const atmoF = rimF ? undefined : atmoBucketFilter(p.depth, false);

        const fireBounce = fl
          ? fl.intensity *
            (facing === "front" || (facing === "left" && fl.fireSide <= 0) || (facing === "right" && fl.fireSide >= 0) ? 1.0 : 0.45)
          : 0;
        const flip = facing === "left" ? -1 : 1;
        const localFireSide: -1 | 0 | 1 = fl ? ((facing === "left" ? -fl.fireSide : fl.fireSide) as -1 | 0 | 1) : 0;

        // Ground-projected pose-following shadow aligned with canonical sun direction (or away from nearby fire)
        const skewDeg = fl ? clamp(-fl.fireSide * 38 - 10, -48, 48) : clamp(-sunDir.dx * 46, -48, 48);
        const groundCastColor = isSnowy ? "#46668b" : "#16121d";

        return (
          <g key={`ac_${i}`}>
            {/* Soft sun-directed contact shadow beneath feet */}
            <ContactShadow2D spec={cSpec} />

            {/* Pose-following cast shadow */}
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)})`} filter={`url(#${shadowFilterId})`}>
              <g transform={`skewX(${skewDeg.toFixed(1)}) scale(${(rigScale * flip).toFixed(4)}, ${(rigScale * 0.24).toFixed(4)}) translate(-300, -975)`}>
                <Actor2D rig={rig} tSec={tSec} uid={`sh_${i}`} shadowColor={groundCastColor} />
              </g>
            </g>

            {/* Hero articulated vector character */}
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)})`} filter={rimF ?? atmoF}>
              <g transform={`scale(${(rigScale * flip).toFixed(4)}, ${rigScale.toFixed(4)}) translate(-300, -975)`}>
                <Actor2D rig={rig} tSec={tSec} uid={`a_${i}`} fireBounce={fireBounce} fireSide={localFireSide} />
              </g>
            </g>
          </g>
        );
      },
    });
  });

  // 5. Background crowd (continuous shuffle/walk on articulated rigs, depth-sorted)
  if (shot.crowd) {
    const cr = shot.crowd;
    const [x0, z0, x1, z1] = cr.area;
    const W = Math.max(0.1, x1 - x0);
    const D = Math.max(0.1, z1 - z0);
    const moving = cr.pose === "walk" && cr.speed > 0;
    const [hx, hz] = cr.heading;
    const hl = Math.hypot(hx, hz) || 1;
    const facing: RigFacing = moving ? walkFacing([hx, hz], cam.cam, cam.look) : "front";
    const flip = facing === "left" ? -1 : 1;

    cr.members.forEach((mem, mi) => {
      let x = mem.x;
      let z = mem.z;
      if (moving) {
        x = x0 + ((((x - x0) + (hx / hl) * cr.speed * tSec) % W) + W) % W;
        z = z0 + ((((z - z0) + (hz / hl) * cr.speed * tSec) % D) + D) % D;
      } else {
        x += 0.095 * Math.sin(tSec * 2.1 + mi * 1.4);
      }
      const variant = cr.variants[mem.v];
      if (!variant) return;
      drawables.push({
        key: `crd_${mi}`,
        z,
        render: () => {
          const p = projectPoint(x, 0, z, cam);
          if (!p.visible) return null;
          const H = (variant.heightM / 0.8) * mem.s * STAGE.ppm * p.scale;
          const rigScale = H / 1000;
          const rigToScreen = rigScale * cam.zoom;
          const rig = computeActorRig({
            outfit: variant.outfit,
            pose: cr.pose,
            facing,
            expr: "neutral",
            seed: 3 + mem.v + mi * 11,
            tSec: tSec + mem.k * 0.14,
            rigToScreen,
            isCrowd: true,
          });
          const atmoF = atmoBucketFilter(p.depth, false);
          return (
            <g key={`cm_${mi}`}>
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)})`}>
                <ContactShadow2D rx={H * 0.17} ry={H * 0.04} cx={sunDir.dx * H * 0.04} opacity={0.36} snow={isSnowy} />
              </g>
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)})`} filter={atmoF}>
                <g transform={`scale(${(rigScale * flip).toFixed(4)}, ${rigScale.toFixed(4)}) translate(-300, -975)`}>
                  <Actor2D rig={rig} tSec={tSec} uid={`cm_${mi}`} />
                </g>
              </g>
            </g>
          );
        },
      });
    });
  }

  // Sort strictly back-to-front (smaller / more negative z first, larger z in front)
  drawables.sort((a, b) => a.z - b.z);
  const renderedDrawables = drawables.map((d) => ({ key: d.key, z: d.z, isFireSource: d.isFireSource, node: d.render() }));
  const envBgNodesForShimmer =
    fires.length > 0
      ? renderedDrawables.filter((d) => d.key.startsWith("env_") && !d.isFireSource && d.z < Math.max(...fires.map((f) => f.z)) - 0.5)
      : [];

  const primaryFire = fires[0];
  const primaryFireScreen = primaryFire
    ? (() => {
        const pf = projectPoint(primaryFire.x, primaryFire.y, primaryFire.z, cam);
        const sp = toScreen(pf.sx, pf.sy, cam);
        return {
          cxPct: clamp((sp.x / STAGE.width) * 100, 10, 90).toFixed(1),
          cyPct: clamp((sp.y / STAGE.height) * 100, 20, 85).toFixed(1),
        };
      })()
    : null;
  const darkAlpha = tod === "night" ? 0.48 : tod === "dawn" || tod === "golden" ? 0.34 : 0.24;

  const shimmerColumns = fires.flatMap((f, fi) =>
    f.tips.map((tip, ti) => {
      const pt = projectPoint(tip.x, tip.y, tip.z, cam);
      if (!pt.visible) return null;
      const sp = toScreen(pt.sx, pt.sy, cam);
      const sizePx = tip.sizeM * STAGE.ppm * pt.scale * cam.zoom;
      return {
        key: `sh_${fi}_${ti}`,
        cx: sp.x,
        cy: sp.y - sizePx * 0.85,
        rx: Math.max(24, sizePx * 0.72),
        ry: Math.max(48, sizePx * 1.15),
      };
    })
  );

  const groundCastOpacity = tod === "overcast" || tod === "night" ? 0.24 : 0.36;
  const moteTint = tod === "night" ? "#b8d0f0" : tod === "golden" || tod === "dawn" ? "#ffe3a8" : "#f4f0e6";

  const stageContent = (
    <>
      <EnvSkyAndGround2D
        env={shot.env}
        tod={tod}
        weather={shot.weather}
        cam={cam}
        tSec={tSec}
        particlesScale={profile.particles}
        sinkingWake={sinkingWake}
      />

      {/* Optical heat shimmer pass behind rising flame columns */}
      {fires.length > 0 && (
        <g mask="url(#heat-shimmer-mask)" filter="url(#heat-shimmer-disp)">
          <EnvSkyAndGround2D
            env={shot.env}
            tod={tod}
            weather={shot.weather}
            cam={cam}
            tSec={tSec}
            particlesScale={profile.particles}
            sinkingWake={sinkingWake}
            idPrefix="shm_"
          />
          {envBgNodesForShimmer.length > 0 && (
            <g transform={liveCamTransform}>
              {envBgNodesForShimmer.map((d) => (
                <React.Fragment key={`shm_${d.key}`}>{d.node}</React.Fragment>
              ))}
            </g>
          )}
        </g>
      )}

      {/* Subtle darkening of ground & background as distance from fire increases */}
      {primaryFireScreen && <rect x={-900} y={-900} width={2880} height={3720} fill="url(#fire-distance-darken)" />}

      {/* Midground (1.0x plane) */}
      <g transform={liveCamTransform}>
        <EnvGroundDetails2D env={shot.env} cam={cam} tSec={tSec} weather={shot.weather} particlesScale={profile.particles} />

        {/* Radial warm lit ground pools around every fire source */}
        {fires.map((f, fi) => {
          const gp = projectPoint(f.x, 0, f.z, cam);
          if (!gp.visible) return null;
          const pulse = 1 + 0.08 * Math.sin(tSec * 11 + fi * 2.1);
          const rx = f.reachM * STAGE.ppm * gp.scale * pulse;
          const ry = rx * 0.27;
          return (
            <ellipse
              key={`fpool_${fi}`}
              cx={gp.sx.toFixed(1)}
              cy={(gp.sy + 4 * gp.scale).toFixed(1)}
              rx={rx.toFixed(1)}
              ry={ry.toFixed(1)}
              fill="url(#fire-ground-pool)"
              opacity={clamp(0.78 * f.strength, 0.55, 0.96).toFixed(2)}
            />
          );
        })}

        <g filter={tintMat ? `url(#${filterId})` : undefined}>
          {renderedDrawables.map((d) => (
            <React.Fragment key={d.key}>{d.node}</React.Fragment>
          ))}
        </g>
      </g>

      {/* Ambient floating air/dust motes so every scene stays subtly alive */}
      <AmbientMotes2D tSec={tSec} seed={(shot.env.seed ?? 1) + 33} tint={moteTint} count={interior ? 22 : 16} />

      {!interior && (
        <Weather2D
          kind={shot.weather}
          tSec={tSec}
          particlesScale={profile.particles}
          mistColor={SKY[tod].fog}
          horizonY={hyScreen}
          camParallaxX={cam.parallaxX}
        />
      )}

      {/* Near foreground framing (1.35x parallax plane) */}
      <EnvForeground2D env={shot.env} tod={tod} framing={framing} tSec={tSec} cam={cam} />

      {/* Horizontal speed streaks during 6-frame whip_pan transition */}
      {cam.whip.active && cam.whip.blurPx > 2 && (
        <g opacity={clamp(cam.whip.blurPx / 34, 0.15, 0.72).toFixed(2)}>
          {Array.from({ length: 14 }, (_, k) => {
            const sy = 140 + k * 125;
            const sw = 260 + ((k * 97) % 420);
            const sx = ((k * 211 + Math.round(cam.whip.offsetX)) % 1080 + 1080) % 1080 - 140;
            return <line key={`ws_${k}`} x1={sx} y1={sy} x2={sx + sw} y2={sy} stroke="#f5efe6" strokeWidth={3 + (k % 3) * 2} strokeLinecap="round" opacity={0.45} />;
          })}
        </g>
      )}
    </>
  );

  return (
    <svg
      viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      style={{ display: "block", width: "100%", height: "100%" }}
    >
      <defs>
        <radialGradient id="soft-contact-grad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#1c1824" stopOpacity="0.68" />
          <stop offset="52%" stopColor="#1c1824" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#1c1824" stopOpacity="0" />
        </radialGradient>

        {/* Blue-grey snow contact shadow gradient (never black) */}
        <radialGradient id="snow-contact-grad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#49688c" stopOpacity="0.68" />
          <stop offset="55%" stopColor="#6e8db0" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#8da9c8" stopOpacity="0" />
        </radialGradient>

        <filter id="shadow-blur-mid" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
        <filter id="shadow-blur-far" x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="5.5" />
        </filter>

        <radialGradient id="fire-ground-pool" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffea96" stopOpacity="0.68" />
          <stop offset="34%" stopColor="#ff8b22" stopOpacity="0.45" />
          <stop offset="72%" stopColor="#cf3d14" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#a8260a" stopOpacity="0" />
        </radialGradient>

        {primaryFireScreen && (
          <radialGradient id="fire-distance-darken" cx={`${primaryFireScreen.cxPct}%`} cy={`${primaryFireScreen.cyPct}%`} r="78%">
            <stop offset="0%" stopColor="#08060e" stopOpacity="0" />
            <stop offset="28%" stopColor="#08060e" stopOpacity={(darkAlpha * 0.25).toFixed(2)} />
            <stop offset="65%" stopColor="#08060e" stopOpacity={(darkAlpha * 0.68).toFixed(2)} />
            <stop offset="100%" stopColor="#08060e" stopOpacity={darkAlpha.toFixed(2)} />
          </radialGradient>
        )}

        {tintMat && (
          <filter id={filterId}>
            <feColorMatrix type="matrix" values={tintMat} />
          </filter>
        )}

        {/* Pose-following soft cast shadow filter (opaque passes through Actor2D shadowColor, blurred here) */}
        <filter id={shadowFilterId} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={isSnowy ? "4.2" : "3.4"} />
          <feComponentTransfer>
            <feFuncA type="linear" slope={groundCastOpacity} />
          </feComponentTransfer>
        </filter>

        {/* 6-frame horizontal whip_pan directional smear */}
        {cam.whip.active && cam.whip.blurPx > 0.2 && (
          <filter id="whip-pan-blur" x="-15%" y="-5%" width="130%" height="110%">
            <feGaussianBlur stdDeviation={`${cam.whip.blurPx.toFixed(2)} 0`} />
          </filter>
        )}

        {[
          { id: "atmo-1", op: "0.25" },
          { id: "atmo-2", op: "0.34" },
          { id: "atmo-3", op: "0.43" },
        ].map((at) => (
          <filter key={at.id} id={at.id} x="-5%" y="-5%" width="110%" height="110%">
            <feFlood floodColor={skyHaze} floodOpacity={at.op} result="haze" />
            <feComposite in="haze" in2="SourceAlpha" operator="in" result="maskedHaze" />
            <feMerge>
              <feMergeNode in="SourceGraphic" />
              <feMergeNode in="maskedHaze" />
            </feMerge>
          </filter>
        ))}

        {rimDefs.map((rm) => (
          <filter key={rm.id} id={rm.id} x="-12%" y="-12%" width="124%" height="124%">
            <feOffset in="SourceAlpha" dx={rm.dx.toFixed(1)} dy={rm.dy.toFixed(1)} result="sh1" />
            <feComposite in="SourceAlpha" in2="sh1" operator="out" result="rim1" />
            <feGaussianBlur in="rim1" stdDeviation="0.9" result="rim1Blur" />
            <feComposite in="rim1Blur" in2="SourceAlpha" operator="in" result="rim1Clip" />
            <feFlood floodColor="#ff9c36" floodOpacity={(0.92 * rm.intensity).toFixed(2)} result="c1" />
            <feComposite in="c1" in2="rim1Clip" operator="in" result="warmEdge" />

            <feOffset in="SourceAlpha" dx={(rm.dx * 1.9).toFixed(1)} dy={(rm.dy * 1.8).toFixed(1)} result="sh2" />
            <feComposite in="SourceAlpha" in2="sh2" operator="out" result="rim2" />
            <feGaussianBlur in="rim2" stdDeviation="1.8" result="rim2Blur" />
            <feComposite in="rim2Blur" in2="SourceAlpha" operator="in" result="rim2Clip" />
            <feFlood floodColor="#ff681c" floodOpacity={(0.26 * rm.intensity).toFixed(2)} result="c2" />
            <feComposite in="c2" in2="rim2Clip" operator="in" result="warmBounce" />

            <feMerge>
              <feMergeNode in="SourceGraphic" />
              <feMergeNode in="warmBounce" />
              <feMergeNode in="warmEdge" />
            </feMerge>
          </filter>
        ))}

        {fires.length > 0 && (
          <>
            <filter id="heat-shimmer-disp" x="-10%" y="-10%" width="120%" height="120%">
              <feTurbulence type="fractalNoise" baseFrequency="0.028 0.085" numOctaves="2" seed={7} y="-100%" height="300%" result="noise" />
              <feOffset in="noise" dx={(Math.sin(tSec * 6.5) * 4.5).toFixed(1)} dy={(-((tSec * 115) % 160)).toFixed(1)} result="movedNoise" />
              <feDisplacementMap in="SourceGraphic" in2="movedNoise" scale="9" xChannelSelector="R" yChannelSelector="G" />
            </filter>
            <radialGradient id="shimmer-plume-grad" cx="50%" cy="55%" r="50%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="55%" stopColor="#ffffff" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </radialGradient>
            <mask id="heat-shimmer-mask">
              <rect x={-900} y={-900} width={2880} height={3720} fill="#000000" />
              {shimmerColumns.map(
                (col) =>
                  col && (
                    <ellipse
                      key={col.key}
                      cx={col.cx.toFixed(1)}
                      cy={col.cy.toFixed(1)}
                      rx={col.rx.toFixed(1)}
                      ry={col.ry.toFixed(1)}
                      fill="url(#shimmer-plume-grad)"
                    />
                  )
              )}
            </mask>
          </>
        )}
      </defs>

      {cam.whip.active && cam.whip.blurPx > 0.2 ? <g filter="url(#whip-pan-blur)">{stageContent}</g> : stageContent}
    </svg>
  );
};
