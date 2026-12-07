// Procedural flat-2D effects: multi-tongue wobbling cartoon fire with 3 nested layers + detached licks + blue base hotspots,
// parabolic flickering embers, streaking sparks, warm-to-neutral volumetric smoke, animated wave-band water,
// depth-layered weather (snow, rain + impact rings, dust/mist bands), ambient air/dust motes, and cloth/flag/hair wave helpers.
// 100% deterministic from (tSec, seed) — pure math delegated to fxMath2d.ts.
import React from "react";
import { flagGeometry, FLAG_COLORS } from "../engine/flag";
import { projectPoint, type Camera2D } from "./camera2d";
import {
  ambientMotes,
  clothFlutter,
  fire,
  hairSway,
  hash01,
  INK_2D,
  smoke,
  type FireSpec,
  type SmokePuff,
  type TongueLayer,
} from "./fxMath2d";

export { clothFlutter, fire, hairSway, hash01, INK_2D, smoke, ambientMotes };
export type { FireSpec, SmokePuff, TongueLayer };

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const fract = (x: number) => x - Math.floor(x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const flagWave = (w: number, h: number, t: number, wind = 1, segments = 14) => {
  const amp = h * 0.095 * clamp(Math.abs(wind), 0.35, 1.8);
  const dyAt = (xNorm: number) =>
    amp * xNorm * (Math.sin(xNorm * 5.2 - t * 5.6) + 0.35 * Math.sin(xNorm * 9.5 - t * 8.4));
  const f = flagGeometry(h);
  const scaleX = w / f.width;
  const bandPaths = f.bands.map((b) => {
    const topPts: string[] = [];
    const botPts: string[] = [];
    for (let i = 0; i <= segments; i++) {
      const xn = i / segments;
      const x = xn * w;
      const dy = dyAt(xn);
      topPts.push(`${x.toFixed(1)},${(b.y + dy).toFixed(1)}`);
      botPts.unshift(`${x.toFixed(1)},${(b.y + b.h + dy).toFixed(1)}`);
    }
    return { color: b.color, d: `M${topPts.join(" L")} L${botPts.join(" L")} Z` };
  });
  const outlinePtsTop: string[] = [];
  const outlinePtsBot: string[] = [];
  for (let i = 0; i <= segments; i++) {
    const xn = i / segments;
    const x = xn * w;
    const dy = dyAt(xn);
    outlinePtsTop.push(`${x.toFixed(1)},${dy.toFixed(1)}`);
    outlinePtsBot.unshift(`${x.toFixed(1)},${(h + dy).toFixed(1)}`);
  }
  const outlineD = `M${outlinePtsTop.join(" L")} L${outlinePtsBot.join(" L")} Z`;
  const chakraShiftY = dyAt(0.5);
  const chakraTiltDeg = ((dyAt(0.58) - dyAt(0.42)) / (0.16 * w)) * (180 / Math.PI) * 0.65;
  return {
    bandPaths,
    outlineD,
    chakra: {
      cx: f.chakra.cx * scaleX,
      cy: f.chakra.cy + chakraShiftY,
      r: f.chakra.r,
      rimWidth: f.chakra.rimWidth,
      hubR: f.chakra.hubR,
      spokes: f.chakra.spokes.map((s) => ({
        x1: s.x1 * scaleX,
        y1: s.y1 + chakraShiftY,
        x2: s.x2 * scaleX,
        y2: s.y2 + chakraShiftY,
      })),
      tiltDeg: chakraTiltDeg,
    },
    flagColors: FLAG_COLORS,
  };
};

// Heat shimmer never draws a grey/white haze; optical displacement happens via SVG feDisplacementMap in World2D.
export const HeatShimmer: React.FC<{ x: number; y: number; size: number; wind: number; seed: number; t: number }> = () => null;

export const Fire2D: React.FC<{
  x: number;
  y: number;
  size: number;
  wind?: number;
  seed?: number;
  t: number;
  particlesScale?: number;
  withShimmer?: boolean;
}> = ({ x, y, size, wind = 0.2, seed = 1, t, particlesScale = 1 }) => {
  const f = fire(size, wind, seed, t, particlesScale);
  const gradId = `fp_${Math.round(seed)}_${Math.round(size)}`;
  return (
    <g transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`}>
      <defs>
        <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffe885" stopOpacity="0.62" />
          <stop offset="38%" stopColor="#ff8924" stopOpacity="0.40" />
          <stop offset="76%" stopColor="#d13b14" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#b0280c" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Radial warm ground glow pool */}
      <ellipse cx={0} cy={size * 0.04} rx={f.poolOuter.rx.toFixed(1)} ry={f.poolOuter.ry.toFixed(1)} fill={`url(#${gradId})`} />
      {/* Outer dark-ink silhouette stroke pass (drawn behind all fills so internal seams stay seamless) */}
      <g fill="none" stroke="#26100d" strokeWidth={f.inkWidth} strokeLinejoin="round" strokeLinecap="round">
        {f.tongues.map((tg, i) => (
          <path key={`os${i}`} d={tg.outer} />
        ))}
        {f.detachedLicks.map((lk, i) => (
          <path key={`ls${i}`} d={lk.d} opacity={lk.opacity.toFixed(2)} />
        ))}
      </g>
      {/* Layer 1: Deep red-orange outer tongues + detached licks */}
      <g fill="#cf3314" stroke="none">
        {f.tongues.map((tg, i) => (
          <path key={`o${i}`} d={tg.outer} />
        ))}
        {f.detachedLicks.map((lk, i) => (
          <path key={`dl${i}`} d={lk.d} fill={lk.color} opacity={lk.opacity.toFixed(2)} />
        ))}
      </g>
      {/* Layer 2: Saturated orange mid tongues */}
      <g fill="#f5831b" stroke="none">
        {f.tongues.map((tg, i) => (
          <path key={`m${i}`} d={tg.mid} />
        ))}
      </g>
      {/* Layer 3: White-yellow hot core tongues */}
      <g fill="#fff19e" stroke="none">
        {f.tongues.map((tg, i) => (
          <path key={`c${i}`} d={tg.core} />
        ))}
      </g>
      {/* Shared inner white-hot fire heart at fuel bed */}
      <ellipse cx={0} cy={-size * 0.05} rx={size * 0.16} ry={size * 0.075} fill="#fff9d6" />
      {/* Very small blue-white ignition hotspots at base */}
      {f.hotspots.map((hs, i) => (
        <g key={`hs${i}`} opacity={hs.opacity.toFixed(2)}>
          <ellipse cx={hs.cx.toFixed(1)} cy={hs.cy.toFixed(1)} rx={(hs.rx * 1.5).toFixed(1)} ry={(hs.ry * 1.5).toFixed(1)} fill="#8be4ff" opacity="0.55" />
          <ellipse cx={hs.cx.toFixed(1)} cy={hs.cy.toFixed(1)} rx={hs.rx.toFixed(1)} ry={hs.ry.toFixed(1)} fill="#ffffff" />
        </g>
      ))}
      {/* Parabolic embers (>= 12) */}
      {f.embers.map((e, i) => (
        <circle key={`e${i}`} cx={e.x.toFixed(1)} cy={e.y.toFixed(1)} r={e.r.toFixed(1)} fill={e.color} opacity={e.opacity.toFixed(3)} />
      ))}
      {/* Streaking sparks */}
      {f.sparks.map((sp, i) => (
        <g key={`sp${i}`} opacity={sp.opacity.toFixed(3)} strokeLinecap="round">
          <line
            x1={sp.x1.toFixed(1)}
            y1={sp.y1.toFixed(1)}
            x2={sp.x2.toFixed(1)}
            y2={sp.y2.toFixed(1)}
            stroke="#ff9624"
            strokeWidth={Math.max(3.2, size * 0.055)}
            opacity="0.55"
          />
          <line
            x1={sp.x1.toFixed(1)}
            y1={sp.y1.toFixed(1)}
            x2={sp.x2.toFixed(1)}
            y2={sp.y2.toFixed(1)}
            stroke="#fffbe0"
            strokeWidth={Math.max(1.6, size * 0.026)}
          />
        </g>
      ))}
    </g>
  );
};

export const Smoke2D: React.FC<{
  x: number;
  y: number;
  size: number;
  wind?: number;
  seed?: number;
  t: number;
  particlesScale?: number;
  dark?: boolean;
}> = ({ x, y, size, wind = 0.35, seed = 1, t, particlesScale = 1, dark = false }) => {
  const puffs = smoke(size, wind, seed, t, particlesScale, dark);
  const blurId = `smk_${Math.round(seed)}_${dark ? "d" : "l"}`;
  const blurStd = clamp(size * 0.065, 3.5, 9);
  return (
    <g transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)})`} stroke="none">
      <defs>
        <filter id={blurId} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation={blurStd.toFixed(1)} />
        </filter>
      </defs>
      <g filter={`url(#${blurId})`}>
        {puffs.map((p, i) => (
          <g key={i} fill={p.fill} opacity={p.opacity.toFixed(3)}>
            {p.blobs.map((b, j) => (
              <ellipse key={j} cx={b.cx.toFixed(1)} cy={b.cy.toFixed(1)} rx={b.rx.toFixed(1)} ry={b.ry.toFixed(1)} />
            ))}
          </g>
        ))}
      </g>
    </g>
  );
};

