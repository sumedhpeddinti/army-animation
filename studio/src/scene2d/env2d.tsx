// Layered flat-2D vector environments (13 existing + 4 new 2D-only kinds).
// Each set provides: Backdrop (smooth sky gradient, celestial body, atmospheric-faded ridges, perspective ground/water),
// StageDrawables (depth-sorted set pieces with contact shadows, snow/wet materials, and atmospheric fade),
// and blurred dark Foreground silhouette framing.
import React from "react";
import type { EnvParams } from "../plan";
import { rng } from "../engine/geo";
import { mix, shade } from "../engine/toon";
import { SKY, type TimeOfDay } from "../scene/environments";
import { projectPoint, STAGE, toScreen, type Camera2D } from "./camera2d";
import { clothFlutter, Fire2D, hairSway, INK_2D, RainImpacts2D, Smoke2D, Water2D, WetSpecularStreak } from "./fx2d";
import { PROP_FOOTPRINT_M, Prop2D } from "./props2d";
import { computeContactShadow, sunDirectionForEnv, type ContactShadowSpec } from "./shadows2d";

const M = STAGE.ppm;
const INK = INK_2D;

export const INTERIOR_2D = new Set(["command_room", "tent_interior"]);

export type EnvDrawable = {
  key: string;
  z: number;
  isFireSource?: boolean;
  render: (cam: Camera2D) => React.ReactNode;
};

/** Soft radial-gradient contact shadow ellipse (supports world-space ContactShadowSpec with sun offset, depth blur & snow blue-grey). */
export const ContactShadow2D: React.FC<{
  spec?: ContactShadowSpec | null;
  rx?: number;
  ry?: number;
  opacity?: number;
  cx?: number;
  cy?: number;
  gradId?: string;
  snow?: boolean;
}> = ({ spec, rx = 40, ry = 10, opacity = 0.42, cx = 0, cy = 2, gradId, snow = false }) => {
  if (spec) {
    const gId = gradId ?? (spec.isSnowShadow ? "snow-contact-grad" : "soft-contact-grad");
    const blurF = spec.blurPx > 5.4 ? "url(#shadow-blur-far)" : spec.blurPx > 3.2 ? "url(#shadow-blur-mid)" : undefined;
    return (
      <ellipse
        cx={spec.cx.toFixed(1)}
        cy={spec.cy.toFixed(1)}
        rx={Math.max(4, spec.rx).toFixed(1)}
        ry={Math.max(2, spec.ry).toFixed(1)}
        fill={`url(#${gId})`}
        opacity={spec.opacity.toFixed(2)}
        filter={blurF}
      />
    );
  }
  const gId = gradId ?? (snow ? "snow-contact-grad" : "soft-contact-grad");
  return (
    <ellipse
      cx={cx.toFixed(1)}
      cy={cy.toFixed(1)}
      rx={Math.max(4, rx).toFixed(1)}
      ry={Math.max(2, ry).toFixed(1)}
      fill={`url(#${gId})`}
      opacity={opacity.toFixed(2)}
    />
  );
};

const ridgePath = (seed: number, x0: number, width: number, baseY: number, maxH: number, peaks: number, jagged = true): string => {
  const r = rng(seed);
  const steps = peaks * 4;
  const pts: string[] = [`M ${x0},${baseY}`];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + t * width;
    const env = 0.45 + 0.55 * Math.sin(t * Math.PI);
    const h =
      maxH *
      env *
      (jagged
        ? i % 4 === 2
          ? 0.65 + 0.35 * r()
          : i % 2
            ? 0.3 + 0.3 * r()
            : 0.1 + 0.25 * r()
        : 0.35 + 0.5 * Math.sin(t * peaks * Math.PI) * 0.5 + 0.25 * r());
    pts.push(`L ${x.toFixed(1)},${(baseY - h).toFixed(1)}`);
  }
  pts.push(`L ${x0 + width},${baseY} Z`);
  return pts.join(" ");
};

const snowCapPaths = (
  seed: number,
  x0: number,
  width: number,
  baseY: number,
  maxH: number,
  peaks: number,
  snowFrac = 0.56
): { lit: string; shadow: string } => {
  const r = rng(seed);
  const steps = peaks * 4;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + t * width;
    const env = 0.45 + 0.55 * Math.sin(t * Math.PI);
    const h = maxH * env * (i % 4 === 2 ? 0.65 + 0.35 * r() : i % 2 ? 0.3 + 0.3 * r() : 0.1 + 0.25 * r());
    xs.push(x);
    ys.push(baseY - h);
  }
  const thresh = baseY - maxH * snowFrac;
  const litPaths: string[] = [];
  const shadowPaths: string[] = [];
  let inCap = false;
  let capPts: [number, number][] = [];
  const crossX = (i0: number, i1: number) => {
    const dy = ys[i1] - ys[i0];
    const f = Math.abs(dy) < 1e-6 ? 0.5 : (thresh - ys[i0]) / dy;
    return xs[i0] + (xs[i1] - xs[i0]) * f;
  };
  const emitCap = (pts: [number, number][]) => {
    litPaths.push(`M ${pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" L ")} Z`);
    // Find peak (min y) and shade its right/shadow slope cool blue
    let pkIdx = 0;
    for (let j = 1; j < pts.length; j++) if (pts[j][1] < pts[pkIdx][1]) pkIdx = j;
    const rightSlice = pts.slice(pkIdx);
    if (rightSlice.length >= 2) {
      const baseMidX = pts[pkIdx][0] + 4;
      const baseMidY = pts[pts.length - 1][1];
      shadowPaths.push(
        `M ${pts[pkIdx][0].toFixed(1)},${pts[pkIdx][1].toFixed(1)} L ${rightSlice
          .slice(1)
          .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
          .join(" L ")} L ${baseMidX.toFixed(1)},${baseMidY.toFixed(1)} Z`
      );
    }
  };
  for (let i = 0; i < xs.length; i++) {
    if (ys[i] < thresh) {
      if (!inCap) {
        inCap = true;
        capPts = [[i > 0 ? crossX(i - 1, i) : xs[i], thresh]];
      }
      capPts.push([xs[i], ys[i]]);
    } else if (inCap) {
      capPts.push([crossX(i - 1, i), thresh]);
      emitCap(capPts);
      inCap = false;
    }
  }
  if (inCap && capPts.length > 1) {
    capPts.push([xs[xs.length - 1], thresh]);
    emitCap(capPts);
  }
  return { lit: litPaths.join(" "), shadow: shadowPaths.join(" ") };
};

export const skyPaletteFor = (tod: TimeOfDay, kind: string) => {
  let top = SKY[tod].top;
  let mid = mix(SKY[tod].top, SKY[tod].horizon, 0.52);
  let low = SKY[tod].horizon;

  if (kind === "burning_structure") {
    top = tod === "night" ? "#16111a" : "#2f2023";
    mid = "#693226";
    low = "#b3582c";
  } else if (kind === "battlefield" && tod !== "night") {
    top = mix(top, "#4c4945", 0.45);
    mid = mix(mid, "#6c665c", 0.45);
    low = mix(low, "#968b78", 0.42);
  } else if (kind === "open_sea" && tod === "night") {
    top = "#070e22";
    mid = "#132146";
    low = "#233969";
  }
  return { top, mid, low };
};