// ---------------------------------------------------------------- wet specular & rain impact rings
export const WetSpecularStreak: React.FC<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width?: number;
  opacity?: number;
}> = ({ x1, y1, x2, y2, width = 5, opacity = 0.58 }) => (
  <line
    x1={x1.toFixed(1)}
    y1={y1.toFixed(1)}
    x2={x2.toFixed(1)}
    y2={y2.toFixed(1)}
    stroke="#f0f8ff"
    strokeWidth={width}
    strokeLinecap="round"
    opacity={opacity.toFixed(2)}
  />
);

export const RainImpacts2D: React.FC<{
  cam: Camera2D;
  tSec: number;
  particlesScale: number;
  seed?: number;
  waterOnly?: boolean;
  zMin?: number;
  zMax?: number;
}> = ({ cam, tSec, particlesScale, seed = 1, zMin = -14, zMax = 3.5 }) => {
  const count = clamp(Math.round(20 * Math.max(0.6, particlesScale)), 10, 26);
  return (
    <g fill="none">
      {Array.from({ length: count }, (_, i) => {
        const cyc = fract(tSec * (1.8 + 0.9 * hash01(seed, 400 + i)) + hash01(seed, 430 + i));
        const rx = cam.camX + (hash01(seed, 460 + i) - 0.5) * 11;
        const rz = lerp(zMin, zMax, hash01(seed, 490 + i));
        const p = projectPoint(rx, 0, rz, cam);
        if (!p.visible) return null;
        const radX = (14 + cyc * 44) * p.scale;
        const radY = radX * 0.24;
        const op = (1 - cyc) * 0.65;
        return (
          <g key={i} opacity={op.toFixed(2)}>
            <ellipse
              cx={p.sx.toFixed(1)}
              cy={p.sy.toFixed(1)}
              rx={radX.toFixed(1)}
              ry={radY.toFixed(1)}
              stroke="#e4f3ff"
              strokeWidth={Math.max(1.4, 3.2 * p.scale * (1 - cyc * 0.5))}
            />
            {cyc < 0.25 && (
              <line
                x1={p.sx.toFixed(1)}
                y1={p.sy.toFixed(1)}
                x2={p.sx.toFixed(1)}
                y2={(p.sy - 18 * p.scale * (1 - cyc * 3)).toFixed(1)}
                stroke="#f2f9ff"
                strokeWidth={Math.max(1.5, 2.5 * p.scale)}
                strokeLinecap="round"
              />
            )}
          </g>
        );
      })}
    </g>
  );
};

// ---------------------------------------------------------------- water
export type WaterOptions = {
  x0?: number;
  width?: number;
  yTop: number;
  height: number;
  colors: [string, string, string, string];
  foamColor?: string;
  glintColor?: string;
  glintAxisX?: number;
  seed?: number;
  t: number;
  particlesScale?: number;
  sinkingWake?: { cx: number; cy: number; width: number; progress: number } | null;
  rainImpacts?: boolean;
};

const waveBandPath = (x0: number, width: number, yBase: number, yBot: number, amp: number, freq: number, phase: number, steps = 56): string => {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const xn = i / steps;
    const x = x0 + xn * width;
    const y = yBase + amp * Math.sin(xn * freq * Math.PI * 2 + phase) + amp * 0.35 * Math.cos(xn * freq * 2.1 * Math.PI * 2 - phase * 1.3);
    pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  pts.push(`L${(x0 + width).toFixed(1)},${yBot.toFixed(1)}`);
  pts.push(`L${x0.toFixed(1)},${yBot.toFixed(1)} Z`);
  return pts.join(" ");
};

const waveCrestPolyline = (x0: number, width: number, yBase: number, amp: number, freq: number, phase: number, steps = 56): string => {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const xn = i / steps;
    const x = x0 + xn * width;
    const y = yBase + amp * Math.sin(xn * freq * Math.PI * 2 + phase) + amp * 0.35 * Math.cos(xn * freq * 2.1 * Math.PI * 2 - phase * 1.3);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(" ");
};