const SkyBands: React.FC<{ tod: TimeOfDay; horizonY: number; tSec: number; seed: number; kind: string; parallaxX: number; idPrefix?: string }> = ({
  tod,
  horizonY,
  tSec,
  seed,
  kind,
  parallaxX,
  idPrefix = "",
}) => {
  const { top, mid, low } = skyPaletteFor(tod, kind);
  const r = rng(seed + 19);
  const gradId = `${idPrefix}sky_${kind}_${tod}`;

  return (
    <g>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={top} />
          <stop offset="56%" stopColor={mid} />
          <stop offset="100%" stopColor={low} />
        </linearGradient>
      </defs>
      <rect x={-1600} y={-1600} width={4280} height={horizonY + 2100} fill={`url(#${gradId})`} />

      {/* Stars at night / open_sea night */}
      {(tod === "night" || kind === "open_sea") && (
        <g>
          {Array.from({ length: 28 }, (_, i) => {
            const sx = -180 + r() * 1440 + parallaxX * 0.08;
            const sy = 50 + r() * Math.max(220, horizonY - 220);
            const tw = 0.45 + 0.55 * Math.sin(tSec * (1.8 + (i % 4) * 0.5) + i * 2.3);
            const rad = 2 + (i % 3) * 1.4;
            return <circle key={i} cx={sx.toFixed(1)} cy={sy.toFixed(1)} r={rad} fill="#f7f2dc" opacity={tw.toFixed(2)} />;
          })}
          <g transform={`translate(${(770 + parallaxX * 0.1).toFixed(1)}, ${Math.max(220, horizonY - 460).toFixed(1)})`}>
            <circle cx={0} cy={0} r={86} fill="#f4edd2" opacity={0.14} />
            <circle cx={0} cy={0} r={60} fill="#f7f1d8" opacity={0.22} />
            <circle cx={0} cy={0} r={44} fill="#faf5df" stroke={INK} strokeWidth={4} />
          </g>
        </g>
      )}

      {/* Sun disc for dawn / golden */}
      {(tod === "dawn" || tod === "golden") && kind !== "burning_structure" && (
        <g transform={`translate(${(tod === "dawn" ? 780 : 210 + parallaxX * 0.12).toFixed(1)}, ${Math.max(200, horizonY - 310).toFixed(1)})`}>
          <circle cx={0} cy={0} r={115} fill="#ffe49e" opacity={0.18} />
          <circle cx={0} cy={0} r={74} fill="#ffdc82" opacity={0.3} />
          <circle cx={0} cy={0} r={46} fill="#fff0b8" stroke={INK} strokeWidth={4} />
        </g>
      )}

      {/* Drifting cartoon clouds */}
      {kind !== "open_sea" && (
        <g opacity={tod === "night" ? 0.25 : tod === "overcast" ? 0.65 : 0.78}>
          {[0, 1, 2].map((i) => {
            const cx = (((i * 420 + tSec * (8 + i * 3) + parallaxX * 0.18) % 1600) + 1600) % 1600 - 260;
            const cy = 190 + i * 115;
            const s = 0.75 + (i % 2) * 0.28;
            const col = tod === "golden" ? "#ffe3b8" : tod === "dawn" ? "#f5d7c4" : tod === "overcast" ? "#b8c0c8" : "#f4f7fa";
            return (
              <g key={i} transform={`translate(${cx.toFixed(1)}, ${cy}) scale(${s})`} fill={col} stroke={mix(INK, low, 0.35)} strokeWidth={3.5}>
                <path d="M -95 22 Q -115 -14 -72 -22 Q -54 -62 -8 -48 Q 34 -72 64 -34 Q 108 -30 100 12 Q 104 28 78 28 L -78 28 Q -102 28 -95 22 Z" />
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
};

// Reusable 2D pine, broad trees, rocks, and huts centered at (0, 0) base
const PineTree2D: React.FC<{ col: string; tSec: number; seed: number; snow?: boolean; wet?: boolean; scale?: number }> = ({
  col,
  tSec,
  seed,
  snow = false,
  wet = false,
  scale = 1,
}) => {
  const sway = hairSway(tSec, seed, 2.4);
  return (
    <g transform={`scale(${scale})`}>
      <rect x={-0.1 * M} y={-0.65 * M} width={0.2 * M} height={0.65 * M} fill="#5a3e2b" stroke={INK} strokeWidth={6} />
      <g transform={`rotate(${sway.toFixed(2)}, 0, ${-0.5 * M})`}>
        <polygon points={`${-0.85 * M},${-0.55 * M} 0,${-2.1 * M} ${0.85 * M},${-0.55 * M}`} fill={col} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
        <polygon points={`${-0.65 * M},${-1.25 * M} 0,${-2.65 * M} ${0.65 * M},${-1.25 * M}`} fill={shade(col, 1.08)} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
        {snow && (
          <g>
            {/* Lower tier snow rim + blue shadow side */}
            <polygon points={`${-0.68 * M},${-0.82 * M} ${-0.25 * M},${-1.38 * M} ${0.25 * M},${-1.38 * M} ${0.68 * M},${-0.82 * M} 0,${-0.96 * M}`} fill="#eff5fc" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
            <polygon points={`0,${-1.38 * M} ${0.25 * M},${-1.38 * M} ${0.68 * M},${-0.82 * M} 0,${-0.96 * M}`} fill="#c6daef" />
            {/* Upper crown snow cap + blue shadow side */}
            <polygon points={`${-0.38 * M},${-1.84 * M} 0,${-2.65 * M} 0,${-2.04 * M}`} fill="#f4f8fe" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
            <polygon points={`0,${-2.65 * M} ${0.38 * M},${-1.84 * M} 0,${-2.04 * M}`} fill="#c6daef" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
          </g>
        )}
        {wet && <WetSpecularStreak x1={-0.52 * M} y1={-1.45 * M} x2={-0.08 * M} y2={-2.45 * M} width={5} />}
      </g>
    </g>
  );
};

const BroadTree2D: React.FC<{ col: string; tSec: number; seed: number; snow?: boolean; wet?: boolean; scale?: number }> = ({
  col,
  tSec,
  seed,
  snow = false,
  wet = false,
  scale = 1,
}) => {
  const sway = hairSway(tSec, seed, 2.0);
  return (
    <g transform={`scale(${scale})`}>
      <rect x={-0.12 * M} y={-1.15 * M} width={0.24 * M} height={1.15 * M} fill="#6b4a32" stroke={INK} strokeWidth={6} />
      <g transform={`rotate(${sway.toFixed(2)}, 0, ${-1.0 * M})`}>
        <circle cx={-0.42 * M} cy={-1.45 * M} r={0.56 * M} fill={shade(col, 0.9)} stroke={INK} strokeWidth={6} />
        <circle cx={0.44 * M} cy={-1.42 * M} r={0.54 * M} fill={shade(col, 0.95)} stroke={INK} strokeWidth={6} />
        <circle cx={0} cy={-1.78 * M} r={0.68 * M} fill={col} stroke={INK} strokeWidth={6} />
        {snow && (
          <path d={`M ${-0.58 * M} ${-2.0 * M} Q 0 ${-2.55 * M} ${0.58 * M} ${-2.0 * M} Q ${0.25 * M} ${-1.85 * M} 0 ${-1.95 * M} Q ${-0.25 * M} ${-1.85 * M} ${-0.58 * M} ${-2.0 * M} Z`} fill="#eff6fd" stroke={INK} strokeWidth={4} />
        )}
        {wet && <WetSpecularStreak x1={-0.44 * M} y1={-2.18 * M} x2={0.05 * M} y2={-2.38 * M} width={5} />}
      </g>
    </g>
  );
};

const Rock2D: React.FC<{ col: string; snow?: boolean; wet?: boolean; scale?: number }> = ({ col, snow = false, wet = false, scale = 1 }) => (
  <g transform={`scale(${scale})`}>
    <polygon
      points={`${-0.55 * M},0 ${-0.42 * M},${-0.42 * M} ${0.08 * M},${-0.52 * M} ${0.52 * M},${-0.28 * M} ${0.58 * M},0`}
      fill={col}
      stroke={INK}
      strokeWidth={6}
      strokeLinejoin="round"
    />
    {/* Shaded right facet (cool blue shadow when snowy) */}
    <polygon
      points={`${0.08 * M},${-0.52 * M} ${0.52 * M},${-0.28 * M} ${0.58 * M},0 ${0.06 * M},0`}
      fill={snow ? "#6e829e" : shade(col, 0.78)}
      opacity={0.45}
    />
    {snow && (
      <g>
        <path
          d={`M ${-0.44 * M} ${-0.38 * M} L ${0.08 * M} ${-0.52 * M} L ${0.48 * M} ${-0.28 * M} Q ${0.22 * M} ${-0.22 * M} ${0.06 * M} ${-0.31 * M} Q ${-0.18 * M} ${-0.26 * M} ${-0.44 * M} ${-0.38 * M} Z`}
          fill="#f2f7fd"
          stroke={INK}
          strokeWidth={4}
          strokeLinejoin="round"
        />
        <path
          d={`M ${0.08 * M} ${-0.52 * M} L ${0.48 * M} ${-0.28 * M} Q ${0.24 * M} ${-0.22 * M} ${0.06 * M} ${-0.31 * M} Z`}
          fill="#c4d9ef"
        />
      </g>
    )}
    {wet && <WetSpecularStreak x1={-0.34 * M} y1={-0.39 * M} x2={0.14 * M} y2={-0.46 * M} width={5} />}
  </g>
);

const Hut2D: React.FC<{ wall: string; roof: string; snow?: boolean; wet?: boolean; scale?: number }> = ({
  wall,
  roof,
  snow = false,
  wet = false,
  scale = 1,
}) => (
  <g transform={`scale(${scale})`}>
    <rect x={-1.15 * M} y={-1.55 * M} width={2.3 * M} height={1.55 * M} fill={wall} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
    <polygon points={`${-1.45 * M},${-1.5 * M} 0,${-2.65 * M} ${1.45 * M},${-1.5 * M}`} fill={roof} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
    {snow && (
      <g>
        <polygon points={`${-1.45 * M},${-1.5 * M} 0,${-2.65 * M} 0,${-2.25 * M} ${-1.15 * M},${-1.35 * M}`} fill="#f2f7fd" stroke={INK} strokeWidth={4} />
        <polygon points={`0,${-2.65 * M} ${1.45 * M},${-1.5 * M} ${1.15 * M},${-1.35 * M} 0,${-2.25 * M}`} fill="#c6dbee" stroke={INK} strokeWidth={4} />
      </g>
    )}
    {wet && <WetSpecularStreak x1={-1.1 * M} y1={-1.72 * M} x2={-0.15 * M} y2={-2.46 * M} width={6} />}
    <rect x={-0.28 * M} y={-0.95 * M} width={0.56 * M} height={0.95 * M} fill="#3a2a1e" stroke={INK} strokeWidth={5} />
    <rect x={0.48 * M} y={-1.15 * M} width={0.42 * M} height={0.42 * M} fill="#2f3b47" stroke={INK} strokeWidth={4} />
  </g>
);

/** Deterministic scatter outside center actor stage */
const scatterPos = (seed: number, n: number, xr: number, z0: number, z1: number, clearX = 4.2, clearZ = 5) => {
  const r = rng(seed);
  const out: [number, number, number][] = [];
  for (let i = 0; out.length < n && i < n * 6; i++) {
    const x = (r() - 0.5) * 2 * xr;
    const z = z0 + (z1 - z0) * r();
    const s = r();
    if (Math.abs(x) < clearX && z > -clearZ) continue;
    out.push([x, z, s]);
  }
  return out;
};

// ---------------------------------------------------------------- SCREEN-SPACE SKY, RIDGES, GROUND BASE & WATER
export const EnvSkyAndGround2D: React.FC<{
  env: EnvParams;
  tod: TimeOfDay;
  weather?: string;
  cam: Camera2D;
  tSec: number;
  particlesScale: number;
  sinkingWake?: { cx: number; cy: number; width: number; progress: number } | null;
  idPrefix?: string;
}> = ({ env, tod, weather = "clear", cam, tSec, particlesScale, sinkingWake = null, idPrefix = "" }) => {
  const kind = env.kind;
  if (INTERIOR_2D.has(kind)) return null;

  const seed = env.seed ?? 1;
  const hy = toScreen(STAGE.width / 2, cam.horizonY, cam).y;
  const px = cam.parallaxX * Math.min(1, cam.zoom) + cam.tx * 0.35;
  const xSpan0 = -900;
  const xSpanW = 2880;
  const { low: skyHaze } = skyPaletteFor(tod, kind);
  const rainOn = weather === "rain";

  const defaultGround: Record<string, string> = {
    himalaya_snow: "#e6eef6",
    tent_camp: "#b5a77c",
    tent_camp_snow: "#e6eef6",
    coast: "#dfd0a6",
    forest: "#5b7843",
    desert: "#e2c189",
    village: "#93a95a",
    city: "#76736d",
    airfield: "#97a676",
    parade_ground: "#b9a98a",
    memorial: "#a7b08a",
    open_sea: "#132d4c",
    battlefield: "#6b5d4b",
    bridge: "#728658",
    burning_structure: "#5a493d",
  };
  const groundCol = env.ground ?? defaultGround[kind] ?? "#9cab7a";
  const groundFar = mix(groundCol, skyHaze, 0.36);
  const groundMid = shade(groundCol, 0.92);
  const groundGradId = `${idPrefix}gnd_${kind}_${tod}`;
  const accentCol = env.accent;

  // Atmospheric fade helpers: 40-44% mix toward sky horizon for farthest ridges, 26-30% for mid ridges
  const farMix = (col: string) => mix(col, skyHaze, 0.42);
  const midMix = (col: string) => mix(col, skyHaze, 0.27);
  const farInk = mix(INK, skyHaze, 0.56);
  const midInk = mix(INK, skyHaze, 0.36);
  const surfPulse = 8 * Math.sin(tSec * 2.1);

  return (
    <g>
      {/* Sky plane: 0.2x parallax scale & pan */}
      <g transform={cam.layers.sky.transform}>
        <SkyBands tod={tod} horizonY={hy} tSec={tSec} seed={seed} kind={kind} parallaxX={px * 0.2} idPrefix={idPrefix} />
      </g>

      {/* Far Ridge / Skyline plane: 0.45x parallax scale & pan anchored cleanly to horizon */}
      <g transform={cam.layers.far.transform}>
        {(kind === "himalaya_snow" || kind === "tent_camp_snow") && (() => {
          const capFar = snowCapPaths(seed + 10, xSpan0, xSpanW, hy + 18, 340, 9, 0.54);
          const capMid = snowCapPaths(seed + 25, xSpan0, xSpanW, hy + 22, 210, 10, 0.58);
          return (
            <g>
              <path d={ridgePath(seed + 10, xSpan0, xSpanW, hy + 18, 340, 9, true)} fill={farMix("#6c7d96")} stroke={farInk} strokeWidth={3.2} strokeLinejoin="round" />
              <path d={capFar.lit} fill={farMix("#f1f6fc")} stroke={farInk} strokeWidth={1.8} strokeLinejoin="round" />
              <path d={capFar.shadow} fill={farMix("#bfd2e8")} />
              <path d={ridgePath(seed + 25, xSpan0, xSpanW, hy + 22, 210, 10, true)} fill={midMix("#54637a")} stroke={midInk} strokeWidth={3.6} strokeLinejoin="round" />
              <path d={capMid.lit} fill={midMix("#e8eff8")} stroke={midInk} strokeWidth={1.8} strokeLinejoin="round" />
              <path d={capMid.shadow} fill={midMix("#b8cde4")} />
            </g>
          );
        })()}

        {(kind === "tent_camp" ||
          kind === "village" ||
          kind === "airfield" ||
          kind === "parade_ground" ||
          kind === "memorial" ||
          kind === "bridge" ||
          kind === "burning_structure") && (
          <g>
            <path
              d={ridgePath(seed + 30, xSpan0, xSpanW, hy + 12, 155, 8, false)}
              fill={farMix(accentCol ? mix(accentCol, "#788a78", 0.5) : "#788c76")}
              stroke={farInk}
              strokeWidth={3.0}
            />
            <path
              d={ridgePath(seed + 45, xSpan0, xSpanW, hy + 16, 90, 9, false)}
              fill={midMix(accentCol ? mix(accentCol, "#5c705c", 0.5) : "#627660")}
              stroke={midInk}
              strokeWidth={3.2}
            />
          </g>
        )}

        {kind === "forest" && (
          <g>
            <path d={ridgePath(seed + 50, xSpan0, xSpanW, hy + 12, 195, 11, true)} fill={farMix("#3b5a45")} stroke={farInk} strokeWidth={3.2} />
            <path d={ridgePath(seed + 60, xSpan0, xSpanW, hy + 18, 120, 14, true)} fill={midMix(accentCol ?? "#2b4a36")} stroke={midInk} strokeWidth={3.4} />
          </g>
        )}

        {kind === "desert" && (
          <g>
            <path d={ridgePath(seed + 70, xSpan0, xSpanW, hy + 14, 145, 7, false)} fill={farMix("#c4945e")} stroke={farInk} strokeWidth={3.2} />
            <path d={ridgePath(seed + 80, xSpan0, xSpanW, hy + 20, 84, 8, false)} fill={midMix("#d4a66d")} stroke={midInk} strokeWidth={3.4} />
          </g>
        )}

        {kind === "city" && (
          <g>
            {Array.from({ length: 22 }, (_, i) => {
              const r = rng(seed + i * 7);
              const bw = 85 + r() * 70;
              const bh = 110 + r() * 190;
              const bx = -580 + i * 105;
              return <rect key={i} x={bx} y={hy - bh + 15} width={bw} height={bh} fill={farMix(i % 2 ? "#7a828c" : "#8e96a0")} stroke={farInk} strokeWidth={3.0} />;
            })}
          </g>
        )}

        {kind === "battlefield" && (
          <g>
            <path d={ridgePath(seed + 90, xSpan0, xSpanW, hy + 15, 105, 9, true)} fill={farMix("#47433e")} stroke={farInk} strokeWidth={3.2} />
            <Smoke2D x={220} y={hy - 10} size={75} wind={0.4} seed={seed + 1} t={tSec} particlesScale={particlesScale} dark />
            <Smoke2D x={820} y={hy - 6} size={90} wind={0.4} seed={seed + 5} t={tSec} particlesScale={particlesScale} dark />
          </g>
        )}

        {kind === "coast" && (
          <g>
            <path d={ridgePath(seed + 95, xSpan0, xSpanW, hy + 10, 110, 7, false)} fill={farMix("#547561")} stroke={farInk} strokeWidth={3.2} />
          </g>
        )}
      </g>

      {/* Full-bleed Water or Perspective-Graded Ground Base */}
      {kind === "open_sea" ? (
        <Water2D
          x0={xSpan0}
          width={xSpanW}
          yTop={hy}
          height={Math.max(400, 2600 - hy)}
          colors={tod === "night" ? ["#1b3f66", "#153254", "#0f2642", "#091a2e"] : ["#2e6e9c", "#245a82", "#1b4668", "#13334e"]}
          foamColor={tod === "night" ? "#9dc6e3" : "#dcf0fc"}
          glintColor={tod === "night" ? "#f4ebc2" : tod === "golden" ? "#ffe09c" : undefined}
          glintAxisX={770 + px * 0.12}
          seed={seed}
          t={tSec}
          particlesScale={particlesScale}
          sinkingWake={sinkingWake}
          rainImpacts={rainOn}
        />
      ) : (
        <g>
          <defs>
            <linearGradient id={groundGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={groundFar} />
              <stop offset="28%" stopColor={groundCol} />
              <stop offset="100%" stopColor={groundMid} />
            </linearGradient>
          </defs>
          <rect x={xSpan0} y={hy} width={xSpanW} height={Math.max(400, 2600 - hy)} fill={`url(#${groundGradId})`} />
          <line x1={xSpan0} y1={hy} x2={xSpan0 + xSpanW} y2={hy} stroke={midInk} strokeWidth={3.2} />

          {kind === "coast" &&
            (() => {
              const shoreY = toScreen(0, projectPoint(0, 0, -4.5, cam).sy, cam).y;
              const waterH = Math.max(70, shoreY - hy);
              return (
                <g>
                  <Water2D
                    x0={xSpan0}
                    width={xSpanW}
                    yTop={hy}
                    height={waterH}
                    colors={tod === "night" ? ["#1b3f66", "#163557", "#112b47", "#0c2036"] : ["#3274a6", "#2b6794", "#245880", "#1c496b"]}
                    foamColor="#e2f4ff"
                    seed={seed}
                    t={tSec}
                    particlesScale={particlesScale}
                    sinkingWake={sinkingWake}
                    rainImpacts={rainOn}
                  />
                  <path
                    d={`M ${xSpan0} ${(shoreY - 8 + surfPulse * 0.4).toFixed(1)} Q 200 ${(shoreY + 12 + surfPulse).toFixed(1)} 540 ${(shoreY - 4 - surfPulse * 0.5).toFixed(1)} T ${xSpan0 + xSpanW} ${(shoreY + 10 + surfPulse * 0.4).toFixed(1)} L ${xSpan0 + xSpanW} 2600 L ${xSpan0} 2600 Z`}
                    fill={`url(#${groundGradId})`}
                    stroke={INK}
                    strokeWidth={3.5}
                  />
                  <path
                    d={`M ${xSpan0} ${(shoreY - 14 + surfPulse).toFixed(1)} Q 200 ${(shoreY + 6 + surfPulse).toFixed(1)} 540 ${(shoreY - 10 - surfPulse * 0.6).toFixed(1)} T ${xSpan0 + xSpanW} ${(shoreY + 4 + surfPulse).toFixed(1)}`}
                    fill="none"
                    stroke="#eef8ff"
                    strokeWidth={8}
                    strokeLinecap="round"
                    opacity={0.85}
                  />
                </g>
              );
            })()}

          {kind === "bridge" &&
            (() => {
              const farY = Math.max(hy + 12, toScreen(0, projectPoint(0, 0, -9.0, cam).sy, cam).y);
              const nearY = toScreen(0, projectPoint(0, 0, -1.5, cam).sy, cam).y;
              const rH = Math.max(95, nearY - farY);
              return (
                <g>
                  <Water2D
                    x0={xSpan0}
                    width={xSpanW}
                    yTop={farY}
                    height={rH}
                    colors={["#2c6b96", "#255d84", "#1f4f72", "#18415e"]}
                    foamColor="#ddf2ff"
                    seed={seed}
                    t={tSec}
                    particlesScale={particlesScale}
                    rainImpacts={rainOn}
                  />
                  <line x1={xSpan0} y1={farY + rH} x2={xSpan0 + xSpanW} y2={farY + rH} stroke={INK} strokeWidth={5.5} />
                </g>
              );
            })()}
        </g>
      )}
    </g>
  );
};

// ---------------------------------------------------------------- WORLD-PROJECTED GROUND & INTERIOR ROOMS
export const EnvGroundDetails2D: React.FC<{
  env: EnvParams;
  cam: Camera2D;
  tSec: number;
  weather?: string;
  particlesScale?: number;
}> = ({ env, cam, tSec, weather = "clear", particlesScale = 1 }) => {
  const kind = env.kind;
  const seed = env.seed ?? 1;
  const isSnowy = kind === "himalaya_snow" || kind === "tent_camp_snow" || weather === "snow";
  const isWet = weather === "rain";

  if (kind === "tent_interior") {
    const wall = env.accent ?? "#6e754b";
    const roof = shade(wall, 1.12);
    const groundCol = env.ground ?? "#4a4938";
    const back = projectPoint(0, 0, -3.5, cam);
    const backTop = projectPoint(0, 2.9, -3.5, cam);
    const backEaveL = projectPoint(-2.5, 1.3, -3.5, cam);
    const backEaveR = projectPoint(2.5, 1.3, -3.5, cam);
    const backFootL = projectPoint(-2.5, 0, -3.5, cam);
    const backFootR = projectPoint(2.5, 0, -3.5, cam);
    const ray = (b: { sx: number; sy: number }, x: number, y: number, z: number, mul = 4) => {
      const f = projectPoint(x, y, z, cam);
      return { sx: b.sx + (f.sx - b.sx) * mul, sy: b.sy + (f.sy - b.sy) * mul };
    };
    const frontEaveL = ray(backEaveL, -2.5, 1.3, cam.zRef + 2.5);
    const frontEaveR = ray(backEaveR, 2.5, 1.3, cam.zRef + 2.5);
    const frontFootL = ray(backFootL, -2.5, 0, cam.zRef + 2.5);
    const frontFootR = ray(backFootR, 2.5, 0, cam.zRef + 2.5);
    const frontTop = ray(backTop, 0, 2.9, cam.zRef + 2.5);
    const lanternPt = projectPoint(0, 2.25, -0.6, cam);
    const lanternSwing = 4.5 * Math.sin(tSec * 2.1);

    return (
      <g>
        <rect x={-4000} y={-4000} width={9000} height={9000} fill={shade(wall, 0.72)} />
        <polygon points={`${frontTop.sx},${frontTop.sy} ${backTop.sx},${backTop.sy} ${backEaveL.sx},${backEaveL.sy} ${frontEaveL.sx},${frontEaveL.sy}`} fill={roof} stroke={INK} strokeWidth={6} />
        <polygon points={`${frontTop.sx},${frontTop.sy} ${backTop.sx},${backTop.sy} ${backEaveR.sx},${backEaveR.sy} ${frontEaveR.sx},${frontEaveR.sy}`} fill={shade(roof, 0.92)} stroke={INK} strokeWidth={6} />
        <polygon points={`${frontEaveL.sx},${frontEaveL.sy} ${backEaveL.sx},${backEaveL.sy} ${backFootL.sx},${backFootL.sy} ${frontFootL.sx},${frontFootL.sy}`} fill={wall} stroke={INK} strokeWidth={6} />
        <polygon points={`${frontEaveR.sx},${frontEaveR.sy} ${backEaveR.sx},${backEaveR.sy} ${backFootR.sx},${backFootR.sy} ${frontFootR.sx},${frontFootR.sy}`} fill={shade(wall, 0.88)} stroke={INK} strokeWidth={6} />
        <polygon points={`${backFootL.sx},${backFootL.sy} ${backFootR.sx},${backFootR.sy} ${frontFootR.sx},${frontFootR.sy} ${frontFootL.sx},${frontFootL.sy}`} fill={groundCol} stroke={INK} strokeWidth={6} />
        <polygon points={`${backFootL.sx},${backFootL.sy} ${backEaveL.sx},${backEaveL.sy} ${backTop.sx},${backTop.sy} ${backEaveR.sx},${backEaveR.sy} ${backFootR.sx},${backFootR.sy}`} fill={shade(wall, 0.95)} stroke={INK} strokeWidth={7} />
        <line x1={backTop.sx} y1={backTop.sy} x2={back.sx} y2={back.sy} stroke={INK} strokeWidth={18} />
        <line x1={backTop.sx} y1={backTop.sy} x2={back.sx} y2={back.sy} stroke="#5a4632" strokeWidth={9} />
        <line x1={frontTop.sx} y1={frontTop.sy} x2={backTop.sx} y2={backTop.sy} stroke={INK} strokeWidth={16} />
        <line x1={frontTop.sx} y1={frontTop.sy} x2={backTop.sx} y2={backTop.sy} stroke="#5a4632" strokeWidth={8} />
        {lanternPt.visible && (
          <g transform={`translate(${lanternPt.sx.toFixed(1)}, ${lanternPt.sy.toFixed(1)}) scale(${lanternPt.scale.toFixed(3)}) rotate(${lanternSwing.toFixed(2)})`}>
            <ellipse cx={0} cy={40} rx={210} ry={170} fill="#ffd86b" opacity={0.18 + 0.03 * Math.sin(tSec * 9)} />
            <line x1={0} y1={-90} x2={0} y2={0} stroke={INK} strokeWidth={6} />
            <polygon points="-24,0 24,0 16,-18 -16,-18" fill="#3d3a38" stroke={INK} strokeWidth={5} />
            <rect x={-20} y={0} width={40} height={48} rx={6} fill="#ffe17a" stroke={INK} strokeWidth={6} />
            <rect x={-24} y={48} width={48} height={12} rx={4} fill="#3d3a38" stroke={INK} strokeWidth={5} />
          </g>
        )}
      </g>
    );
  }

  if (kind === "command_room") {
    const wall = env.accent ?? "#76808c";
    const floor = env.ground ?? "#545960";
    const bL = projectPoint(-8, 0, -9, cam);
    const bR = projectPoint(8, 0, -9, cam);
    const tL = projectPoint(-8, 5.5, -9, cam);
    const tR = projectPoint(8, 5.5, -9, cam);
    return (
      <g>
        <rect x={-4000} y={-4000} width={9000} height={9000} fill="#464c54" />
        <polygon points={`-4000,-4000 ${tL.sx},${tL.sy} ${bL.sx},${bL.sy} -4000,5000`} fill={shade(wall, 0.85)} stroke={INK} strokeWidth={6} />
        <polygon points={`5000,-4000 ${tR.sx},${tR.sy} ${bR.sx},${bR.sy} 5000,5000`} fill={shade(wall, 0.85)} stroke={INK} strokeWidth={6} />
        <polygon points={`-4000,5000 ${bL.sx},${bL.sy} ${bR.sx},${bR.sy} 5000,5000`} fill={floor} stroke={INK} strokeWidth={6} />
        <polygon points={`${tL.sx},${tL.sy} ${tR.sx},${tR.sy} ${bR.sx},${bR.sy} ${bL.sx},${bL.sy}`} fill={wall} stroke={INK} strokeWidth={7} />
        {[-4.2, 0, 4.2].map((sx, idx) => {
          const p0 = projectPoint(sx - 1.65, 3.8, -8.8, cam);
          const p1 = projectPoint(sx + 1.65, 2.0, -8.8, cam);
          const w = p1.sx - p0.sx;
          const h = p1.sy - p0.sy;
          const pulse = 0.65 + 0.35 * Math.sin(tSec * 2 + idx * 1.4);
          return (
            <g key={idx}>
              <rect x={p0.sx} y={p0.sy} width={w} height={h} rx={6} fill="#1d2b38" stroke={INK} strokeWidth={6} />
              <rect x={p0.sx + w * 0.08} y={p0.sy + h * 0.22} width={w * 0.84} height={h * 0.08} fill="#5fd0a0" opacity={pulse.toFixed(2)} />
              <rect x={p0.sx + w * 0.08} y={p0.sy + h * 0.44} width={w * 0.62} height={h * 0.08} fill="#e0b75a" opacity={0.85} />
              <rect x={p0.sx + w * 0.08} y={p0.sy + h * 0.66} width={w * 0.45} height={h * 0.08} fill="#729ec4" opacity={0.75} />
            </g>
          );
        })}
      </g>
    );
  }

  return (
    <g>
      {/* Perspective receding ground tracks / contour strips toward vanishing point */}
      {kind !== "open_sea" &&
        [-2.8, 2.8].map((rx, idx) => {
          const far = projectPoint(rx * 0.6, 0, -28, cam);
          const near = projectPoint(rx, 0, 3.5, cam);
          if (!far.visible || !near.visible) return null;
          return (
            <line
              key={`persp_${idx}`}
              x1={far.sx.toFixed(1)}
              y1={far.sy.toFixed(1)}
              x2={near.sx.toFixed(1)}
              y2={near.sy.toFixed(1)}
              stroke={isSnowy ? "#c9daec" : "#3a352c"}
              strokeWidth={Math.max(2, 5 * near.scale)}
              opacity={isSnowy ? 0.45 : 0.14}
              strokeDasharray="24 22"
            />
          );
        })}

      {/* Snow drift lines with lit crest + slight blue shadow side when snowy */}
      {isSnowy &&
        kind !== "open_sea" &&
        [-14, -9, -5, -2.2, 0.8, 2.8].map((dz, i) => {
          const cx = ((i % 2 === 0 ? -1 : 1) * (1.2 + (i % 3) * 1.4));
          const pL = projectPoint(cx - 2.6, 0, dz, cam);
          const pM = projectPoint(cx, 0, dz - 0.15, cam);
          const pR = projectPoint(cx + 2.8, 0, dz + 0.1, cam);
          if (!pL.visible) return null;
          return (
            <g key={`drift_${i}`} opacity={0.82}>
              <path
                d={`M ${pL.sx.toFixed(1)} ${pL.sy.toFixed(1)} Q ${pM.sx.toFixed(1)} ${(pM.sy - 14 * pM.scale).toFixed(1)} ${pR.sx.toFixed(1)} ${pR.sy.toFixed(1)}`}
                fill="none"
                stroke="#f5f9ff"
                strokeWidth={Math.max(2, 7 * pM.scale)}
                strokeLinecap="round"
              />
              <path
                d={`M ${pL.sx.toFixed(1)} ${(pL.sy + 4 * pL.scale).toFixed(1)} Q ${pM.sx.toFixed(1)} ${(pM.sy - 7 * pM.scale).toFixed(1)} ${pR.sx.toFixed(1)} ${(pR.sy + 4 * pR.scale).toFixed(1)}`}
                fill="none"
                stroke="#b7cde4"
                strokeWidth={Math.max(1.5, 5 * pM.scale)}
                strokeLinecap="round"
              />
            </g>
          );
        })}

      {/* Subtle swaying grass tufts on vegetated terrains */}
      {(kind === "tent_camp" || kind === "village" || kind === "forest" || kind === "memorial" || kind === "parade_ground" || kind === "bridge") &&
        Array.from({ length: 8 }, (_, i) => {
          const gx = (i % 2 ? 1 : -1) * (2.2 + (i % 4) * 1.1);
          const gz = -1.5 - i * 1.6;
          const p = projectPoint(gx, 0, gz, cam);
          if (!p.visible) return null;
          const sw = hairSway(tSec, seed + i * 3, 5) * p.scale;
          const h = 24 * p.scale;
          return (
            <g key={`gr_${i}`} stroke="#3e592d" strokeWidth={Math.max(1.8, 3.5 * p.scale)} strokeLinecap="round" fill="none">
              <path d={`M ${(p.sx - 6 * p.scale).toFixed(1)} ${p.sy.toFixed(1)} Q ${(p.sx - 8 * p.scale + sw).toFixed(1)} ${(p.sy - h * 0.6).toFixed(1)} ${(p.sx - 10 * p.scale + sw).toFixed(1)} ${(p.sy - h).toFixed(1)}`} />
              <path d={`M ${(p.sx + 4 * p.scale).toFixed(1)} ${p.sy.toFixed(1)} Q ${(p.sx + 6 * p.scale + sw).toFixed(1)} ${(p.sy - h * 0.6).toFixed(1)} ${(p.sx + 9 * p.scale + sw).toFixed(1)} ${(p.sy - h * 0.9).toFixed(1)}`} />
            </g>
          );
        })}

      {/* Wet puddles with specular streak + rain impact rings when raining */}
      {isWet && kind !== "open_sea" && (
        <g>
          {[
            [-1.8, -1.8, 0.9],
            [1.6, -3.2, 1.1],
            [-0.4, 1.1, 0.75],
          ].map(([px, pz, pr], i) => {
            const p = projectPoint(px, 0, pz, cam);
            if (!p.visible) return null;
            const rx = pr * M * p.scale;
            const ry = rx * 0.22;
            return (
              <g key={`pd_${i}`}>
                <ellipse cx={p.sx.toFixed(1)} cy={p.sy.toFixed(1)} rx={rx.toFixed(1)} ry={ry.toFixed(1)} fill="#4c6b88" opacity={0.42} />
                <WetSpecularStreak x1={p.sx - rx * 0.55} y1={p.sy - ry * 0.15} x2={p.sx + rx * 0.48} y2={p.sy - ry * 0.15} width={Math.max(2, 4 * p.scale)} />
              </g>
            );
          })}
          <RainImpacts2D cam={cam} tSec={tSec} particlesScale={particlesScale} seed={seed + 77} />
        </g>
      )}

      {kind === "airfield" &&
        (() => {
          const pFarL = projectPoint(-6.5, 0, -180, cam);
          const pFarR = projectPoint(6.5, 0, -180, cam);
          const pNearL = projectPoint(-6.5, 0, 12, cam);
          const pNearR = projectPoint(6.5, 0, 12, cam);
          return (
            <g>
              <polygon
                points={`${pFarL.sx.toFixed(1)},${pFarL.sy.toFixed(1)} ${pFarR.sx.toFixed(1)},${pFarR.sy.toFixed(1)} ${pNearR.sx.toFixed(1)},${pNearR.sy.toFixed(1)} ${pNearL.sx.toFixed(1)},${pNearL.sy.toFixed(1)}`}
                fill="#585c60"
                stroke={INK}
                strokeWidth={5}
              />
              {Array.from({ length: 14 }, (_, i) => {
                const z0 = 8 - i * 4.5;
                const a = projectPoint(0, 0, z0, cam);
                const b = projectPoint(0, 0, z0 - 2.2, cam);
                if (!a.visible || !b.visible) return null;
                return <line key={i} x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy} stroke="#ece8dc" strokeWidth={Math.max(3, 14 * a.scale)} strokeLinecap="round" />;
              })}
            </g>
          );
        })()}

      {kind === "city" &&
        (() => {
          const pFarL = projectPoint(-5.5, 0, -180, cam);
          const pFarR = projectPoint(5.5, 0, -180, cam);
          const pNearL = projectPoint(-5.5, 0, 12, cam);
          const pNearR = projectPoint(5.5, 0, 12, cam);
          return (
            <g>
              <polygon
                points={`${pFarL.sx.toFixed(1)},${pFarL.sy.toFixed(1)} ${pFarR.sx.toFixed(1)},${pFarR.sy.toFixed(1)} ${pNearR.sx.toFixed(1)},${pNearR.sy.toFixed(1)} ${pNearL.sx.toFixed(1)},${pNearL.sy.toFixed(1)}`}
                fill="#4b4e52"
                stroke={INK}
                strokeWidth={5}
              />
              {Array.from({ length: 12 }, (_, i) => {
                const z0 = 8 - i * 4.8;
                const a = projectPoint(0, 0, z0, cam);
                const b = projectPoint(0, 0, z0 - 2.2, cam);
                if (!a.visible || !b.visible) return null;
                return <line key={i} x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy} stroke="#e3d9a8" strokeWidth={Math.max(2.5, 11 * a.scale)} strokeLinecap="round" />;
              })}
            </g>
          );
        })()}

      {(kind === "tent_camp" || kind === "tent_camp_snow") && (
        <g>
          {Array.from({ length: 15 }, (_, i) => {
            const z = 5.5 - i * 0.56;
            const pL = projectPoint(-0.55, 0, z, cam);
            const pR = projectPoint(0.55, 0, z, cam);
            if (!pL.visible) return null;
            return (
              <g key={i}>
                <ellipse cx={((pL.sx + pR.sx) / 2).toFixed(1)} cy={(pL.sy + 6 * pL.scale).toFixed(1)} rx={((pR.sx - pL.sx) * 0.56).toFixed(1)} ry={Math.max(2, 7 * pL.scale)} fill="url(#soft-contact-grad)" opacity={0.35} />
                <rect
                  x={pL.sx}
                  y={pL.sy - 8 * pL.scale}
                  width={pR.sx - pL.sx}
                  height={Math.max(4, 22 * pL.scale)}
                  rx={2}
                  fill="#7a5a3a"
                  stroke={INK}
                  strokeWidth={Math.max(2, 4.5 * pL.scale)}
                />
              </g>
            );
          })}
        </g>
      )}

      {kind === "memorial" &&
        (() => {
          const c = projectPoint(0, 0, -10, cam);
          return <ellipse cx={c.sx} cy={c.sy} rx={8.5 * M * c.scale} ry={2.0 * M * c.scale} fill="#cfc8b8" stroke={INK} strokeWidth={5} />;
        })()}

      {kind === "battlefield" && (
        <g>
          {[
            [-3.2, -3.5, 1.5],
            [3.4, -5.2, 1.8],
            [-1.8, -8.5, 2.2],
            [2.2, 1.8, 1.2],
          ].map(([cx, cz, cr], i) => {
            const p = projectPoint(cx, 0, cz, cam);
            if (!p.visible) return null;
            return (
              <g key={i}>
                <ellipse cx={p.sx} cy={p.sy} rx={cr * M * p.scale} ry={cr * 0.34 * M * p.scale} fill="#4d4236" stroke={INK} strokeWidth={Math.max(2.5, 5 * p.scale)} />
                <ellipse cx={p.sx} cy={p.sy + 6 * p.scale} rx={cr * 0.65 * M * p.scale} ry={cr * 0.2 * M * p.scale} fill="#3a332a" />
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
};

// ---------------------------------------------------------------- DEPTH-SORTED ENVIRONMENT STAGE SET PIECES
export const envStageDrawables = (
  env: EnvParams,
  tSec: number,
  u: number,
  particlesScale: number,
  weather = "clear",
  timeOfDay = "day"
): EnvDrawable[] => {
  const kind = env.kind;
  const seed = env.seed ?? 1;
  const d = env.density ?? 1;
  const accent = env.accent;
  const isSnowy = kind === "himalaya_snow" || kind === "tent_camp_snow" || weather === "snow";
  const isWet = weather === "rain";
  const sunDir = sunDirectionForEnv(kind);
  const out: EnvDrawable[] = [];

  const setShadow = (id: string, wx: number, wz: number, fp: number, heightM: number, cam: Camera2D, water = false) =>
    computeContactShadow({
      kind: "set",
      id,
      envKind: kind,
      timeOfDay,
      weather,
      wx,
      wy: 0,
      wz,
      footprintM: fp,
      heightM,
      cam,
      projectPoint,
      ppm: STAGE.ppm,
      waterSurface: water,
    });

  const addProp = (key: string, type: string, x: number, z: number, scale = 1, rotY = 0, params: Record<string, unknown> = {}) => {
    const fp = (PROP_FOOTPRINT_M[type] ?? 0.8) * scale;
    out.push({
      key,
      z,
      render: (cam) => {
        const p = projectPoint(x, 0, z, cam);
        if (!p.visible) return null;
        const sh = setShadow(key, x, z, fp, fp * 1.4, cam, type === "bridge_span");
        return (
          <g>
            <ContactShadow2D spec={sh} />
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${(p.scale * scale).toFixed(4)})`}>
              <Prop2D
                pr={{ type, params, x, y: 0, z, scale, rotY }}
                tSec={tSec}
                u={u}
                particlesScale={particlesScale}
                seed={seed + Math.round(x * 13 + z * 7)}
                snow={isSnowy}
                wet={isWet}
              />
            </g>
          </g>
        );
      },
    });
  };

  switch (kind) {
    case "himalaya_snow": {
      for (const [i, [x, z, r]] of scatterPos(seed, Math.round(14 * d), 14, -28, 3, 4.0, 5).entries()) {
        const sc = 0.6 + r * 0.9;
        out.push({
          key: `hrk_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g>
                <ContactShadow2D spec={setShadow(`hrk_${i}`, x, z, 0.62 * sc, 0.6 * sc, cam)} />
                <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                  <Rock2D col="#87909d" snow wet={isWet} scale={sc} />
                </g>
              </g>
            ) : null;
          },
        });
      }
      for (const [i, [x, z, r]] of scatterPos(seed + 31, Math.round(10 * d), 14, -26, -4, 4.8, 5).entries()) {
        const sc = 0.85 + r * 0.65;
        out.push({
          key: `htr_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g>
                <ContactShadow2D spec={setShadow(`htr_${i}`, x, z, 0.85 * sc, 2.5 * sc, cam)} />
                <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                  <PineTree2D col={accent ?? "#2f5a4a"} tSec={tSec} seed={seed + i} snow wet={isWet} scale={sc} />
                </g>
              </g>
            ) : null;
          },
        });
      }
      break;
    }

    case "tent_camp":
    case "tent_camp_snow": {
      const snow = isSnowy;
      addProp("hero_tent", "tent", 0, -6, 1, 0, { snow, color: accent });
      for (const sx of [-8.8, 8.8]) {
        for (let i = 0; i < 2; i++) {
          addProp(`side_tent_${sx}_${i}`, "tent", sx, -6 - i * 8.5, 0.92, sx < 0 ? 0.5 : -0.5, { snow, color: i % 2 ? "#646e49" : accent });
        }
      }
      addProp("camp_crates", "crates", 3.4, -3.2, 0.9, 0.2);
      out.push({
        key: "sandbags",
        z: 2.2,
        render: (cam) => {
          const p = projectPoint(-4.2, 0, 2.2, cam);
          if (!p.visible) return null;
          return (
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
              <ContactShadow2D rx={1.15 * M} ry={0.22 * M} cx={sunDir.dx * 0.22 * M} opacity={0.44} snow={snow} />
              {[0, 1, 2].map((row) =>
                Array.from({ length: 4 - row }, (_, col) => (
                  <rect
                    key={`${row}_${col}`}
                    x={(-0.7 + col * 0.42 + row * 0.21) * M}
                    y={(-0.22 - row * 0.18) * M}
                    width={0.44 * M}
                    height={0.2 * M}
                    rx={8}
                    fill={snow ? "#c8d5e3" : "#a8976b"}
                    stroke={INK}
                    strokeWidth={5}
                  />
                ))
              )}
            </g>
          );
        },
      });
      for (const [i, [x, z, r]] of scatterPos(seed + 77, 8, 15, -26, -12, 8, 10).entries()) {
        const sc = 0.9 + r * 0.6;
        out.push({
          key: `ctr_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            if (!p.visible) return null;
            return (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.8 * sc * M} ry={0.18 * sc * M} cx={sunDir.dx * 0.28 * sc * M} opacity={0.42} snow={snow} />
                {snow ? (
                  <PineTree2D col="#2f5a4a" tSec={tSec} seed={seed + i} snow wet={isWet} scale={sc} />
                ) : (
                  <BroadTree2D col="#4e7a3e" tSec={tSec} seed={seed + i} wet={isWet} scale={sc} />
                )}
              </g>
            );
          },
        });
      }
      break;
    }

    case "tent_interior": {
      for (const [idx, cz] of [-1.6, 1.1].entries()) {
        out.push({
          key: `cot_${idx}`,
          z: cz,
          render: (cam) => {
            const p = projectPoint(-1.75, 0, cz, cam);
            if (!p.visible) return null;
            return (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.55 * M} ry={0.12 * M} opacity={0.42} />
                <line x1={-0.38 * M} y1={-0.38 * M} x2={-0.38 * M} y2={0} stroke={INK} strokeWidth={10} />
                <line x1={0.38 * M} y1={-0.38 * M} x2={0.38 * M} y2={0} stroke={INK} strokeWidth={10} />
                <rect x={-0.48 * M} y={-0.46 * M} width={0.96 * M} height={0.14 * M} rx={4} fill="#5b6a43" stroke={INK} strokeWidth={6} />
                <rect x={-0.44 * M} y={-0.54 * M} width={0.62 * M} height={0.14 * M} rx={5} fill="#4d5a39" stroke={INK} strokeWidth={5} />
                <ellipse cx={0.28 * M} cy={-0.54 * M} rx={0.18 * M} ry={0.09 * M} fill="#d8d2c0" stroke={INK} strokeWidth={4} />
              </g>
            );
          },
        });
      }
      out.push({
        key: "tent_table",
        z: -1.4,
        render: (cam) => {
          const p = projectPoint(1.7, 0, -1.4, cam);
          if (!p.visible) return null;
          return (
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
              <ContactShadow2D rx={0.65 * M} ry={0.14 * M} opacity={0.42} />
              <line x1={-0.45 * M} y1={-0.72 * M} x2={-0.48 * M} y2={0} stroke={INK} strokeWidth={9} />
              <line x1={0.45 * M} y1={-0.72 * M} x2={0.48 * M} y2={0} stroke={INK} strokeWidth={9} />
              <rect x={-0.6 * M} y={-0.78 * M} width={1.2 * M} height={0.1 * M} rx={3} fill="#8a6a42" stroke={INK} strokeWidth={6} />
              <rect x={0.05 * M} y={-1.08 * M} width={0.44 * M} height={0.3 * M} rx={4} fill="#3d4436" stroke={INK} strokeWidth={5} />
              <rect x={-0.42 * M} y={-0.84 * M} width={0.34 * M} height={0.08 * M} fill="#e9e2d0" stroke={INK} strokeWidth={3.5} />
            </g>
          );
        },
      });
      addProp("tent_crates", "crates", 1.8, -2.9, 0.8);
      break;
    }

    case "command_room": {
      out.push({
        key: "cmd_table",
        z: -3.0,
        render: (cam) => {
          const p = projectPoint(0, 0, -3.0, cam);
          if (!p.visible) return null;
          return (
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
              <ContactShadow2D rx={3.5 * M} ry={0.45 * M} opacity={0.45} />
              <rect x={-2.8 * M} y={-0.95 * M} width={0.22 * M} height={0.95 * M} fill="#3d3a38" stroke={INK} strokeWidth={6} />
              <rect x={2.58 * M} y={-0.95 * M} width={0.22 * M} height={0.95 * M} fill="#3d3a38" stroke={INK} strokeWidth={6} />
              <rect x={-3.4 * M} y={-1.08 * M} width={6.8 * M} height={0.18 * M} rx={5} fill="#6b4f3a" stroke={INK} strokeWidth={7} />
              <rect x={0.3 * M} y={-1.15 * M} width={1.4 * M} height={0.1 * M} fill="#d9d2c0" stroke={INK} strokeWidth={4} />
            </g>
          );
        },
      });
      break;
    }

    case "coast": {
      for (const [i, [x, z, r]] of scatterPos(seed + 13, 6, 12, -3.2, 3.0, 7.2, 6).entries()) {
        const sc = 0.55 + r * 0.7;
        out.push({
          key: `crk_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.62 * sc * M} ry={0.14 * sc * M} opacity={0.34} />
                <Rock2D col="#7d7468" snow={isSnowy} wet={isWet} scale={sc} />
              </g>
            ) : null;
          },
        });
      }
      for (const [i, [x, z, r]] of scatterPos(seed + 29, 4, 13, -3.5, 2.0, 8.2, 6).entries()) {
        const sc = 0.85 + r * 0.5;
        out.push({
          key: `ctr_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.85 * sc * M} ry={0.18 * sc * M} opacity={0.34} />
                <BroadTree2D col={accent ?? "#3f7a46"} tSec={tSec} seed={seed + i} snow={isSnowy} wet={isWet} scale={sc} />
              </g>
            ) : null;
          },
        });
      }
      break;
    }

    case "forest": {
      for (const [i, [x, z, r]] of scatterPos(seed + 17, Math.round(24 * d), 14, -26, 2, 3.6, 5).entries()) {
        const sc = 0.9 + r * 0.85;
        out.push({
          key: `ftr_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.88 * sc * M} ry={0.18 * sc * M} opacity={0.34} />
                <PineTree2D col={i % 2 ? accent ?? "#2e5a3a" : "#3b6b42"} tSec={tSec} seed={seed + i} snow={isSnowy} wet={isWet} scale={sc} />
              </g>
            ) : null;
          },
        });
      }
      break;
    }

    case "desert": {
      for (const [i, [x, z, r]] of scatterPos(seed + 19, 10, 12, -24, 2, 4.0, 5).entries()) {
        const sc = 0.5 + r * 0.8;
        out.push({
          key: `drk_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.62 * sc * M} ry={0.14 * sc * M} opacity={0.32} />
                <Rock2D col={accent ?? "#b88b5c"} snow={isSnowy} wet={isWet} scale={sc} />
              </g>
            ) : null;
          },
        });
      }
      break;
    }

    case "village": {
      for (const [i, [x, z, r]] of scatterPos(seed + 41, 6, 12, -22, -4, 4.5, 6).entries()) {
        const sc = 0.85 + r * 0.35;
        out.push({
          key: `vhut_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={1.35 * sc * M} ry={0.25 * sc * M} opacity={0.34} />
                <Hut2D wall="#c9a77c" roof={accent ?? "#7a5a3a"} snow={isSnowy} wet={isWet} scale={sc} />
              </g>
            ) : null;
          },
        });
      }
      for (const [i, [x, z, r]] of scatterPos(seed + 53, 8, 13, -24, 1, 4.5, 6).entries()) {
        const sc = 0.85 + r * 0.55;
        out.push({
          key: `vtr_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.85 * sc * M} ry={0.18 * sc * M} opacity={0.34} />
                <BroadTree2D col="#4e7d3a" tSec={tSec} seed={seed + i} snow={isSnowy} wet={isWet} scale={sc} />
              </g>
            ) : null;
          },
        });
      }
      break;
    }

    case "city": {
      const cols = ["#c9b8a0", "#b2a28c", "#d6cbb8", "#a99c8f", "#c4a78a"];
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const z = 1 - i * 6.5;
          const h = 5.5 + ((i * 3 + seed) % 4) * 2.2;
          const w = 4.6 + (i % 2) * 1.1;
          const x = side * (6.2 + w / 2);
          out.push({
            key: `bldg_${side}_${i}`,
            z,
            render: (cam) => {
              const p = projectPoint(x, 0, z, cam);
              if (!p.visible) return null;
              const bw = w * M;
              const bh = h * M;
              return (
                <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                  <ContactShadow2D rx={bw * 0.55} ry={0.35 * M} opacity={0.38} />
                  <rect x={-bw / 2} y={-bh} width={bw} height={bh} fill={cols[(i + (side > 0 ? 1 : 0)) % cols.length]} stroke={INK} strokeWidth={7} />
                  {Array.from({ length: Math.floor(h / 1.8) }, (_, row) =>
                    [-0.28, 0.28].map((wx, wi) => (
                      <rect key={`${row}_${wi}`} x={wx * bw - 0.35 * M} y={-bh + (0.6 + row * 1.6) * M} width={0.7 * M} height={0.75 * M} fill="#3e4a5a" stroke={INK} strokeWidth={4} />
                    ))
                  )}
                  <rect x={-bw * 0.45} y={-1.4 * M} width={bw * 0.9} height={0.28 * M} fill={accent ?? "#8a4236"} stroke={INK} strokeWidth={4} />
                  {isWet && <WetSpecularStreak x1={-bw * 0.42} y1={-bh + 0.14 * M} x2={bw * 0.42} y2={-bh + 0.14 * M} width={6} />}
                </g>
              );
            },
          });
        }
      }
      break;
    }

    case "airfield": {
      for (let i = 0; i < 2; i++) {
        const z = -20 - i * 10;
        const x = -9 - i * 5;
        out.push({
          key: `hng_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            if (!p.visible) return null;
            return (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={4.8 * M} ry={0.7 * M} opacity={0.34} />
                <path d={`M ${-4.5 * M} 0 L ${-4.5 * M} ${-2.4 * M} Q 0 ${-6.0 * M} ${4.5 * M} ${-2.4 * M} L ${4.5 * M} 0 Z`} fill="#8b9298" stroke={INK} strokeWidth={8} />
                <rect x={-2.8 * M} y={-2.6 * M} width={5.6 * M} height={2.6 * M} fill="#3a4046" stroke={INK} strokeWidth={6} />
              </g>
            );
          },
        });
      }
      out.push({
        key: "tower",
        z: -22,
        render: (cam) => {
          const p = projectPoint(9.5, 0, -22, cam);
          if (!p.visible) return null;
          const rw = 1.6 * M * (0.25 + 0.75 * Math.abs(Math.cos(tSec * 2.5)));
          return (
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
              <ContactShadow2D rx={1.6 * M} ry={0.35 * M} opacity={0.35} />
              <rect x={-1.3 * M} y={-7.8 * M} width={2.6 * M} height={7.8 * M} fill="#c9c2b0" stroke={INK} strokeWidth={8} />
              <polygon points={`${-2.1 * M},${-7.8 * M} ${-1.7 * M},${-9.8 * M} ${1.7 * M},${-9.8 * M} ${2.1 * M},${-7.8 * M}`} fill="#6f8fa6" stroke={INK} strokeWidth={7} />
              <rect x={-2.3 * M} y={-10.1 * M} width={4.6 * M} height={0.35 * M} fill="#4b4f55" stroke={INK} strokeWidth={6} />
              <line x1={0} y1={-10.1 * M} x2={0} y2={-11.5 * M} stroke={INK} strokeWidth={7} />
              <rect x={-rw / 2} y={-11.7 * M} width={rw} height={0.3 * M} fill="#e6eaee" stroke={INK} strokeWidth={4} />
            </g>
          );
        },
      });
      break;
    }

    case "parade_ground": {
      out.push({
        key: "dais",
        z: -14,
        render: (cam) => {
          const p = projectPoint(0, 0, -14, cam);
          if (!p.visible) return null;
          return (
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
              <ContactShadow2D rx={4.4 * M} ry={0.55 * M} opacity={0.38} />
              <rect x={-4.0 * M} y={-0.85 * M} width={8.0 * M} height={0.85 * M} fill="#d8d0c0" stroke={INK} strokeWidth={7} />
              <rect x={-4.2 * M} y={-1.0 * M} width={8.4 * M} height={0.18 * M} fill={accent ?? "#9b2f35"} stroke={INK} strokeWidth={6} />
              {isWet && <WetSpecularStreak x1={-3.9 * M} y1={-0.94 * M} x2={3.9 * M} y2={-0.94 * M} width={6} />}
            </g>
          );
        },
      });
      for (const [i, [x, z, r]] of scatterPos(seed + 61, 8, 14, -28, -16, 6, 15).entries()) {
        const sc = 0.95 + r * 0.5;
        out.push({
          key: `ptr_${i}`,
          z,
          render: (cam) => {
            const p = projectPoint(x, 0, z, cam);
            return p.visible ? (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.85 * sc * M} ry={0.18 * sc * M} opacity={0.3} />
                <BroadTree2D col="#4e7a3e" tSec={tSec} seed={seed + i} snow={isSnowy} wet={isWet} scale={sc} />
              </g>
            ) : null;
          },
        });
      }
      break;
    }

    case "memorial": {
      out.push({
        key: "obelisk",
        z: -10,
        render: (cam) => {
          const p = projectPoint(0, 0, -10, cam);
          if (!p.visible) return null;
          return (
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
              <ContactShadow2D rx={1.9 * M} ry={0.36 * M} opacity={0.38} />
              <rect x={-1.7 * M} y={-0.65 * M} width={3.4 * M} height={0.65 * M} fill="#b9b2a2" stroke={INK} strokeWidth={7} />
              <rect x={-1.25 * M} y={-1.25 * M} width={2.5 * M} height={0.6 * M} fill="#c7c0b0" stroke={INK} strokeWidth={7} />
              <polygon points={`${-0.75 * M},${-1.25 * M} ${-0.55 * M},${-9.4 * M} 0,${-10.6 * M} ${0.55 * M},${-9.4 * M} ${0.75 * M},${-1.25 * M}`} fill={accent ?? "#e2ddd0"} stroke={INK} strokeWidth={8} />
              <line x1={0} y1={-10.6 * M} x2={0} y2={-1.25 * M} stroke="#c8c2b4" strokeWidth={4} />
              {isWet && <WetSpecularStreak x1={-0.5 * M} y1={-8.8 * M} x2={-0.62 * M} y2={-1.45 * M} width={6} />}
            </g>
          );
        },
      });
      for (const sx of [-6.2, 6.2]) {
        out.push({
          key: `mtr_${sx}`,
          z: -14,
          render: (cam) => {
            const p = projectPoint(sx, 0, -14, cam);
            return p.visible ? (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={1.0 * M} ry={0.2 * M} opacity={0.32} />
                <BroadTree2D col="#4e7a3e" tSec={tSec} seed={seed + sx} snow={isSnowy} wet={isWet} scale={1.15} />
              </g>
            ) : null;
          },
        });
      }
      break;
    }

    case "battlefield": {
      for (const [i, [wx, wz]] of [[-3.4, -3.5], [3.1, -4.2], [0, -7.5]].entries()) {
        out.push({
          key: `wire_${i}`,
          z: wz,
          render: (cam) => {
            const p = projectPoint(wx, 0, wz, cam);
            if (!p.visible) return null;
            return (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={1.35 * M} ry={0.22 * M} opacity={0.32} />
                {[-1.1, 0, 1.1].map((px, k) => (
                  <g key={k} transform={`translate(${px * M}, 0)`}>
                    <line x1={-0.25 * M} y1={-0.85 * M} x2={0.25 * M} y2={0} stroke={INK} strokeWidth={9} />
                    <line x1={0.25 * M} y1={-0.85 * M} x2={-0.25 * M} y2={0} stroke={INK} strokeWidth={9} />
                    <line x1={-0.25 * M} y1={-0.85 * M} x2={0.25 * M} y2={0} stroke="#5d4a3a" strokeWidth={4} />
                    <line x1={0.25 * M} y1={-0.85 * M} x2={-0.25 * M} y2={0} stroke="#5d4a3a" strokeWidth={4} />
                  </g>
                ))}
                {[-0.9, -0.45, 0, 0.45, 0.9].map((cx, k) => (
                  <ellipse key={k} cx={cx * M} cy={-0.45 * M} rx={0.34 * M} ry={0.28 * M} fill="none" stroke={INK} strokeWidth={5} />
                ))}
              </g>
            );
          },
        });
      }
      for (const [i, [tx, tz]] of [[-4.8, -6.5], [4.6, -8.0]].entries()) {
        out.push({
          key: `btree_${i}`,
          z: tz,
          render: (cam) => {
            const p = projectPoint(tx, 0, tz, cam);
            if (!p.visible) return null;
            return (
              <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
                <ContactShadow2D rx={0.75 * M} ry={0.16 * M} opacity={0.36} />
                <polygon points={`${-0.22 * M},0 ${-0.16 * M},${-2.1 * M} ${0.06 * M},${-2.4 * M} ${0.18 * M},${-1.9 * M} ${0.22 * M},0`} fill="#4a3c30" stroke={INK} strokeWidth={7} />
                <line x1={-0.08 * M} y1={-1.4 * M} x2={-0.75 * M} y2={-1.85 * M} stroke={INK} strokeWidth={10} strokeLinecap="round" />
                <line x1={0.08 * M} y1={-1.1 * M} x2={0.68 * M} y2={-1.45 * M} stroke={INK} strokeWidth={9} strokeLinecap="round" />
              </g>
            );
          },
        });
      }
      break;
    }

    case "bridge": {
      out.push({
        key: "env_bridge_truss",
        z: -5.5,
        render: (cam) => {
          const p = projectPoint(0, 0, -5.5, cam);
          if (!p.visible) return null;
          return (
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${(p.scale * 1.15).toFixed(4)})`}>
              <Prop2D
                pr={{ type: "bridge_span", params: { color: accent }, x: 0, y: 0, z: -5.5, scale: 1.15, rotY: 0 }}
                tSec={tSec}
                u={u}
                particlesScale={particlesScale}
                seed={seed}
                snow={isSnowy}
                wet={isWet}
              />
            </g>
          );
        },
      });
      break;
    }

    case "burning_structure": {
      out.push({
        key: "burning_hut",
        z: -4.5,
        isFireSource: true,
        render: (cam) => {
          const p = projectPoint(0, 0, -4.5, cam);
          if (!p.visible) return null;
          const glowPulse = 0.72 + 0.2 * Math.sin(tSec * 11 + seed);
          return (
            <g transform={`translate(${p.sx.toFixed(1)}, ${p.sy.toFixed(1)}) scale(${p.scale.toFixed(4)})`}>
              {/* Ground contact shadow under burning hut */}
              <ContactShadow2D rx={2.75 * M} ry={0.42 * M} opacity={0.44} />
              {/* Warm firelight ground spill in front of doorway & windows */}
              <ellipse cx={0} cy={0.14 * M} rx={3.3 * M} ry={0.62 * M} fill="#ff8424" opacity={(0.26 * glowPulse).toFixed(2)} />

              {/* Warm-to-neutral smoke plumes rising behind structure */}
              <Smoke2D x={-0.8 * M} y={-2.8 * M} size={1.15 * M} wind={0.42} seed={seed + 3} t={tSec} particlesScale={particlesScale} dark />
              <Smoke2D x={0.7 * M} y={-2.6 * M} size={1.3 * M} wind={0.42} seed={seed + 7} t={tSec} particlesScale={particlesScale} dark />

              {/* Back flames above roof */}
              <Fire2D x={0.55 * M} y={-2.55 * M} size={1.45 * M} wind={0.28} seed={seed + 9} t={tSec} particlesScale={particlesScale} />

              {/* Hut structure geometry */}
              <rect x={-2.4 * M} y={-2.2 * M} width={4.8 * M} height={2.2 * M} fill={accent ?? "#78604d"} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
              {/* Charred timber corner posts & lintels */}
              <rect x={-2.4 * M} y={-2.2 * M} width={0.24 * M} height={2.2 * M} fill="#3d3128" stroke={INK} strokeWidth={5} />
              <rect x={2.16 * M} y={-2.2 * M} width={0.24 * M} height={2.2 * M} fill="#3d3128" stroke={INK} strokeWidth={5} />

              {/* Door & window openings with glowing fiery interior bounce */}
              <rect x={-0.42 * M} y={-1.45 * M} width={0.84 * M} height={1.45 * M} fill="#3a160c" stroke={INK} strokeWidth={6} />
              <rect x={-1.75 * M} y={-1.55 * M} width={0.78 * M} height={0.72 * M} fill="#4a1c0e" stroke={INK} strokeWidth={6} />
              <rect x={0.97 * M} y={-1.55 * M} width={0.78 * M} height={0.72 * M} fill="#4a1c0e" stroke={INK} strokeWidth={6} />

              {/* Warm orange rim/edge bounce on door jambs, window sills & wall masonry around flames */}
              <g fill="none" stroke="#ff8d2c" strokeLinecap="round" opacity={glowPulse.toFixed(2)}>
                <path d={`M ${-0.48 * M} 0 L ${-0.48 * M} ${-1.5 * M} L ${0.48 * M} ${-1.5 * M} L ${0.48 * M} 0`} strokeWidth={8} />
                <rect x={-1.8 * M} y={-1.6 * M} width={0.88 * M} height={0.82 * M} strokeWidth={6} />
                <rect x={0.92 * M} y={-1.6 * M} width={0.88 * M} height={0.82 * M} strokeWidth={6} />
                <line x1={-2.16 * M} y1={-2.12 * M} x2={-2.16 * M} y2={0} strokeWidth={5} opacity={0.55} />
                <line x1={2.16 * M} y1={-2.12 * M} x2={2.16 * M} y2={0} strokeWidth={5} opacity={0.55} />
              </g>

              {/* Pitched roof with warm firelit underside eave */}
              <polygon points={`${-2.8 * M},${-2.15 * M} 0,${-3.5 * M} ${2.8 * M},${-2.15 * M}`} fill="#4d3b32" stroke={INK} strokeWidth={8} strokeLinejoin="round" />
              <line x1={-2.65 * M} y1={-2.18 * M} x2={2.65 * M} y2={-2.18 * M} stroke="#ff8c28" strokeWidth={7} opacity={(0.75 * glowPulse).toFixed(2)} />
              <line x1={-2.6 * M} y1={-2.26 * M} x2={0} y2={-3.42 * M} stroke="#ff9a36" strokeWidth={5} opacity={0.55} />

              {/* Multi-tongue flames in doorway, windows, and roof breach */}
              <Fire2D x={-1.36 * M} y={-0.85 * M} size={0.88 * M} wind={0.22} seed={seed + 13} t={tSec} particlesScale={particlesScale} />
              <Fire2D x={1.36 * M} y={-0.85 * M} size={0.85 * M} wind={0.25} seed={seed + 17} t={tSec} particlesScale={particlesScale} />
              <Fire2D x={0} y={-0.08 * M} size={1.28 * M} wind={0.18} seed={seed + 23} t={tSec} particlesScale={particlesScale} />
              <Fire2D x={-0.9 * M} y={-2.25 * M} size={1.18 * M} wind={0.3} seed={seed + 31} t={tSec} particlesScale={particlesScale} />
            </g>
          );
        },
      });
      break;
    }

    default:
      break;
  }

  return out;
};