export const Water2D: React.FC<WaterOptions> = ({
  x0 = -700,
  width = 2480,
  yTop,
  height,
  colors,
  foamColor = "#d9effc",
  glintColor,
  glintAxisX = 540,
  seed = 1,
  t,
  particlesScale = 1,
  sinkingWake = null,
  rainImpacts = false,
}) => {
  const yBot = yTop + height;
  const bandFracs = [0.0, 0.18, 0.42, 0.7];
  const glintCount = glintColor ? Math.max(6, Math.round(18 * particlesScale)) : 0;

  return (
    <g>
      <rect x={x0} y={yTop} width={width} height={height} fill={colors[0]} />
      {bandFracs.slice(1).map((frac, idx) => {
        const bIdx = idx + 1;
        const yb = yTop + height * frac;
        const amp = 6 + bIdx * 4.5;
        const freq = 3.5 + bIdx * 0.8;
        const speed = (0.85 + bIdx * 0.5) * (bIdx % 2 === 0 ? 1 : -1);
        const phase = t * speed + seed * 0.9 + bIdx * 1.4;
        const d = waveBandPath(x0, width, yb, yBot, amp, freq, phase);
        const crestPts = waveCrestPolyline(x0, width, yb, amp, freq, phase);
        return (
          <g key={bIdx}>
            <path d={d} fill={colors[bIdx]} />
            <polyline
              points={crestPts}
              fill="none"
              stroke={foamColor}
              strokeWidth={1.6 + bIdx * 0.55}
              strokeLinecap="round"
              opacity={0.42}
            />
          </g>
        );
      })}
      <line x1={x0} y1={yTop} x2={x0 + width} y2={yTop} stroke={INK_2D} strokeWidth={3} opacity={0.72} />
      {glintColor &&
        Array.from({ length: glintCount }, (_, i) => {
          const frac = (i + 0.5) / glintCount;
          const gy = yTop + 14 + frac * (height * 0.78);
          const spread = 24 + frac * 170;
          const gx = glintAxisX + (hash01(seed, 300 + i) - 0.5) * spread + Math.sin(t * 2.4 + i * 1.7) * (8 + frac * 18);
          const gw = (18 + frac * 48) * (0.65 + 0.35 * Math.sin(t * 3.8 + i * 2.5));
          const gh = 3 + frac * 5.5;
          const op = (0.38 + 0.45 * Math.sin(t * 3.1 + i * 2.1)) * (1 - frac * 0.25);
          return <ellipse key={`gl${i}`} cx={gx.toFixed(1)} cy={gy.toFixed(1)} rx={Math.max(4, gw).toFixed(1)} ry={gh.toFixed(1)} fill={glintColor} opacity={clamp(op, 0.15, 0.9).toFixed(2)} />;
        })}
      {rainImpacts &&
        Array.from({ length: 14 }, (_, i) => {
          const cyc = fract(t * (1.7 + 0.8 * hash01(seed, 510 + i)) + hash01(seed, 530 + i));
          const frac = 0.08 + 0.86 * hash01(seed, 550 + i);
          const ry = yTop + frac * height;
          const rx = -100 + 1280 * hash01(seed, 570 + i);
          const radX = (10 + cyc * 32) * (0.35 + 0.75 * frac);
          const radY = radX * 0.25;
          return (
            <ellipse
              key={`wr${i}`}
              cx={rx.toFixed(1)}
              cy={ry.toFixed(1)}
              rx={radX.toFixed(1)}
              ry={radY.toFixed(1)}
              fill="none"
              stroke={foamColor}
              strokeWidth={Math.max(1.2, 2.8 * (1 - cyc))}
              opacity={((1 - cyc) * 0.72).toFixed(2)}
            />
          );
        })}
      {sinkingWake && (
        <g transform={`translate(${sinkingWake.cx.toFixed(1)}, ${sinkingWake.cy.toFixed(1)})`}>
          {[0, 1, 2, 3].map((k) => {
            const p = fract(t * 0.65 + k * 0.25);
            const rx = sinkingWake.width * (0.36 + p * 0.52);
            const ry = 8 + p * 22;
            return (
              <ellipse
                key={k}
                cx={0}
                cy={p * 12}
                rx={rx.toFixed(1)}
                ry={ry.toFixed(1)}
                fill="none"
                stroke={foamColor}
                strokeWidth={Math.max(2, 5.5 * (1 - p))}
                opacity={((1 - p) * 0.85).toFixed(2)}
              />
            );
          })}
          {Array.from({ length: 9 }, (_, j) => {
            const bx = ((j - 4) / 4.5) * sinkingWake.width * 0.48 + Math.sin(t * 5 + j) * 8;
            const by = -6 - Math.abs(Math.sin(t * 4.5 + j * 1.8)) * (10 + sinkingWake.progress * 14);
            const br = 5 + (j % 3) * 3;
            return <circle key={`sb${j}`} cx={bx.toFixed(1)} cy={by.toFixed(1)} r={br} fill={foamColor} stroke={INK_2D} strokeWidth={2.5} />;
          })}
        </g>
      )}
    </g>
  );
};

// ---------------------------------------------------------------- ambient dust motes (every scene stays alive)
export const AmbientMotes2D: React.FC<{
  tSec: number;
  seed?: number;
  tint?: string;
  count?: number;
}> = ({ tSec, seed = 1, tint = "#fff4d8", count = 18 }) => {
  const motes = ambientMotes(tSec, seed, count);
  return (
    <g stroke="none" pointerEvents="none">
      {motes.map((m, i) => (
        <circle key={`mt_${i}`} cx={m.x.toFixed(1)} cy={m.y.toFixed(1)} r={m.r.toFixed(1)} fill={tint} opacity={m.opacity.toFixed(2)} />
      ))}
    </g>
  );
};

// ---------------------------------------------------------------- depth-parallax weather & layered dust/mist bands
export const Weather2D: React.FC<{
  kind: string;
  tSec: number;
  particlesScale: number;
  mistColor?: string;
  horizonY?: number;
  camParallaxX?: number;
}> = ({ kind, tSec, particlesScale, mistColor = "#dde6ef", horizonY = 740, camParallaxX = 0 }) => {
  if (kind === "clear") return null;

  if (kind === "mist") {
    const bands = [
      { dy: -15, h: 36, spd: 24, op: 0.11 },
      { dy: 95, h: 68, spd: -18, op: 0.15 },
      { dy: 255, h: 110, spd: 28, op: 0.19 },
      { dy: 470, h: 158, spd: -24, op: 0.22 },
    ];
    return (
      <g stroke="none">
        <defs>
          <filter id="mist-blur" x="-10%" y="-30%" width="120%" height="160%">
            <feGaussianBlur stdDeviation="12" />
          </filter>
        </defs>
        <g filter="url(#mist-blur)">
          {bands.map((b, i) => {
            const drift = Math.sin(tSec * 0.45 + i * 1.9) * 160 + camParallaxX * (0.25 + i * 0.28);
            const y = horizonY + b.dy;
            return (
              <g key={i} opacity={b.op}>
                <rect x={-400} y={y - b.h * 0.4} width={1880} height={b.h * 0.8} rx={b.h * 0.4} fill={mistColor} />
                <ellipse cx={540 + drift} cy={y} rx={860} ry={b.h * 0.45} fill={mistColor} />
              </g>
            );
          })}
        </g>
      </g>
    );
  }

  // Far (0.45x), Mid (1.0x), Near (1.35x) parallax weather layers
  const layers = [
    { name: "far", depthScale: 0.45, countBase: kind === "rain" ? 42 : 30, speedMul: 0.65, opacity: 0.52 },
    { name: "mid", depthScale: 0.88, countBase: kind === "rain" ? 36 : 26, speedMul: 1.0, opacity: 0.78 },
    { name: "near", depthScale: 1.35, countBase: kind === "rain" ? 24 : 18, speedMul: 1.48, opacity: 0.9 },
  ];

  const W = 1280;
  const H = 2120;

  return (
    <g>
      {kind === "dust" && (
        <g stroke="none">
          <defs>
            <filter id="dust-band-blur" x="-10%" y="-40%" width="120%" height="180%">
              <feGaussianBlur stdDeviation="10" />
            </filter>
          </defs>
          <g filter="url(#dust-band-blur)">
            {[
              { dy: -10, h: 24, spd: 32, op: 0.09, col: "#e6cfa4" },
              { dy: 85, h: 46, spd: 48, op: 0.14, col: "#dfb984" },
              { dy: 235, h: 78, spd: 72, op: 0.19, col: "#d6ab72" },
              { dy: 450, h: 118, spd: 105, op: 0.24, col: "#c99a62" },
            ].map((b, i) => {
              const cx = (((540 + tSec * b.spd + i * 290) % 1800) + 1800) % 1800 - 360;
              return (
                <g key={`db${i}`} opacity={b.op}>
                  <rect x={-400} y={horizonY + b.dy - b.h * 0.35} width={1880} height={b.h * 0.7} fill={b.col} />
                  <ellipse cx={cx.toFixed(1)} cy={horizonY + b.dy} rx={680} ry={b.h * 0.52} fill={b.col} />
                </g>
              );
            })}
          </g>
        </g>
      )}
      {layers.map((layer, li) => {
        const n = Math.max(6, Math.round(layer.countBase * particlesScale));
        const pShiftX = camParallaxX * layer.depthScale;
        return (
          <g key={layer.name} opacity={layer.opacity}>
            {Array.from({ length: n }, (_, i) => {
              const sx = hash01(17 + li * 97, i * 3 + 1);
              const sy = hash01(17 + li * 97, i * 3 + 2);
              const sv = hash01(17 + li * 97, i * 3 + 3);
              if (kind === "snow") {
                const fall = (125 + sv * 70) * layer.speedMul;
                const y = (((sy * H + tSec * fall) % H) + H) % H - 100;
                const x = (((sx * W + pShiftX + Math.sin(tSec * 1.5 + i * 2.1 + li) * 38 * layer.depthScale + tSec * 28 * layer.depthScale) % W) + W) % W - 100;
                const r = (3.4 + sv * 3.8) * layer.depthScale;
                return (
                  <g key={i}>
                    <circle cx={x.toFixed(1)} cy={y.toFixed(1)} r={(r * 1.45).toFixed(1)} fill="#d8e9fa" opacity={0.38} />
                    <circle cx={x.toFixed(1)} cy={y.toFixed(1)} r={r.toFixed(1)} fill="#f8fbff" />
                  </g>
                );
              }
              if (kind === "rain") {
                const fall = (960 + sv * 280) * layer.speedMul;
                const y = (((sy * H + tSec * fall) % H) + H) % H - 100;
                const x = (((sx * W + pShiftX - y * 0.14) % W) + W) % W - 100;
                const len = (28 + sv * 18) * layer.depthScale;
                return (
                  <line
                    key={i}
                    x1={x.toFixed(1)}
                    y1={y.toFixed(1)}
                    x2={(x - len * 0.18).toFixed(1)}
                    y2={(y + len).toFixed(1)}
                    stroke="#cfe3f5"
                    strokeWidth={(2.2 * layer.depthScale).toFixed(1)}
                    strokeLinecap="round"
                  />
                );
              }
              // dust particles
              const drift = (145 + sv * 115) * layer.speedMul;
              const x = (((sx * W + pShiftX + tSec * drift) % W) + W) % W - 100;
              const y = horizonY - 40 + sy * 1180 + Math.sin(tSec * 1.8 + i * 1.7) * 22 * layer.depthScale;
              const rx = (10 + sv * 22) * layer.depthScale;
              const ry = (3 + sv * 3.5) * layer.depthScale;
              return <ellipse key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} rx={rx.toFixed(1)} ry={ry.toFixed(1)} fill="#d9b98a" opacity={0.42} />;
            })}
          </g>
        );
      })}
    </g>
  );
};