// ---------------------------------------------------------------- BLURRED DARK FOREGROUND FRAMING (1.35x near parallax)
export const EnvForeground2D: React.FC<{
  env: EnvParams;
  tod?: TimeOfDay;
  framing?: "wide" | "medium" | "close";
  tSec: number;
  cam?: Camera2D;
}> = ({ env, tod = "day", framing = "wide", tSec, cam }) => {
  const kind = env.kind;
  if (kind === "tent_interior") {
    const sway = clothFlutter(tSec, 4, 6);
    return (
      <g transform={cam?.layers.near.transform}>
        <polygon points={`-420,-420 72,-420 ${46 + sway},2320 -420,2320`} fill="#495032" stroke={INK} strokeWidth={8} />
        <polygon points={`1500,-420 1008,-420 ${1034 + sway},2320 1500,2320`} fill="#495032" stroke={INK} strokeWidth={8} />
      </g>
    );
  }
  if (kind === "command_room" || framing === "close") return null;

  const isWide = framing === "wide";
  const sw = hairSway(tSec, 9, 6);
  const sw2 = hairSway(tSec, 15, 5);
  const darkCol = mix("#0d1016", SKY[tod].top, 0.14);
  const op = isWide ? 0.88 : 0.42;

  let shapes: React.ReactNode;
  if (kind === "open_sea") {
    const wy = 1825 + 14 * Math.sin(tSec * 1.9);
    shapes = (
      <path
        d={`M -480 ${wy} Q 180 ${wy - 26} 540 ${wy + 8} T 1560 ${wy - 12} L 1560 2320 L -480 2320 Z`}
        fill={darkCol}
      />
    );
  } else if (kind === "forest" || kind === "village" || kind === "bridge" || kind === "coast") {
    shapes = (
      <g fill={darkCol}>
        <path d={`M -340 2280 L -340 1630 L ${28 + sw} 1668 L 54 1712 L ${108 + sw2} 1742 L 135 1795 L ${192 + sw} 1842 L 245 1908 L 315 2280 Z`} />
        <path d={`M 1420 2280 L 1420 1640 L ${1052 + sw2} 1675 L 1020 1720 L ${968 + sw} 1752 L 938 1805 L ${885 + sw2} 1852 L 832 1915 L 765 2280 Z`} />
        {isWide && <path d={`M -340 2280 L 180 1898 L 390 ${1924 + sw * 0.3} L 680 1922 L 905 ${1896 - sw2 * 0.3} L 1420 2280 Z`} />}
      </g>
    );
  } else if (kind === "himalaya_snow" || kind === "tent_camp_snow") {
    shapes = (
      <g fill={darkCol}>
        <path d={`M -340 2280 L -340 1725 L ${12 + sw} 1755 L 75 1785 L ${142 + sw2} 1835 L 220 1895 L 330 2280 Z`} />
        <path d={`M 1420 2280 L 1420 1720 L ${1068 + sw2} 1752 L 1005 1782 L ${938 + sw} 1832 L 860 1892 L 750 2280 Z`} />
        {isWide && <path d={`M -340 2280 L 240 1905 L 540 ${1932 + sw * 0.3} L 840 1905 L 1420 2280 Z`} />}
      </g>
    );
  } else {
    shapes = (
      <g fill={darkCol}>
        <path d={`M -340 2280 L -340 1755 L ${18 + sw} 1782 L 82 1825 L ${156 + sw2} 1875 L 270 2280 Z`} />
        <path d={`M 1420 2280 L 1420 1750 L ${1062 + sw2} 1778 L 998 1820 L ${924 + sw} 1872 L 810 2280 Z`} />
        {isWide && <path d="M -340 2280 L 220 1912 L 540 1936 L 860 1912 L 1420 2280 Z" />}
      </g>
    );
  }

  return (
    <g transform={cam?.layers.near.transform} opacity={op.toFixed(2)}>
      <defs>
        <filter id="fg-edge-blur" x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur stdDeviation={isWide ? "6.5" : "5.0"} />
        </filter>
      </defs>
      <g filter="url(#fg-edge-blur)">{shapes}</g>
    </g>
  );
};
