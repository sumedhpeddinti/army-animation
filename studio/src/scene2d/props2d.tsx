// Flat-2D ink-outlined vehicles and props in world-metre scale (1 m = STAGE.ppm = 220 units; origin at ground center x=0, y=0, -y is up).
// Every prop/vehicle is legible at a glance, ink-outlined (#141018), subtly animated, supports snow/wet material cues,
// and handles unknown types safely.
import React from "react";
import type { PropPlan, VehiclePlan } from "../plan";
import { lerp } from "../engine/geo";
import { STAGE } from "./camera2d";
import { clothFlutter, Fire2D, flagWave, hairSway, INK_2D, Smoke2D, WetSpecularStreak } from "./fx2d";

import { PROP_FOOTPRINT_M, VEHICLE_FOOTPRINT_M } from "./shadows2d";

export { PROP_FOOTPRINT_M, VEHICLE_FOOTPRINT_M };

const M = STAGE.ppm; // 220 units per metre
const INK = INK_2D;

/** Outline weight hierarchy at 1080 wide: silhouette ~8 px, interior structure ~3 px, fine detail ~1.5 px */
const inkStyle = (w = 8) => ({
  stroke: INK,
  strokeWidth: w,
  strokeLinejoin: "round" as const,
  strokeLinecap: "round" as const,
});
const structStyle = (w = 3) => inkStyle(w);
const detailStyle = (w = 1.6) => inkStyle(w);

const Roundel2D: React.FC<{ cx: number; cy: number; r: number }> = ({ cx, cy, r }) => (
  <g>
    <circle cx={cx} cy={cy} r={r} fill="#FF9933" stroke={INK} strokeWidth={Math.max(2, r * 0.14)} />
    <circle cx={cx} cy={cy} r={r * 0.66} fill="#FFFFFF" />
    <circle cx={cx} cy={cy} r={r * 0.33} fill="#138808" />
  </g>
);

const Wheel2D: React.FC<{ cx: number; cy: number; r: number; spinDeg?: number }> = ({ cx, cy, r, spinDeg = 0 }) => (
  <g transform={`translate(${cx}, ${cy}) rotate(${spinDeg.toFixed(1)})`}>
    <circle cx={0} cy={0} r={r} fill="#25272b" {...inkStyle(Math.max(4, r * 0.16))} />
    <circle cx={0} cy={0} r={r * 0.56} fill="#6c7278" stroke={INK} strokeWidth={Math.max(2.5, r * 0.1)} />
    <circle cx={0} cy={0} r={r * 0.18} fill="#25272b" />
    {[0, 90].map((a) => (
      <line
        key={a}
        x1={-r * 0.42 * Math.cos((a * Math.PI) / 180)}
        y1={-r * 0.42 * Math.sin((a * Math.PI) / 180)}
        x2={r * 0.42 * Math.cos((a * Math.PI) / 180)}
        y2={r * 0.42 * Math.sin((a * Math.PI) / 180)}
        stroke={INK}
        strokeWidth={Math.max(2, r * 0.08)}
      />
    ))}
  </g>
);

// ---------------------------------------------------------------- VEHICLES
export type Vehicle2DProps = {
  v: VehiclePlan;
  tSec: number;
  u: number;
  particlesScale: number;
  sinkingHint?: boolean;
  uid: string;
  wet?: boolean;
};

export const Vehicle2D: React.FC<Vehicle2DProps> = ({ v, tSec, u, particlesScale, sinkingHint = false, uid, wet = false }) => {
  const c = v.colors ?? {};
  const marks = v.params?.markings !== false;
  const to = v.to ?? v.from;
  const moving = v.motion !== "parked" && v.motion !== "hover";
  const dir = to[0] - v.from[0] < -0.05 ? -1 : 1;
  const spinDeg = moving ? (tSec * 360 * 2.2 * dir) % 360 : 0;

  const isSinking =
    v.type === "patrol_ship" &&
    (Boolean(v.params?.sinking) || v.motion === "sinking" || /sink/i.test(String(v.params?.state ?? "")) || sinkingHint);

  switch (v.type) {
    case "patrol_ship": {
      const hull = c.body ?? "#8b949b";
      const sup = c.deck ?? "#b8c0c6";
      // Pronounced list angle & sinking drop so sinking silhouette reads immediately
      const sinkTilt = isSinking ? lerp(8, 27, u) + 1.6 * Math.sin(tSec * 2.1) : 1.1 * Math.sin(tSec * 1.1);
      const sinkDrop = isSinking ? lerp(0.35, 1.85, u) * M : 0.06 * M * Math.sin(tSec * 1.4);
      const radarW = 1.6 * M * (0.25 + 0.75 * Math.abs(Math.cos(tSec * 2.2)));
      const clipId = `ship-water-${uid}`;
      const waterlineY = 0.08 * M;
      const shipBody = (
        <g transform={`translate(0, ${sinkDrop.toFixed(1)}) rotate(${sinkTilt.toFixed(2)}, 0, ${-0.4 * M})`}>
          {/* Mast & rotating radar */}
          <line x1={-1.2 * M} y1={-5.8 * M} x2={-1.2 * M} y2={-9.2 * M} stroke={INK} strokeWidth={10} />
          <line x1={-1.2 * M} y1={-5.8 * M} x2={-1.2 * M} y2={-9.2 * M} stroke="#63686e" strokeWidth={5} />
          <line x1={-2.1 * M} y1={-7.8 * M} x2={-0.3 * M} y2={-7.8 * M} stroke={INK} strokeWidth={6} />
          <rect x={-1.2 * M - radarW / 2} y={-9.45 * M} width={radarW} height={0.35 * M} rx={4} fill="#e2e6ea" {...inkStyle(5)} />

          {/* Funnel */}
          <polygon points={`${-6.2 * M},${-3.8 * M} ${-4.8 * M},${-3.8 * M} ${-5.0 * M},${-5.9 * M} ${-6.0 * M},${-5.9 * M}`} fill={sup} {...inkStyle(7)} />
          <rect x={-6.02 * M} y={-6.0 * M} width={1.04 * M} height={0.45 * M} fill="#2a2d31" {...inkStyle(5)} />

          {/* Superstructure & bridge */}
          <rect x={-6.8 * M} y={-3.9 * M} width={7.2 * M} height={1.8 * M} rx={8} fill={sup} {...inkStyle(7)} />
          <rect x={-2.6 * M} y={-5.5 * M} width={3.6 * M} height={1.7 * M} rx={6} fill={sup} {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={-2.3 * M} y1={-5.3 * M} x2={0.7 * M} y2={-5.3 * M} width={6} />}
          {/* Bridge windows */}
          <rect x={-2.1 * M} y={-5.15 * M} width={2.8 * M} height={0.55 * M} rx={4} fill="#25323f" {...inkStyle(4)} />
          {/* Portholes */}
          {[-5.6, -4.4, -3.2, -2.0, -0.8].map((px, i) => (
            <circle key={i} cx={px * M} cy={-3.0 * M} r={0.22 * M} fill="#25323f" stroke={INK} strokeWidth={4} />
          ))}
          {/* Lifeboat on davits */}
          <ellipse cx={-3.8 * M} cy={-3.7 * M} rx={0.95 * M} ry={0.35 * M} fill="#e8732c" {...inkStyle(5)} />

          {/* Generic bow turret silhouette at rest */}
          <rect x={4.5 * M} y={-2.85 * M} width={1.4 * M} height={0.75 * M} rx={6} fill="#9aa2a8" {...inkStyle(6)} />
          <line x1={5.8 * M} y1={-2.55 * M} x2={7.9 * M} y2={-2.65 * M} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <line x1={5.8 * M} y1={-2.55 * M} x2={7.9 * M} y2={-2.65 * M} stroke="#6d7378" strokeWidth={6} strokeLinecap="round" />

          {/* Deck railings */}
          <line x1={-10.2 * M} y1={-2.55 * M} x2={9.4 * M} y2={-2.55 * M} stroke={INK} strokeWidth={4} />
          {Array.from({ length: 11 }, (_, i) => {
            const rx = (-9.8 + i * 1.9) * M;
            return <line key={i} x1={rx} y1={-2.55 * M} x2={rx} y2={-2.1 * M} stroke={INK} strokeWidth={3.5} />;
          })}

          {/* Main hull + flared bow + red waterline boot-top */}
          <polygon
            points={`${-10.6 * M},${-2.1 * M} ${11.4 * M},${-2.1 * M} ${9.8 * M},${0.45 * M} ${-10.2 * M},${0.45 * M}`}
            fill={hull}
            {...inkStyle(8)}
          />
          {wet && <WetSpecularStreak x1={-8.4 * M} y1={-1.88 * M} x2={7.8 * M} y2={-1.88 * M} width={8} opacity={0.48} />}
          <polygon
            points={`${-10.2 * M},${-0.25 * M} ${10.2 * M},${-0.25 * M} ${9.8 * M},${0.55 * M} ${-10.1 * M},${0.55 * M}`}
            fill="#7a2b2b"
            {...inkStyle(6)}
          />
          {marks && <Roundel2D cx={2.2 * M} cy={-1.15 * M} r={0.52 * M} />}
          {isSinking && <Smoke2D x={-5.5 * M} y={-6.1 * M} size={1.4 * M} wind={-0.35} seed={71} t={tSec} particlesScale={particlesScale} dark />}
        </g>
      );

      return (
        <g transform={`scale(${dir}, 1)`}>
          {isSinking ? (
            <>
              <defs>
                <clipPath id={clipId}>
                  <rect x={-16 * M} y={-14 * M} width={32 * M} height={14 * M + waterlineY} />
                </clipPath>
              </defs>
              <g clipPath={`url(#${clipId})`}>{shipBody}</g>
            </>
          ) : (
            shipBody
          )}

          {/* Crisp waterline cut & churning foam collar */}
          <line
            x1={-11.2 * M}
            y1={waterlineY}
            x2={11.2 * M}
            y2={waterlineY}
            stroke={isSinking ? "#d4eeff" : "#9dc6e3"}
            strokeWidth={isSinking ? 7 : 4.5}
            opacity={0.78}
            strokeLinecap="round"
          />

          {/* Animated bow, hull & stern foam/wake along waterline */}
          {Array.from({ length: isSinking ? 11 : 6 }, (_, i) => {
            const phase = (tSec * (isSinking ? 1.85 : 1.1) + i * 0.21) % 1;
            const wx = (isSinking ? lerp(-9.0, 9.0, i / 10) + Math.sin(tSec * 2.5 + i) * 0.35 : 9.8 - phase * 18) * M;
            const wy = waterlineY + (0.04 + 0.08 * Math.sin(tSec * 4.2 + i)) * M;
            const wr = (isSinking ? 0.72 + 0.32 * Math.sin(tSec * 3.1 + i) : 0.75 + phase * 1.1) * M;
            return (
              <ellipse
                key={`wk${i}`}
                cx={wx.toFixed(1)}
                cy={wy.toFixed(1)}
                rx={Math.max(0.2 * M, wr).toFixed(1)}
                ry={(0.14 * M).toFixed(1)}
                fill="#e2f4ff"
                stroke={INK}
                strokeWidth={3}
                opacity={(1 - phase * 0.58).toFixed(2)}
              />
            );
          })}

          {/* Sinking debris: bobbing planks, supply crate, orange life-ring & air bubbles */}
          {isSinking && (
            <g>
              {/* Floating wooden planks */}
              {[
                { bx: -7.4, by: 0.45, ang: -11, spd: 2.1, ph: 0.4 },
                { bx: 6.2, by: 0.38, ang: 14, spd: 2.5, ph: 1.9 },
                { bx: 1.8, by: 0.62, ang: -6, spd: 1.9, ph: 3.1 },
              ].map((pl, k) => {
                const bobY = pl.by * M + 0.1 * M * Math.sin(tSec * pl.spd + pl.ph);
                const driftX = pl.bx * M + Math.sin(tSec * 0.9 + pl.ph) * 0.25 * M;
                const tilt = pl.ang + 6 * Math.cos(tSec * pl.spd + pl.ph);
                return (
                  <g key={`debp_${k}`} transform={`translate(${driftX.toFixed(1)}, ${bobY.toFixed(1)}) rotate(${tilt.toFixed(1)})`}>
                    <rect x={-0.75 * M} y={-0.1 * M} width={1.5 * M} height={0.2 * M} rx={4} fill="#8b623f" {...inkStyle(4)} />
                    <line x1={-0.55 * M} y1={0} x2={0.55 * M} y2={0} stroke="#593c24" strokeWidth={3} />
                  </g>
                );
              })}
              {/* Bobbing wooden supply crate */}
              <g
                transform={`translate(${(-4.2 * M + Math.sin(tSec * 1.1) * 0.25 * M).toFixed(1)}, ${(0.52 * M + 0.1 * M * Math.sin(tSec * 2.3)).toFixed(1)}) rotate(${(8 * Math.sin(tSec * 1.8)).toFixed(1)})`}
              >
                <rect x={-0.45 * M} y={-0.38 * M} width={0.9 * M} height={0.48 * M} rx={4} fill="#967046" {...inkStyle(5)} />
                <line x1={-0.45 * M} y1={-0.38 * M} x2={0.45 * M} y2={0.1 * M} stroke="#5c4228" strokeWidth={4} />
              </g>
              {/* Bobbing orange life-ring */}
              <g
                transform={`translate(${(8.8 * M + Math.cos(tSec * 1.2) * 0.22 * M).toFixed(1)}, ${(0.55 * M + 0.08 * M * Math.cos(tSec * 2.6)).toFixed(1)})`}
              >
                <ellipse cx={0} cy={0} rx={0.42 * M} ry={0.18 * M} fill="#eb6a24" {...inkStyle(5)} />
                <ellipse cx={0} cy={0} rx={0.2 * M} ry={0.08 * M} fill="#1d4066" stroke={INK} strokeWidth={3.5} />
              </g>
              {/* Churning air bubbles rising at the submerged bow/stern */}
              {Array.from({ length: 6 }, (_, b) => {
                const cyc = (tSec * 1.4 + b * 0.19) % 1;
                const bx = (3.5 + (b % 3) * 1.4) * M + Math.sin(tSec * 4 + b) * 0.15 * M;
                const by = (0.35 - cyc * 0.45) * M;
                return (
                  <circle
                    key={`bub_${b}`}
                    cx={bx.toFixed(1)}
                    cy={by.toFixed(1)}
                    r={(0.09 * M * (1 - cyc * 0.4)).toFixed(1)}
                    fill="#dff4ff"
                    stroke={INK}
                    strokeWidth={2.5}
                    opacity={(1 - cyc).toFixed(2)}
                  />
                );
              })}
            </g>
          )}
        </g>
      );
    }

    case "transport_aircraft": {
      const b = c.body ?? "#8c949a";
      const d = c.detail ?? "#737b81";
      const parked = v.from[1] < 0.75 && (!v.to || v.to[1] < 0.75);
      const bank = moving && !parked ? -3.5 + 1.5 * Math.sin(tSec * 1.3) : 0;
      const bobY = !parked ? 0.14 * M * Math.sin(tSec * 1.8) : 0;
      const bladeScale = 0.25 + 0.75 * Math.abs(Math.sin(tSec * 22));
      return (
        <g transform={`scale(${dir}, 1) translate(0, ${bobY.toFixed(1)}) rotate(${bank.toFixed(2)})`}>
          {parked && (
            <g>
              <line x1={6.6 * M} y1={-1.1 * M} x2={6.8 * M} y2={-0.38 * M} stroke={INK} strokeWidth={12} />
              <Wheel2D cx={6.8 * M} cy={-0.38 * M} r={0.38 * M} spinDeg={spinDeg} />
              <line x1={-0.9 * M} y1={-1.1 * M} x2={-0.9 * M} y2={-0.48 * M} stroke={INK} strokeWidth={14} />
              <Wheel2D cx={-1.2 * M} cy={-0.48 * M} r={0.48 * M} spinDeg={spinDeg} />
              <Wheel2D cx={-0.2 * M} cy={-0.48 * M} r={0.48 * M} spinDeg={spinDeg} />
            </g>
          )}
          <polygon points={`${0.2 * M},${-3.4 * M} ${4.8 * M},${-4.6 * M} ${5.8 * M},${-4.3 * M} ${1.6 * M},${-2.9 * M}`} fill={d} {...inkStyle(7)} />
          <polygon points={`${-9.6 * M},${-2.9 * M} ${-11.2 * M},${-7.6 * M} ${-12.8 * M},${-7.6 * M} ${-12.2 * M},${-2.6 * M}`} fill={b} {...inkStyle(8)} />
          <polygon points={`${-11.1 * M},${-7.5 * M} ${-13.6 * M},${-7.8 * M} ${-13.2 * M},${-7.1 * M} ${-10.9 * M},${-7.0 * M}`} fill={d} {...inkStyle(6)} />
          <path
            d={`M ${-12.4 * M} ${-2.4 * M}
               L ${-7.8 * M} ${-3.45 * M}
               L ${6.8 * M} ${-3.45 * M}
               Q ${10.5 * M} ${-3.3 * M} ${11.2 * M} ${-1.7 * M}
               Q ${10.4 * M} ${-0.9 * M} ${6.6 * M} ${-0.9 * M}
               L ${-7.2 * M} ${-0.9 * M}
               L ${-12.4 * M} ${-1.95 * M} Z`}
            fill={b}
            {...inkStyle(8)}
          />
          {wet && <WetSpecularStreak x1={-6.5 * M} y1={-3.25 * M} x2={6.8 * M} y2={-3.25 * M} width={10} opacity={0.55} />}
          <rect x={-2.4 * M} y={-1.35 * M} width={4.2 * M} height={0.68 * M} rx={16} fill={d} {...inkStyle(6)} />
          <polygon points={`${7.4 * M},${-3.0 * M} ${9.6 * M},${-2.75 * M} ${10.1 * M},${-2.1 * M} ${7.4 * M},${-2.1 * M}`} fill="#25323f" {...inkStyle(5)} />
          {[-4.2, -2.0, 0.2, 2.4, 4.6].map((wx, i) => (
            <rect key={i} x={wx * M} y={-2.45 * M} width={0.42 * M} height={0.44 * M} rx={4} fill="#25323f" stroke={INK} strokeWidth={4} />
          ))}
          <polygon points={`${-1.4 * M},${-3.25 * M} ${4.0 * M},${-3.35 * M} ${2.2 * M},${-2.25 * M} ${-2.4 * M},${-2.3 * M}`} fill={b} {...inkStyle(7)} />
          {[0.4, 2.8].map((ex, i) => (
            <g key={i}>
              <rect x={(ex - 0.6) * M} y={-2.85 * M} width={2.3 * M} height={0.78 * M} rx={10} fill={d} {...inkStyle(6)} />
              <polygon points={`${(ex + 1.7) * M},${-2.78 * M} ${(ex + 2.25) * M},${-2.46 * M} ${(ex + 1.7) * M},${-2.14 * M}`} fill="#2a2d31" {...inkStyle(4)} />
              <ellipse cx={(ex + 2.25) * M} cy={-2.46 * M} rx={0.22 * M} ry={1.35 * M} fill="#dce3ea" opacity={0.26} stroke={INK} strokeWidth={3} />
              <line
                x1={(ex + 2.25) * M}
                y1={(-2.46 - 1.35 * bladeScale) * M}
                x2={(ex + 2.25) * M}
                y2={(-2.46 + 1.35 * bladeScale) * M}
                stroke={INK}
                strokeWidth={9}
                strokeLinecap="round"
              />
            </g>
          ))}
          {marks && <Roundel2D cx={-6.4 * M} cy={-2.15 * M} r={0.62 * M} />}
        </g>
      );
    }

    case "fighter_jet": {
      const b = c.body ?? "#7f8a93";
      const d = c.detail ?? "#6b757d";
      const parked = v.from[1] < 0.75 && (!v.to || v.to[1] < 0.75);
      const bobY = !parked ? 0.12 * M * Math.sin(tSec * 2.4) : 0;
      const glowW = (1.1 + 0.35 * Math.sin(tSec * 24)) * M;
      return (
        <g transform={`scale(${dir}, 1) translate(0, ${bobY.toFixed(1)})`}>
          {parked && (
            <g>
              <line x1={3.6 * M} y1={-1.1 * M} x2={3.6 * M} y2={-0.3 * M} stroke={INK} strokeWidth={10} />
              <Wheel2D cx={3.6 * M} cy={-0.3 * M} r={0.28 * M} spinDeg={spinDeg} />
              <line x1={-2.2 * M} y1={-1.1 * M} x2={-2.2 * M} y2={-0.36 * M} stroke={INK} strokeWidth={10} />
              <Wheel2D cx={-2.2 * M} cy={-0.36 * M} r={0.36 * M} spinDeg={spinDeg} />
            </g>
          )}
          {!parked && (
            <g>
              <polygon points={`${-6.0 * M},${-1.65 * M} ${-6.0 * M},${-1.15 * M} ${(-6.2 * M - glowW)},${-1.4 * M}`} fill="#f28c28" opacity={0.8} />
              <line x1={-7.5 * M} y1={-1.4 * M} x2={-13.5 * M} y2={-1.4 * M} stroke="#edf4fa" strokeWidth={8} strokeDasharray="36 22" opacity={0.55} />
            </g>
          )}
          <polygon points={`${-2.1 * M},${-1.85 * M} ${-4.5 * M},${-4.25 * M} ${-5.4 * M},${-4.25 * M} ${-5.1 * M},${-1.75 * M}`} fill={b} {...inkStyle(7)} />
          <path
            d={`M ${-5.6 * M} ${-1.85 * M}
               L ${4.2 * M} ${-1.85 * M}
               L ${7.4 * M} ${-1.42 * M}
               L ${4.2 * M} ${-0.95 * M}
               L ${-5.6 * M} ${-0.95 * M} Z`}
            fill={b}
            {...inkStyle(7)}
          />
          {wet && <WetSpecularStreak x1={-4.8 * M} y1={-1.72 * M} x2={4.0 * M} y2={-1.72 * M} width={7} />}
          <polygon points={`${4.4 * M},${-1.82 * M} ${7.4 * M},${-1.42 * M} ${4.4 * M},${-0.98 * M}`} fill={d} {...inkStyle(6)} />
          <line x1={7.4 * M} y1={-1.42 * M} x2={8.4 * M} y2={-1.42 * M} stroke={INK} strokeWidth={5} />
          <path d={`M ${1.5 * M} ${-1.85 * M} Q ${3.0 * M} ${-2.65 * M} ${4.4 * M} ${-1.82 * M} Z`} fill="#25323f" {...inkStyle(6)} />
          <polygon points={`${1.4 * M},${-1.42 * M} ${-3.8 * M},${-0.55 * M} ${-4.8 * M},${-1.35 * M}`} fill={d} {...inkStyle(6)} />
          <rect x={0.4 * M} y={-1.45 * M} width={1.6 * M} height={0.52 * M} rx={5} fill={d} {...inkStyle(5)} />
          <rect x={-6.1 * M} y={-1.72 * M} width={0.55 * M} height={0.64 * M} fill="#2a2d31" {...inkStyle(5)} />
          {marks && <Roundel2D cx={-2.6 * M} cy={-1.42 * M} r={0.38 * M} />}
        </g>
      );
    }

    case "helicopter": {
      const b = c.body ?? "#5f6b4e";
      const d = c.detail ?? "#4b5540";
      const hoverY = v.motion === "hover" ? 0.22 * M * Math.sin(tSec * 2.0) : 0;
      const pitch = v.motion === "flyby" ? 5 : v.motion === "hover" ? 2 * Math.sin(tSec * 1.4) : 0;
      const rotorW = 4.6 * M * (0.2 + 0.8 * Math.abs(Math.cos(tSec * 18)));
      const tailRot = (tSec * 720) % 360;
      return (
        <g transform={`scale(${dir}, 1) translate(0, ${hoverY.toFixed(1)}) rotate(${pitch.toFixed(2)})`}>
          <line x1={-1.1 * M} y1={-0.75 * M} x2={-1.4 * M} y2={-0.1 * M} stroke={INK} strokeWidth={12} />
          <line x1={1.1 * M} y1={-0.75 * M} x2={1.3 * M} y2={-0.1 * M} stroke={INK} strokeWidth={12} />
          <path d={`M ${-2.1 * M} ${-0.1 * M} L ${2.3 * M} ${-0.1 * M} Q ${2.8 * M} ${-0.1 * M} ${2.95 * M} ${-0.38 * M}`} fill="none" stroke={INK} strokeWidth={14} strokeLinecap="round" />
          <polygon points={`${-1.2 * M},${-2.1 * M} ${-6.1 * M},${-2.15 * M} ${-6.1 * M},${-1.7 * M} ${-1.2 * M},${-1.25 * M}`} fill={b} {...inkStyle(7)} />
          <polygon points={`${-5.4 * M},${-2.0 * M} ${-6.6 * M},${-3.4 * M} ${-7.1 * M},${-3.3 * M} ${-6.2 * M},${-1.8 * M}`} fill={d} {...inkStyle(6)} />
          <path
            d={`M ${-2.0 * M} ${-2.3 * M}
               Q ${0.2 * M} ${-2.65 * M} ${2.5 * M} ${-2.25 * M}
               Q ${3.45 * M} ${-1.65 * M} ${2.85 * M} ${-0.85 * M}
               L ${-1.5 * M} ${-0.75 * M}
               Q ${-2.4 * M} ${-1.1 * M} ${-2.0 * M} ${-2.3 * M} Z`}
            fill={b}
            {...inkStyle(8)}
          />
          {wet && <WetSpecularStreak x1={-1.5 * M} y1={-2.38 * M} x2={2.2 * M} y2={-2.25 * M} width={7} />}
          <rect x={-1.2 * M} y={-2.85 * M} width={2.3 * M} height={0.55 * M} rx={10} fill={d} {...inkStyle(6)} />
          <line x1={0.2 * M} y1={-2.85 * M} x2={0.2 * M} y2={-3.45 * M} stroke={INK} strokeWidth={14} />
          <ellipse cx={0.2 * M} cy={-3.45 * M} rx={4.6 * M} ry={0.22 * M} fill="#25282b" opacity={0.22} />
          <line x1={0.2 * M - rotorW} y1={-3.45 * M} x2={0.2 * M + rotorW} y2={-3.45 * M} stroke={INK} strokeWidth={13} strokeLinecap="round" />
          <rect x={-0.1 * M} y={-3.6 * M} width={0.6 * M} height={0.28 * M} rx={6} fill="#2a2d31" {...inkStyle(4)} />
          <g transform={`translate(${-6.55 * M}, ${-2.85 * M}) rotate(${tailRot.toFixed(1)})`}>
            <line x1={0} y1={-0.68 * M} x2={0} y2={0.68 * M} stroke={INK} strokeWidth={10} strokeLinecap="round" />
            <circle cx={0} cy={0} r={0.14 * M} fill="#2a2d31" stroke={INK} strokeWidth={4} />
          </g>
          <path d={`M ${1.55 * M} ${-2.25 * M} Q ${3.0 * M} ${-1.85 * M} ${2.8 * M} ${-1.15 * M} L ${1.55 * M} ${-1.25 * M} Z`} fill="#25323f" {...inkStyle(5)} />
          <rect x={0.25 * M} y={-1.95 * M} width={0.85 * M} height={0.58 * M} rx={6} fill="#25323f" {...inkStyle(4)} />
          {marks && <Roundel2D cx={-0.9 * M} cy={-1.55 * M} r={0.38 * M} />}
        </g>
      );
    }

    case "truck": {
      const b = c.body ?? "#5c6a45";
      const cv = c.canvas ?? "#6e7a52";
      const vib = moving ? 0.03 * M * Math.sin(tSec * 24) : 0;
      return (
        <g transform={`scale(${dir}, 1) translate(0, ${vib.toFixed(1)})`}>
          <rect x={-3.6 * M} y={-0.9 * M} width={7.2 * M} height={0.35 * M} fill="#2a2d31" {...inkStyle(6)} />
          <path d={`M ${-3.6 * M} ${-1.25 * M} L ${-3.6 * M} ${-3.15 * M} Q ${-1.1 * M} ${-3.5 * M} ${1.35 * M} ${-3.15 * M} L ${1.35 * M} ${-1.25 * M} Z`} fill={cv} {...inkStyle(7)} />
          {[-2.8, -1.5, -0.2, 0.9].map((rx, i) => (
            <line key={i} x1={rx * M} y1={-3.3 * M} x2={rx * M} y2={-1.25 * M} stroke="#4b563a" strokeWidth={6} />
          ))}
          {wet && <WetSpecularStreak x1={-3.2 * M} y1={-3.22 * M} x2={1.0 * M} y2={-3.15 * M} width={8} />}
          <rect x={-3.7 * M} y={-1.4 * M} width={5.1 * M} height={0.55 * M} fill={b} {...inkStyle(6)} />
          <polygon points={`${1.55 * M},${-2.9 * M} ${3.15 * M},${-2.9 * M} ${3.55 * M},${-1.95 * M} ${4.35 * M},${-1.75 * M} ${4.35 * M},${-0.9 * M} ${1.55 * M},${-0.9 * M}`} fill={b} {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={1.7 * M} y1={-2.75 * M} x2={3.05 * M} y2={-2.75 * M} width={6} />}
          <polygon points={`${2.3 * M},${-2.7 * M} ${3.1 * M},${-2.7 * M} ${3.4 * M},${-1.95 * M} ${2.3 * M},${-1.95 * M}`} fill="#25323f" {...inkStyle(5)} />
          <rect x={4.2 * M} y={-1.05 * M} width={0.35 * M} height={0.28 * M} fill="#2a2d31" {...inkStyle(4)} />
          <circle cx={4.25 * M} cy={-1.42 * M} r={0.14 * M} fill="#f4e49c" stroke={INK} strokeWidth={4} />
          <Wheel2D cx={-2.6 * M} cy={-0.55 * M} r={0.55 * M} spinDeg={spinDeg} />
          <Wheel2D cx={-1.0 * M} cy={-0.55 * M} r={0.55 * M} spinDeg={spinDeg} />
          <Wheel2D cx={2.9 * M} cy={-0.55 * M} r={0.55 * M} spinDeg={spinDeg} />
        </g>
      );
    }

    case "jeep": {
      const b = c.body ?? "#5c6a45";
      const vib = moving ? 0.03 * M * Math.sin(tSec * 22) : 0;
      return (
        <g transform={`scale(${dir}, 1) translate(0, ${vib.toFixed(1)})`}>
          <Wheel2D cx={-1.95 * M} cy={-1.0 * M} r={0.38 * M} spinDeg={0} />
          <rect x={-1.15 * M} y={-1.65 * M} width={0.75 * M} height={0.55 * M} rx={4} fill="#4a5539" {...inkStyle(5)} />
          <rect x={0.0 * M} y={-1.65 * M} width={0.45 * M} height={0.55 * M} rx={4} fill="#4a5539" {...inkStyle(5)} />
          <line x1={0.55 * M} y1={-1.25 * M} x2={0.3 * M} y2={-2.05 * M} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <line x1={0.55 * M} y1={-1.25 * M} x2={0.3 * M} y2={-2.05 * M} stroke="#88a2b8" strokeWidth={5} />
          <polygon points={`${-1.75 * M},${-1.25 * M} ${0.45 * M},${-1.25 * M} ${0.65 * M},${-1.45 * M} ${1.78 * M},${-1.35 * M} ${1.78 * M},${-0.55 * M} ${-1.75 * M},${-0.55 * M}`} fill={b} {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={0.75 * M} y1={-1.32 * M} x2={1.65 * M} y2={-1.28 * M} width={6} />}
          <circle cx={1.72 * M} cy={-1.05 * M} r={0.14 * M} fill="#f4e49c" stroke={INK} strokeWidth={4} />
          <Wheel2D cx={-1.15 * M} cy={-0.44 * M} r={0.44 * M} spinDeg={spinDeg} />
          <Wheel2D cx={1.15 * M} cy={-0.44 * M} r={0.44 * M} spinDeg={spinDeg} />
        </g>
      );
    }

    default: {
      const b = c.body ?? "#6b747a";
      return (
        <g transform={`scale(${dir}, 1)`}>
          <rect x={-1.8 * M} y={-1.3 * M} width={3.6 * M} height={0.9 * M} rx={12} fill={b} {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={-1.4 * M} y1={-1.18 * M} x2={1.4 * M} y2={-1.18 * M} width={6} />}
          <rect x={-0.9 * M} y={-1.85 * M} width={1.8 * M} height={0.6 * M} rx={8} fill="#3c4650" {...inkStyle(5)} />
          <Wheel2D cx={-1.1 * M} cy={-0.38 * M} r={0.38 * M} spinDeg={spinDeg} />
          <Wheel2D cx={1.1 * M} cy={-0.38 * M} r={0.38 * M} spinDeg={spinDeg} />
        </g>
      );
    }
  }
};

// ---------------------------------------------------------------- PROPS
export type Prop2DProps = {
  pr: PropPlan;
  tSec: number;
  u: number;
  particlesScale: number;
  seed?: number;
  snow?: boolean;
  wet?: boolean;
};

export const Prop2D: React.FC<Prop2DProps> = ({ pr, tSec, particlesScale, seed = 1, snow = false, wet = false }) => {
  const params = pr.params ?? {};
  const flip = Math.cos(pr.rotY ?? 0) < 0 ? -1 : 1;
  const hasSnow = Boolean(params.snow) || snow;

  switch (pr.type) {
    case "flag_india": {
      const H = (params.poleHeight as number) ?? 5;
      const fw = 1.8 * M;
      const fh = 1.2 * M;
      const wv = flagWave(fw, fh, tSec, 1.0, 14);
      const poleTopY = -H * M;
      const flagTopY = poleTopY + 0.12 * M;
      return (
        <g>
          <rect x={-0.55 * M} y={-0.25 * M} width={1.1 * M} height={0.25 * M} rx={4} fill="#b8b2a4" {...inkStyle(6)} />
          <rect x={-0.38 * M} y={-0.45 * M} width={0.76 * M} height={0.22 * M} rx={3} fill="#cfc9ba" {...inkStyle(5)} />
          {wet && <WetSpecularStreak x1={-0.3 * M} y1={-0.38 * M} x2={0.3 * M} y2={-0.38 * M} width={4} />}
          <line x1={0} y1={-0.45 * M} x2={0} y2={poleTopY} stroke={INK} strokeWidth={16} strokeLinecap="round" />
          <line x1={0} y1={-0.45 * M} x2={0} y2={poleTopY} stroke="#e3e5e8" strokeWidth={8} strokeLinecap="round" />
          <circle cx={0} cy={poleTopY - 0.08 * M} r={0.12 * M} fill="#e4be4a" stroke={INK} strokeWidth={5} />
          <g transform={`translate(${0.04 * M}, ${flagTopY.toFixed(1)})`}>
            {wv.bandPaths.map((b, i) => (
              <path key={i} d={b.d} fill={b.color} stroke="none" />
            ))}
            <g transform={`rotate(${wv.chakra.tiltDeg.toFixed(2)}, ${wv.chakra.cx.toFixed(1)}, ${wv.chakra.cy.toFixed(1)})`}>
              <circle
                cx={wv.chakra.cx}
                cy={wv.chakra.cy}
                r={wv.chakra.r - wv.chakra.rimWidth / 2}
                fill="none"
                stroke={wv.flagColors.navy}
                strokeWidth={wv.chakra.rimWidth}
              />
              {wv.chakra.spokes.map((sp, i) => (
                <line
                  key={i}
                  x1={sp.x1}
                  y1={sp.y1}
                  x2={sp.x2}
                  y2={sp.y2}
                  stroke={wv.flagColors.navy}
                  strokeWidth={Math.max(1.5, wv.chakra.r * 0.05)}
                  strokeLinecap="round"
                />
              ))}
              <circle cx={wv.chakra.cx} cy={wv.chakra.cy} r={wv.chakra.hubR} fill={wv.flagColors.navy} />
            </g>
            <path d={wv.outlineD} fill="none" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          </g>
        </g>
      );
    }

    case "tent": {
      const col = (params.color as string) ?? "#6f7a52";
      const roofCol = "#7d885c";
      const flapSway = clothFlutter(tSec, seed + 3, 6);
      return (
        <g transform={`scale(${flip}, 1)`}>
          <line x1={-2.5 * M} y1={-1.3 * M} x2={-3.5 * M} y2={0} stroke={INK} strokeWidth={7} strokeLinecap="round" />
          <line x1={-2.5 * M} y1={-1.3 * M} x2={-3.5 * M} y2={0} stroke="#c8be9e" strokeWidth={3} strokeLinecap="round" />
          <line x1={2.5 * M} y1={-1.3 * M} x2={3.5 * M} y2={0} stroke={INK} strokeWidth={7} strokeLinecap="round" />
          <line x1={2.5 * M} y1={-1.3 * M} x2={3.5 * M} y2={0} stroke="#c8be9e" strokeWidth={3} strokeLinecap="round" />
          <rect x={-3.58 * M} y={-0.16 * M} width={0.14 * M} height={0.18 * M} fill="#4a3a2a" stroke={INK} strokeWidth={3} />
          <rect x={3.44 * M} y={-0.16 * M} width={0.14 * M} height={0.18 * M} fill="#4a3a2a" stroke={INK} strokeWidth={3} />
          <polygon points={`${-2.5 * M},0 ${-2.5 * M},${-1.3 * M} 0,${-2.9 * M} ${2.5 * M},${-1.3 * M} ${2.5 * M},0`} fill={col} {...inkStyle(8)} />
          {/* Slight right shadow panel on tent wall */}
          <polygon points={`0,${-2.9 * M} ${2.5 * M},${-1.3 * M} ${2.5 * M},0 0,0`} fill="#1c222a" opacity={0.1} />
          <polygon points={`${-2.6 * M},${-1.26 * M} 0,${-2.92 * M} ${2.6 * M},${-1.26 * M} ${2.5 * M},${-1.38 * M} 0,${-3.02 * M} ${-2.5 * M},${-1.38 * M}`} fill={roofCol} {...structStyle(3.2)} />
          {hasSnow && (
            <g>
              {/* Lit snow cap left + cool blue shadow snow cap right */}
              <path
                d={`M ${-2.58 * M} ${-1.34 * M} L 0 ${-3.0 * M} L 0 ${-2.52 * M} Q ${-1.2 * M} ${-1.82 * M} ${-2.58 * M} ${-1.34 * M} Z`}
                fill="#f2f7fd"
                {...inkStyle(5)}
              />
              <path
                d={`M 0 ${-3.0 * M} L ${2.58 * M} ${-1.34 * M} Q ${1.2 * M} ${-1.82 * M} 0 ${-2.52 * M} Z`}
                fill="#c7daee"
                {...inkStyle(5)}
              />
              {/* Snow drift banks along tent base */}
              <path d={`M ${-2.75 * M} 0 Q ${-2.1 * M} ${-0.25 * M} ${-1.2 * M} 0 Z`} fill="#e9f2fb" stroke={INK} strokeWidth={3.5} />
              <path d={`M ${1.15 * M} 0 Q ${2.0 * M} ${-0.26 * M} ${2.75 * M} 0 Z`} fill="#c8dcee" stroke={INK} strokeWidth={3.5} />
            </g>
          )}
          {wet && <WetSpecularStreak x1={-2.1 * M} y1={-1.65 * M} x2={-0.3 * M} y2={-2.82 * M} width={7} />}
          <polygon points={`${-0.78 * M},0 ${-0.62 * M},${-2.05 * M} ${0.62 * M},${-2.05 * M} ${0.78 * M},0`} fill="#1d1b16" {...inkStyle(6)} />
          <path d={`M ${-0.62 * M} ${-2.05 * M} Q ${(-0.98 * M + flapSway)} ${-1.0 * M} ${-0.84 * M} 0 L ${-0.66 * M} 0 Z`} fill="#596342" {...inkStyle(5)} />
          <path d={`M ${0.62 * M} ${-2.05 * M} Q ${(0.98 * M + flapSway)} ${-1.0 * M} ${0.84 * M} 0 L ${0.66 * M} 0 Z`} fill="#596342" {...inkStyle(5)} />
          <circle cx={0} cy={-2.98 * M} r={0.11 * M} fill="#4a3a2a" stroke={INK} strokeWidth={4} />
        </g>
      );
    }

    case "bell_tent": {
      const col = (params.color as string) ?? "#6f7a52";
      const flap = clothFlutter(tSec, seed + 5, 5);
      return (
        <g>
          <line x1={0} y1={-2.5 * M} x2={0} y2={-2.2 * M} stroke={INK} strokeWidth={8} />
          <circle cx={0} cy={-2.55 * M} r={0.09 * M} fill="#4a3a2a" stroke={INK} strokeWidth={4} />
          <polygon points={`${-1.85 * M},0 ${-1.8 * M},${-0.55 * M} 0,${-2.3 * M} ${1.8 * M},${-0.55 * M} ${1.85 * M},0`} fill={col} {...inkStyle(7)} />
          <polygon points={`0,${-2.3 * M} ${1.8 * M},${-0.55 * M} ${1.85 * M},0 0,0`} fill="#1c222a" opacity={0.1} />
          {hasSnow && (
            <g>
              <polygon points={`${-1.35 * M},${-0.95 * M} 0,${-2.3 * M} 0,${-1.45 * M}`} fill="#f2f7fd" {...inkStyle(4)} />
              <polygon points={`0,${-2.3 * M} ${1.35 * M},${-0.95 * M} 0,${-1.45 * M}`} fill="#c6d9ee" {...inkStyle(4)} />
            </g>
          )}
          {wet && <WetSpecularStreak x1={-1.2 * M} y1={-1.05 * M} x2={-0.15 * M} y2={-2.1 * M} width={6} />}
          <polygon points={`${-0.38 * M},0 ${(flap * 0.5)},${-1.25 * M} ${0.38 * M},0`} fill="#2a2d24" {...inkStyle(5)} />
        </g>
      );
    }

    case "crates": {
      const sway = clothFlutter(tSec, seed, 2.2);
      return (
        <g transform={`scale(${flip}, 1)`}>
          <rect x={-0.6 * M} y={-0.8 * M} width={1.0 * M} height={0.8 * M} fill="#8a6a42" {...inkStyle(8)} />
          <line x1={-0.6 * M} y1={-0.8 * M} x2={0.4 * M} y2={0} stroke="#63492b" strokeWidth={2.4} />
          <line x1={-0.6 * M} y1={-0.4 * M} x2={0.4 * M} y2={-0.4 * M} {...structStyle(3.2)} />
          <rect x={-0.25 * M} y={-0.6 * M} width={0.3 * M} height={0.32 * M} fill="#e9e2d0" {...detailStyle(1.8)} />
          <rect x={0.42 * M} y={-0.7 * M} width={0.88 * M} height={0.7 * M} fill="#7d5f3b" {...inkStyle(8)} />
          <line x1={0.42 * M} y1={-0.7 * M} x2={1.3 * M} y2={0} stroke="#574026" strokeWidth={2.4} />
          <rect x={-0.1 * M} y={-1.38 * M} width={0.84 * M} height={0.6 * M} fill="#96754b" {...inkStyle(8)} />
          <line x1={-0.1 * M} y1={-1.08 * M} x2={0.74 * M} y2={-1.08 * M} stroke="#5d462b" strokeWidth={1.8} />
          {hasSnow && (
            <g>
              <path d={`M ${-0.15 * M} ${-1.38 * M} Q ${0.32 * M} ${-1.56 * M} ${0.78 * M} ${-1.38 * M} L ${0.78 * M} ${-1.26 * M} Q ${0.3 * M} ${-1.22 * M} ${-0.15 * M} ${-1.28 * M} Z`} fill="#eff6fd" {...inkStyle(4)} />
              <path d={`M ${0.42 * M} ${-0.72 * M} Q ${0.86 * M} ${-0.84 * M} ${1.32 * M} ${-0.7 * M} L ${1.32 * M} ${-0.62 * M} L ${0.42 * M} ${-0.62 * M} Z`} fill="#c8dcee" {...inkStyle(3.5)} />
            </g>
          )}
          {wet && <WetSpecularStreak x1={-0.02 * M} y1={-1.32 * M} x2={0.62 * M} y2={-1.32 * M} width={5} />}
          <path d={`M ${-0.6 * M} ${-0.8 * M} Q ${(-0.72 * M + sway)} ${-0.5 * M} ${-0.62 * M} ${-0.28 * M}`} fill="none" stroke="#6d7850" strokeWidth={7} strokeLinecap="round" />
        </g>
      );
    }

    case "campfire": {
      const fSize = 0.96 * M;
      return (
        <g>
          {/* Warm-to-neutral smoke column behind flames */}
          <Smoke2D x={0} y={-0.72 * M} size={0.58 * M} wind={0.38} seed={seed + 11} t={tSec} particlesScale={particlesScale} />
          {/* Charred firewood logs with warm ember highlights */}
          <g transform={`translate(0, ${-0.12 * M})`}>
            <rect x={-0.55 * M} y={-0.1 * M} width={1.1 * M} height={0.2 * M} rx={6} fill="#5c3e26" transform="rotate(-16)" {...inkStyle(5)} />
            <rect x={-0.55 * M} y={-0.1 * M} width={1.1 * M} height={0.2 * M} rx={6} fill="#4b321e" transform="rotate(15)" {...inkStyle(5)} />
            <line x1={-0.22 * M} y1={-0.08 * M} x2={0.22 * M} y2={-0.08 * M} stroke="#ff7a22" strokeWidth={5} strokeLinecap="round" opacity={0.85} />
          </g>
          {/* Multi-tongue layered fire */}
          <Fire2D x={0} y={-0.15 * M} size={fSize} wind={0.24} seed={seed + 3} t={tSec} particlesScale={particlesScale} />
          {/* Stone ring with warm inner bounce */}
          {[-0.52, -0.26, 0, 0.26, 0.52].map((sx, i) => (
            <g key={i}>
              <ellipse cx={sx * M} cy={-0.04 * M} rx={0.18 * M} ry={0.12 * M} fill={i % 2 ? "#7a7670" : "#64615c"} {...inkStyle(5)} />
              <path
                d={`M ${(sx - 0.1 * (sx >= 0 ? 1 : -0.4)) * M} ${-0.09 * M} Q ${sx * M} ${-0.13 * M} ${(sx + 0.1 * (sx <= 0 ? 1 : 0.4)) * M} ${-0.09 * M}`}
                fill="none"
                stroke="#ff9638"
                strokeWidth={3.5}
                strokeLinecap="round"
                opacity={0.75}
              />
            </g>
          ))}
        </g>
      );
    }

    case "wreath": {
      const sway = clothFlutter(tSec, seed + 9, 2.4);
      return (
        <g>
          <line x1={-0.25 * M} y1={-0.7 * M} x2={-0.42 * M} y2={0} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <line x1={-0.25 * M} y1={-0.7 * M} x2={-0.42 * M} y2={0} stroke="#5a4a3a" strokeWidth={6} strokeLinecap="round" />
          <line x1={0.25 * M} y1={-0.7 * M} x2={0.42 * M} y2={0} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <line x1={0.25 * M} y1={-0.7 * M} x2={0.42 * M} y2={0} stroke="#5a4a3a" strokeWidth={6} strokeLinecap="round" />
          <path d={`M ${-0.12 * M} ${-0.3 * M} L ${(-0.22 * M + sway)} ${0.02 * M} L ${-0.04 * M} ${-0.06 * M} Z`} fill="#c9373a" {...inkStyle(4)} />
          <path d={`M ${0.12 * M} ${-0.3 * M} L ${(0.22 * M + sway)} ${0.02 * M} L ${0.04 * M} ${-0.06 * M} Z`} fill="#c9373a" {...inkStyle(4)} />
          <circle cx={0} cy={-0.72 * M} r={0.5 * M} fill="none" stroke={INK} strokeWidth={0.34 * M} />
          <circle cx={0} cy={-0.72 * M} r={0.5 * M} fill="none" stroke="#3f6b38" strokeWidth={0.26 * M} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, i) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <circle
                key={i}
                cx={(Math.cos(rad) * 0.5 * M).toFixed(1)}
                cy={(-0.72 * M + Math.sin(rad) * 0.5 * M).toFixed(1)}
                r={0.1 * M}
                fill={i % 2 ? "#e98a2a" : "#f7efe0"}
                stroke={INK}
                strokeWidth={4}
              />
            );
          })}
        </g>
      );
    }

    case "signpost": {
      const sway = Math.sin(tSec * 2.1 + seed) * 1.4;
      return (
        <g>
          <rect x={-0.07 * M} y={-2.1 * M} width={0.14 * M} height={2.1 * M} fill="#6b4f3a" {...inkStyle(6)} />
          <g transform={`rotate(${sway.toFixed(2)}, 0, ${-1.75 * M})`}>
            <polygon points={`${-0.15 * M},${-1.95 * M} ${0.95 * M},${-1.95 * M} ${1.22 * M},${-1.75 * M} ${0.95 * M},${-1.55 * M} ${-0.15 * M},${-1.55 * M}`} fill="#d8cfb8" {...inkStyle(6)} />
            {hasSnow && <path d={`M ${-0.15 * M} ${-1.95 * M} L ${0.95 * M} ${-1.95 * M} L ${1.12 * M} ${-1.85 * M} L ${-0.15 * M} ${-1.85 * M} Z`} fill="#eff6fd" stroke={INK} strokeWidth={3} />}
            {wet && <WetSpecularStreak x1={-0.08 * M} y1={-1.9 * M} x2={0.85 * M} y2={-1.9 * M} width={4} />}
            <circle cx={0} cy={-1.75 * M} r={3.5} fill={INK} />
          </g>
        </g>
      );
    }

    case "memorial_stone": {
      return (
        <g>
          <rect x={-0.85 * M} y={-0.3 * M} width={1.7 * M} height={0.3 * M} rx={4} fill="#9c978d" {...inkStyle(7)} />
          <polygon points={`${-0.6 * M},${-0.3 * M} ${-0.52 * M},${-1.85 * M} 0,${-2.05 * M} ${0.52 * M},${-1.85 * M} ${0.6 * M},${-0.3 * M}`} fill="#c2bcb0" {...inkStyle(7)} />
          <rect x={-0.36 * M} y={-1.45 * M} width={0.72 * M} height={0.55 * M} rx={4} fill="#a9a397" stroke={INK} strokeWidth={4} />
          {hasSnow && (
            <polygon points={`${-0.52 * M},${-1.85 * M} 0,${-2.05 * M} ${0.52 * M},${-1.85 * M} 0,${-1.75 * M}`} fill="#eff6fd" stroke={INK} strokeWidth={3.5} />
          )}
          {wet && <WetSpecularStreak x1={-0.44 * M} y1={-1.75 * M} x2={-0.44 * M} y2={-0.45 * M} width={5} />}
        </g>
      );
    }

    case "bench": {
      return (
        <g>
          <rect x={-0.88 * M} y={-0.5 * M} width={0.12 * M} height={0.5 * M} fill="#3d352d" {...inkStyle(5)} />
          <rect x={0.76 * M} y={-0.5 * M} width={0.12 * M} height={0.5 * M} fill="#3d352d" {...inkStyle(5)} />
          <rect x={-1.0 * M} y={-0.58 * M} width={2.0 * M} height={0.14 * M} rx={4} fill="#8a6340" {...inkStyle(6)} />
          <rect x={-0.96 * M} y={-0.92 * M} width={1.92 * M} height={0.22 * M} rx={4} fill="#7a5636" {...inkStyle(6)} />
          {hasSnow && <rect x={-0.96 * M} y={-0.98 * M} width={1.92 * M} height={0.12 * M} rx={4} fill="#eef5fc" stroke={INK} strokeWidth={3.5} />}
          {wet && <WetSpecularStreak x1={-0.84 * M} y1={-0.88 * M} x2={0.84 * M} y2={-0.88 * M} width={4.5} />}
        </g>
      );
    }

    case "field_gun_display": {
      const col = (params.color as string) ?? "#56603f";
      return (
        <g transform={`scale(${flip}, 1)`}>
          <rect x={-2.1 * M} y={-0.32 * M} width={4.2 * M} height={0.32 * M} rx={4} fill="#b9b2a2" {...inkStyle(7)} />
          <line x1={-0.1 * M} y1={-0.92 * M} x2={-1.75 * M} y2={-0.32 * M} stroke={INK} strokeWidth={18} strokeLinecap="round" />
          <line x1={-0.1 * M} y1={-0.92 * M} x2={-1.75 * M} y2={-0.32 * M} stroke={col} strokeWidth={10} strokeLinecap="round" />
          <polygon points={`${-0.1 * M},${-1.36 * M} ${2.2 * M},${-1.45 * M} ${2.2 * M},${-1.27 * M} ${-0.1 * M},${-1.14 * M}`} fill={col} {...inkStyle(6)} />
          {wet && <WetSpecularStreak x1={0.1 * M} y1={-1.35 * M} x2={2.05 * M} y2={-1.41 * M} width={5} />}
          <polygon points={`${-0.1 * M},${-1.65 * M} ${0.25 * M},${-1.65 * M} ${0.3 * M},${-0.75 * M} ${-0.1 * M},${-0.75 * M}`} fill={col} {...inkStyle(6)} />
          <Wheel2D cx={0} cy={-0.92 * M} r={0.6 * M} />
        </g>
      );
    }

    case "medical_aid_box": {
      const gleam = 0.4 + 0.35 * Math.sin(tSec * 2.6 + seed);
      return (
        <g>
          <path d={`M ${-0.2 * M} ${-0.74 * M} L ${-0.18 * M} ${-0.92 * M} L ${0.18 * M} ${-0.92 * M} L ${0.2 * M} ${-0.74 * M}`} fill="none" stroke={INK} strokeWidth={11} strokeLinejoin="round" />
          <path d={`M ${-0.2 * M} ${-0.74 * M} L ${-0.18 * M} ${-0.92 * M} L ${0.18 * M} ${-0.92 * M} L ${0.2 * M} ${-0.74 * M}`} fill="none" stroke="#858c94" strokeWidth={5} strokeLinejoin="round" />
          <rect x={-0.55 * M} y={-0.74 * M} width={1.1 * M} height={0.74 * M} rx={8} fill="#f4f1e8" {...inkStyle(7)} />
          <rect x={-0.57 * M} y={-0.74 * M} width={1.14 * M} height={0.2 * M} rx={6} fill="#e2ded2" {...inkStyle(6)} />
          <rect x={-0.36 * M} y={-0.6 * M} width={0.14 * M} height={0.18 * M} rx={3} fill="#969ea6" {...inkStyle(4)} />
          <rect x={0.22 * M} y={-0.6 * M} width={0.14 * M} height={0.18 * M} rx={3} fill="#969ea6" {...inkStyle(4)} />
          <rect x={-0.08 * M} y={-0.46 * M} width={0.16 * M} height={0.38 * M} fill="#c92a2a" stroke={INK} strokeWidth={4} />
          <rect x={-0.19 * M} y={-0.35 * M} width={0.38 * M} height={0.16 * M} fill="#c92a2a" stroke={INK} strokeWidth={4} />
          <rect x={-0.06 * M} y={-0.44 * M} width={0.12 * M} height={0.34 * M} fill="#c92a2a" />
          <line x1={-0.44 * M} y1={-0.68 * M} x2={-0.15 * M} y2={-0.68 * M} stroke="#ffffff" strokeWidth={4} opacity={gleam.toFixed(2)} strokeLinecap="round" />
          {wet && <WetSpecularStreak x1={-0.48 * M} y1={-0.7 * M} x2={0.48 * M} y2={-0.7 * M} width={5} />}
        </g>
      );
    }

    case "lifejacket": {
      const bob = 0.04 * M * Math.sin(tSec * 2.2 + seed);
      const strap = clothFlutter(tSec, seed + 2, 5);
      return (
        <g transform={`translate(0, ${bob.toFixed(1)})`}>
          <path d={`M ${-0.18 * M} ${-0.1 * M} Q ${(-0.24 * M + strap)} ${0.06 * M} ${(-0.2 * M + strap * 1.4)} ${0.14 * M}`} fill="none" stroke="#2c2d30" strokeWidth={8} strokeLinecap="round" />
          <path d={`M ${-0.36 * M} ${-0.96 * M} Q 0 ${-1.15 * M} ${0.36 * M} ${-0.96 * M} L ${0.3 * M} ${-0.72 * M} L ${-0.3 * M} ${-0.72 * M} Z`} fill="#e06824" {...inkStyle(7)} />
          <rect x={-0.42 * M} y={-0.74 * M} width={0.36 * M} height={0.68 * M} rx={10} fill="#eb752c" {...inkStyle(7)} />
          <rect x={0.06 * M} y={-0.74 * M} width={0.36 * M} height={0.68 * M} rx={10} fill="#eb752c" {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={-0.36 * M} y1={-0.68 * M} x2={-0.14 * M} y2={-0.68 * M} width={4.5} />}
          <line x1={-0.38 * M} y1={-0.46 * M} x2={-0.1 * M} y2={-0.46 * M} stroke={INK} strokeWidth={4} />
          <line x1={0.1 * M} y1={-0.46 * M} x2={0.38 * M} y2={-0.46 * M} stroke={INK} strokeWidth={4} />
          <rect x={-0.45 * M} y={-0.34 * M} width={0.9 * M} height={0.12 * M} rx={3} fill="#2a2d31" {...inkStyle(4)} />
          <rect x={-0.08 * M} y={-0.36 * M} width={0.16 * M} height={0.16 * M} rx={2} fill="#bfc5cc" stroke={INK} strokeWidth={3.5} />
        </g>
      );
    }

    case "khukri": {
      const sheen = 0.4 + 0.4 * Math.sin(tSec * 2.0 + seed);
      return (
        <g transform={`scale(${flip}, 1)`}>
          <rect x={-0.65 * M} y={-0.12 * M} width={1.3 * M} height={0.12 * M} rx={4} fill="#4a3423" {...inkStyle(6)} />
          <rect x={-0.42 * M} y={-0.36 * M} width={0.1 * M} height={0.26 * M} fill="#5c402b" {...inkStyle(4)} />
          <rect x={0.32 * M} y={-0.36 * M} width={0.1 * M} height={0.26 * M} fill="#5c402b" {...inkStyle(4)} />
          <path d={`M ${-0.55 * M} ${-0.24 * M} Q ${0.05 * M} ${-0.2 * M} ${0.6 * M} ${-0.36 * M} L ${0.56 * M} ${-0.22 * M} Q ${0.04 * M} ${-0.08 * M} ${-0.55 * M} ${-0.12 * M} Z`} fill="#2d241f" {...inkStyle(5)} />
          <path
            d={`M ${-0.28 * M} ${-0.52 * M}
               Q ${0.15 * M} ${-0.78 * M} ${0.68 * M} ${-0.58 * M}
               Q ${0.28 * M} ${-0.36 * M} ${-0.18 * M} ${-0.44 * M}
               Q ${-0.22 * M} ${-0.41 * M} ${-0.28 * M} ${-0.45 * M} Z`}
            fill="#c9d2d9"
            {...inkStyle(6)}
          />
          <path d={`M ${-0.12 * M} ${-0.56 * M} Q ${0.2 * M} ${-0.72 * M} ${0.58 * M} ${-0.58 * M}`} fill="none" stroke="#f2f6fa" strokeWidth={4} opacity={sheen.toFixed(2)} strokeLinecap="round" />
          <rect x={-0.34 * M} y={-0.55 * M} width={0.09 * M} height={0.14 * M} fill="#d4a843" stroke={INK} strokeWidth={4} />
          <path d={`M ${-0.34 * M} ${-0.54 * M} L ${-0.72 * M} ${-0.46 * M} L ${-0.72 * M} ${-0.34 * M} L ${-0.34 * M} ${-0.42 * M} Z`} fill="#4b3222" {...inkStyle(5)} />
          <ellipse cx={-0.74 * M} cy={-0.4 * M} rx={0.05 * M} ry={0.08 * M} fill="#d4a843" stroke={INK} strokeWidth={4} />
        </g>
      );
    }

    case "horses": {
      // Three saddled horses with jointed legs, hooves, detailed cavalry tack, and periodic visible tail flick
      const horses = [
        { ox: -1.18, oy: -0.18, s: 0.9, coat: "#5a3d2b", mane: "#231a15", saddle: "#6b4728", blanket: "#4e5d3e", phase: 0.0 },
        { ox: 0.05, oy: -0.06, s: 0.98, coat: "#854b2c", mane: "#2d1b12", saddle: "#593822", blanket: "#8c3b35", phase: 1.7 },
        { ox: 1.22, oy: 0.02, s: 0.94, coat: "#705340", mane: "#231a15", saddle: "#634124", blanket: "#556145", phase: 3.1 },
      ];
      return (
        <g transform={`scale(${flip}, 1)`}>
          {horses.map((h, i) => {
            const nod = 2.8 * Math.sin(tSec * 2.1 + h.phase + seed);
            // Periodic crisp tail flick: bursts upward & outward every ~1.25 s, staggered across horses
            const flickCyc = ((tSec * 0.8 + h.phase * 0.31 + seed * 0.1) % 1 + 1) % 1;
            const flickWave = flickCyc < 0.34 ? Math.sin((flickCyc / 0.34) * Math.PI) : 0;
            const tailX = hairSway(tSec, seed + i * 5, 11) - flickWave * 0.46 * M;
            const tailY = -flickWave * 0.42 * M;
            const stepLift = 0.08 * M * Math.max(0, Math.sin(tSec * 2.4 + h.phase));
            const farCoat = "#442b1d";

            const drawLeg = (
              hipX: number,
              hipY: number,
              kneeX: number,
              kneeY: number,
              hoofX: number,
              hoofY: number,
              col: string,
              wTop: number,
              wBot: number
            ) => (
              <g>
                {/* Upper muscular segment */}
                <line x1={hipX} y1={hipY} x2={kneeX} y2={kneeY} stroke={INK} strokeWidth={wTop + 9} strokeLinecap="round" />
                <line x1={hipX} y1={hipY} x2={kneeX} y2={kneeY} stroke={col} strokeWidth={wTop} strokeLinecap="round" />
                {/* Lower cannon segment */}
                <line x1={kneeX} y1={kneeY} x2={hoofX} y2={hoofY} stroke={INK} strokeWidth={wBot + 8} strokeLinecap="round" />
                <line x1={kneeX} y1={kneeY} x2={hoofX} y2={hoofY} stroke={col} strokeWidth={wBot} strokeLinecap="round" />
                {/* Distinct hoof */}
                <ellipse cx={hoofX + 0.02 * M} cy={hoofY} rx={0.085 * M} ry={0.048 * M} fill="#1f1815" stroke={INK} strokeWidth={4} />
              </g>
            );

            return (
              <g key={i} transform={`translate(${(h.ox * M).toFixed(1)}, ${(h.oy * M).toFixed(1)}) scale(${h.s})`}>
                {/* Far hind & fore jointed legs */}
                {drawLeg(-0.56 * M, -0.92 * M, -0.68 * M, -0.45 * M, -0.66 * M, 0, farCoat, 15, 9)}
                {drawLeg(0.54 * M, -0.92 * M, 0.58 * M, -0.46 * M, 0.62 * M, -stepLift, farCoat, 14, 9)}

                {/* Flowing tail with visible flick */}
                <path
                  d={`M ${-0.82 * M} ${-1.26 * M} Q ${(-1.18 * M + tailX * 0.7).toFixed(1)} ${(-0.98 * M + tailY * 0.7).toFixed(1)} ${(-1.08 * M + tailX * 1.4).toFixed(1)} ${(-0.46 * M + tailY).toFixed(1)}`}
                  fill="none"
                  stroke={INK}
                  strokeWidth={22}
                  strokeLinecap="round"
                />
                <path
                  d={`M ${-0.82 * M} ${-1.26 * M} Q ${(-1.18 * M + tailX * 0.7).toFixed(1)} ${(-0.98 * M + tailY * 0.7).toFixed(1)} ${(-1.08 * M + tailX * 1.4).toFixed(1)} ${(-0.46 * M + tailY).toFixed(1)}`}
                  fill="none"
                  stroke={h.mane}
                  strokeWidth={13}
                  strokeLinecap="round"
                />

                {/* Barrel torso */}
                <ellipse cx={0} cy={-1.14 * M} rx={0.88 * M} ry={0.42 * M} fill={h.coat} {...inkStyle(7)} />
                {wet && <WetSpecularStreak x1={-0.55 * M} y1={-1.44 * M} x2={0.45 * M} y2={-1.44 * M} width={5} />}

                {/* Near hind & fore jointed legs */}
                {drawLeg(-0.62 * M, -0.92 * M, -0.58 * M, -0.44 * M, -0.5 * M, 0, h.coat, 17, 10)}
                {drawLeg(0.46 * M, -0.92 * M, 0.44 * M, -0.44 * M, 0.42 * M, 0, h.coat, 16, 10)}

                {/* Girth & breastcollar tack */}
                <path d={`M ${-0.08 * M} ${-1.35 * M} Q ${-0.06 * M} ${-0.85 * M} ${0.06 * M} ${-0.75 * M}`} fill="none" stroke="#2a1d15" strokeWidth={8} strokeLinecap="round" />
                <path d={`M ${0.32 * M} ${-1.25 * M} Q ${0.65 * M} ${-1.15 * M} ${0.78 * M} ${-1.02 * M}`} fill="none" stroke="#302117" strokeWidth={7} strokeLinecap="round" />

                {/* Saddle blanket + leather cavalry saddle + bedroll + saddlebag + stirrup */}
                <polygon points={`${-0.42 * M},${-1.52 * M} ${0.3 * M},${-1.52 * M} ${0.34 * M},${-1.08 * M} ${-0.46 * M},${-1.08 * M}`} fill={h.blanket} {...inkStyle(5)} />
                <rect x={-0.4 * M} y={-1.3 * M} width={0.22 * M} height={0.24 * M} rx={4} fill="#5c3d22" {...inkStyle(4)} />
                <path d={`M ${-0.3 * M} ${-1.58 * M} Q 0 ${-1.36 * M} ${0.26 * M} ${-1.58 * M} L ${0.22 * M} ${-1.22 * M} L ${-0.27 * M} ${-1.22 * M} Z`} fill={h.saddle} {...inkStyle(5)} />
                <ellipse cx={-0.34 * M} cy={-1.56 * M} rx={0.14 * M} ry={0.11 * M} fill="#9c9378" {...inkStyle(4)} />
                <line x1={0.02 * M} y1={-1.28 * M} x2={0.02 * M} y2={-0.88 * M} stroke={INK} strokeWidth={4.5} />
                <rect x={-0.04 * M} y={-0.88 * M} width={0.12 * M} height={0.09 * M} fill="none" stroke="#9aa0a6" strokeWidth={4.5} />

                {/* Neck, head & complete bridle tack */}
                <g transform={`rotate(${nod.toFixed(2)}, ${0.65 * M}, ${-1.2 * M})`}>
                  <path d={`M ${0.42 * M} ${-1.28 * M} Q ${0.64 * M} ${-1.65 * M} ${0.82 * M} ${-1.94 * M} L ${1.08 * M} ${-1.82 * M} Q ${0.95 * M} ${-1.38 * M} ${0.76 * M} ${-1.0 * M} Z`} fill={h.coat} {...inkStyle(7)} />
                  <path d={`M ${0.44 * M} ${-1.3 * M} Q ${0.64 * M} ${-1.64 * M} ${0.82 * M} ${-1.94 * M}`} fill="none" stroke={h.mane} strokeWidth={18} strokeLinecap="round" />
                  <path d={`M ${0.78 * M} ${-1.96 * M} L ${1.34 * M} ${-1.66 * M} Q ${1.36 * M} ${-1.52 * M} ${1.2 * M} ${-1.46 * M} L ${0.76 * M} ${-1.72 * M} Z`} fill={h.coat} {...inkStyle(7)} />
                  <polygon points={`${0.82 * M},${-1.92 * M} ${0.9 * M},${-2.14 * M} ${0.98 * M},${-1.9 * M}`} fill={h.coat} {...inkStyle(5)} />
                  <circle cx={0.96 * M} cy={-1.8 * M} r={4.5} fill={INK} />
                  {/* Bridle headstall, noseband, bit ring & slack leather reins */}
                  <line x1={0.86 * M} y1={-1.9 * M} x2={0.84 * M} y2={-1.7 * M} stroke="#2a1c14" strokeWidth={4.5} />
                  <line x1={0.85 * M} y1={-1.86 * M} x2={1.16 * M} y2={-1.56 * M} stroke="#2a1c14" strokeWidth={4.5} />
                  <line x1={1.1 * M} y1={-1.74 * M} x2={1.24 * M} y2={-1.52 * M} stroke="#2a1c14" strokeWidth={4} />
                  <circle cx={1.18 * M} cy={-1.53 * M} r={3.5} fill="#c4ccd2" stroke={INK} strokeWidth={2} />
                  <path d={`M ${1.16 * M} ${-1.53 * M} Q ${0.65 * M} ${-1.26 * M} ${0.18 * M} ${-1.48 * M}`} fill="none" stroke="#2a1c14" strokeWidth={4} />
                </g>
              </g>
            );
          })}
        </g>
      );
    }

    case "bridge_span": {
      const spanW = 7.4 * M;
      const trussH = 1.68 * M;
      const deckY = -0.95 * M;
      const bays = 6;
      const bayW = spanW / bays;
      const x0 = -spanW / 2;
      const cableSway = 4 * Math.sin(tSec * 2.2 + seed);
      const reflClipId = `br_refl_${Math.round(seed)}`;
      return (
        <g>
          {/* River reflection directly beneath the bridge piers & span, bounded to river water surface */}
          <defs>
            <clipPath id={reflClipId}>
              <rect x={x0 - 0.6 * M} y={0} width={spanW + 1.2 * M} height={0.72 * M} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${reflClipId})`} opacity={0.3}>
            <g transform={`translate(${(Math.sin(tSec * 2.4) * 5).toFixed(1)}, 0) scale(1, -0.26)`}>
              {/* Inverted piers */}
              <polygon points={`${x0 - 0.1 * M},0 ${x0 + 0.1 * M},${deckY} ${x0 + 0.75 * M},${deckY} ${x0 + 0.85 * M},0`} fill="#192836" />
              <polygon points={`${-x0 - 0.85 * M},0 ${-x0 - 0.75 * M},${deckY} ${-x0 - 0.1 * M},${deckY} ${-x0 + 0.1 * M},0`} fill="#192836" />
              {/* Inverted deck & truss */}
              <rect x={x0 - 0.25 * M} y={deckY - 0.2 * M} width={spanW + 0.5 * M} height={0.4 * M} fill="#142230" />
              {Array.from({ length: bays }, (_, i) => {
                const bx = x0 + i * bayW;
                const bx2 = bx + bayW;
                const topY = deckY - trussH;
                return (
                  <g key={`rf_${i}`} stroke="#192b3a" strokeWidth={11}>
                    <line x1={bx} y1={deckY} x2={bx2} y2={topY} />
                    <line x1={bx2} y1={deckY} x2={bx} y2={topY} />
                    <line x1={bx} y1={deckY} x2={bx} y2={topY} />
                  </g>
                );
              })}
              <rect x={x0} y={deckY - trussH - 0.14 * M} width={spanW} height={0.22 * M} fill="#192b3a" />
            </g>
            {/* Wave-ripple horizontal slice lines cutting across reflection */}
            {[0.12, 0.28, 0.46, 0.62].map((ry, idx) => (
              <line
                key={`rw_${idx}`}
                x1={x0 - 0.5 * M}
                y1={ry * M}
                x2={-x0 + 0.5 * M}
                y2={ry * M}
                stroke="#2c638a"
                strokeWidth={7}
                strokeDasharray="34 22"
                strokeDashoffset={(tSec * 28 * (idx % 2 ? 1 : -1)).toFixed(1)}
                opacity={0.75}
              />
            ))}
          </g>

          {/* Shadow cast on river water beneath the bridge span */}
          <ellipse cx={0} cy={0.14 * M} rx={spanW * 0.48} ry={0.26 * M} fill="#0b1824" opacity={0.42} />

          {/* Stone piers with shadow beneath the deck */}
          <polygon points={`${x0 - 0.1 * M},0 ${x0 + 0.1 * M},${deckY} ${x0 + 0.75 * M},${deckY} ${x0 + 0.85 * M},0`} fill="#8b857b" {...inkStyle(7)} />
          <polygon points={`${x0 + 0.08 * M},${deckY} ${x0 + 0.77 * M},${deckY} ${x0 + 0.8 * M},${deckY + 0.35 * M} ${x0 + 0.05 * M},${deckY + 0.35 * M}`} fill="#201c1a" opacity={0.38} />
          <polygon points={`${-x0 - 0.85 * M},0 ${-x0 - 0.75 * M},${deckY} ${-x0 - 0.1 * M},${deckY} ${-x0 + 0.1 * M},0`} fill="#8b857b" {...inkStyle(7)} />
          <polygon points={`${-x0 - 0.77 * M},${deckY} ${-x0 - 0.08 * M},${deckY} ${-x0 - 0.05 * M},${deckY + 0.35 * M} ${-x0 - 0.8 * M},${deckY + 0.35 * M}`} fill="#201c1a" opacity={0.38} />

          {/* Far-side overhead wind bracing & truss shadow depth */}
          {Array.from({ length: bays }, (_, i) => {
            const bx = x0 + i * bayW;
            const bx2 = bx + bayW;
            const topY = deckY - trussH;
            return (
              <g key={`br_${i}`}>
                <line x1={bx} y1={topY + 0.06 * M} x2={bx2} y2={topY - 0.12 * M} stroke="#444d54" strokeWidth={6} />
                <line x1={bx2} y1={topY + 0.06 * M} x2={bx} y2={topY - 0.12 * M} stroke="#444d54" strokeWidth={6} />
              </g>
            );
          })}

          {/* Steel truss diagonals, verticals, and bolted gusset plates */}
          {Array.from({ length: bays }, (_, i) => {
            const bx = x0 + i * bayW;
            const bx2 = bx + bayW;
            const topY = deckY - trussH;
            return (
              <g key={i}>
                <line x1={bx} y1={deckY} x2={bx2} y2={topY} stroke={INK} strokeWidth={15} />
                <line x1={bx} y1={deckY} x2={bx2} y2={topY} stroke="#5d6870" strokeWidth={7} />
                <line x1={bx2} y1={deckY} x2={bx} y2={topY} stroke={INK} strokeWidth={15} />
                <line x1={bx2} y1={deckY} x2={bx} y2={topY} stroke="#5d6870" strokeWidth={7} />
                <line x1={bx} y1={deckY} x2={bx} y2={topY} stroke={INK} strokeWidth={15} />
                <line x1={bx} y1={deckY} x2={bx} y2={topY} stroke="#78858f" strokeWidth={7} />
                {/* Gusset plates at top & bottom panel nodes */}
                <rect x={bx - 0.12 * M} y={topY - 0.1 * M} width={0.24 * M} height={0.22 * M} rx={3} fill="#4d575e" stroke={INK} strokeWidth={4} />
                <rect x={bx - 0.12 * M} y={deckY - 0.22 * M} width={0.24 * M} height={0.22 * M} rx={3} fill="#4d575e" stroke={INK} strokeWidth={4} />
              </g>
            );
          })}
          <line x1={-x0} y1={deckY} x2={-x0} y2={deckY - trussH} stroke={INK} strokeWidth={15} />
          <line x1={-x0} y1={deckY} x2={-x0} y2={deckY - trussH} stroke="#78858f" strokeWidth={7} />

          {/* Top steel chord */}
          <rect x={x0} y={deckY - trussH - 0.16 * M} width={spanW} height={0.24 * M} fill="#66717a" {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={x0 + 0.2 * M} y1={deckY - trussH - 0.11 * M} x2={-x0 - 0.2 * M} y2={deckY - trussH - 0.11 * M} width={5} />}

          {/* Deck thickness: top roadway slab + vertical fascia girder + underside cross-transoms */}
          <rect x={x0 - 0.28 * M} y={deckY - 0.24 * M} width={spanW + 0.56 * M} height={0.14 * M} fill="#967a58" {...inkStyle(6)} />
          <rect x={x0 - 0.28 * M} y={deckY - 0.1 * M} width={spanW + 0.56 * M} height={0.26 * M} fill="#505860" {...inkStyle(7)} />
          {/* Underside cross-transom beam ends showing structural deck depth */}
          {Array.from({ length: bays + 1 }, (_, i) => {
            const tx = x0 + i * bayW;
            return <rect key={`tr_${i}`} x={tx - 0.08 * M} y={deckY + 0.12 * M} width={0.16 * M} height={0.14 * M} fill="#363c42" stroke={INK} strokeWidth={4} />;
          })}
          {/* Soffit shadow strip along underside of deck */}
          <rect x={x0 - 0.24 * M} y={deckY + 0.06 * M} width={spanW + 0.48 * M} height={0.1 * M} fill="#14181e" opacity={0.45} />

          {/* Swaying suspended utility cable underneath */}
          <path d={`M ${x0 + 0.6 * M} ${deckY + 0.24 * M} Q 0 ${(deckY + 0.62 * M + cableSway)} ${-x0 - 0.6 * M} ${deckY + 0.24 * M}`} fill="none" stroke={INK} strokeWidth={5} />
        </g>
      );
    }

    case "train_coach": {
      const vib = 2 * Math.sin(tSec * 14 + seed);
      const winGradId = `tc_win_${Math.round(seed)}`;
      return (
        <g transform={`translate(0, ${vib.toFixed(1)}) scale(${flip}, 1)`}>
          <defs>
            <radialGradient id={winGradId} cx="50%" cy="55%" r="60%">
              <stop offset="0%" stopColor="#fff7c2" />
              <stop offset="55%" stopColor="#ffc14d" />
              <stop offset="100%" stopColor="#d97b24" />
            </radialGradient>
          </defs>
          {/* Track sleepers & rail */}
          {Array.from({ length: 13 }, (_, i) => (
            <rect key={`sl_${i}`} x={(-4.8 + i * 0.8) * M} y={-0.06 * M} width={0.34 * M} height={0.08 * M} fill="#4b3828" stroke={INK} strokeWidth={3} />
          ))}
          <line x1={-5.2 * M} y1={-0.08 * M} x2={5.2 * M} y2={-0.08 * M} stroke={INK} strokeWidth={8} />
          {/* Dual bogie trucks & wheels */}
          {[-3.2, -2.1, 2.1, 3.2].map((wx, i) => (
            <Wheel2D key={i} cx={wx * M} cy={-0.36 * M} r={0.36 * M} spinDeg={0} />
          ))}
          <rect x={-3.65 * M} y={-0.52 * M} width={1.9 * M} height={0.22 * M} rx={4} fill="#2e3136" {...inkStyle(5)} />
          <rect x={1.75 * M} y={-0.52 * M} width={1.9 * M} height={0.22 * M} rx={4} fill="#2e3136" {...inkStyle(5)} />
          {/* Underframe, battery box & buffers */}
          <rect x={-4.6 * M} y={-0.88 * M} width={9.2 * M} height={0.34 * M} fill="#36393e" {...inkStyle(7)} />
          <rect x={-1.1 * M} y={-0.62 * M} width={2.2 * M} height={0.3 * M} rx={4} fill="#25282c" {...inkStyle(5)} />
          <rect x={-4.95 * M} y={-0.84 * M} width={0.35 * M} height={0.22 * M} fill="#25272b" {...inkStyle(5)} />
          <rect x={4.6 * M} y={-0.84 * M} width={0.35 * M} height={0.22 * M} fill="#25272b" {...inkStyle(5)} />
          {/* Coach body */}
          <rect x={-4.5 * M} y={-3.05 * M} width={9.0 * M} height={2.18 * M} rx={10} fill="#6e543c" {...inkStyle(8)} />
          <rect x={-4.5 * M} y={-2.55 * M} width={9.0 * M} height={0.82 * M} fill="#d6ccb6" stroke={INK} strokeWidth={5} />
          {/* Arched clerestory roof */}
          <path d={`M ${-4.65 * M} ${-3.05 * M} Q 0 ${-3.68 * M} ${4.65 * M} ${-3.05 * M} Z`} fill="#8b9094" {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={-3.8 * M} y1={-3.3 * M} x2={3.6 * M} y2={-3.3 * M} width={8} />}
          {[-2.8, -0.9, 0.9, 2.8].map((vx, i) => (
            <rect key={i} x={vx * M} y={-3.48 * M} width={0.55 * M} height={0.18 * M} rx={3} fill="#5c6066" stroke={INK} strokeWidth={4} />
          ))}
          {/* Center door with brass handrail & lit porthole */}
          <rect x={-0.55 * M} y={-2.78 * M} width={1.1 * M} height={1.9 * M} rx={4} fill="#5c4632" {...inkStyle(5)} />
          <rect x={-0.24 * M} y={-2.42 * M} width={0.48 * M} height={0.52 * M} rx={5} fill={`url(#${winGradId})`} stroke={INK} strokeWidth={4} />
          {/* Passenger windows with warm glowing interior light, sash bars, silhouettes & sill spill */}
          {[-3.8, -2.7, -1.6, 1.0, 2.1, 3.2].map((wx, i) => (
            <g key={i}>
              {/* Warm outer glow halo */}
              <rect x={(wx - 0.08) * M} y={-2.48 * M} width={0.78 * M} height={0.72 * M} rx={10} fill="#ffb84d" opacity={0.28} />
              {/* Recessed window frame */}
              <rect x={wx * M} y={-2.42 * M} width={0.62 * M} height={0.58 * M} rx={6} fill={`url(#${winGradId})`} {...inkStyle(5)} />
              {/* Subtle passenger / curtain silhouette inside */}
              {i % 2 === 0 && (
                <ellipse cx={(wx + 0.32) * M} cy={-1.94 * M} rx={0.14 * M} ry={0.12 * M} fill="#5c361a" opacity={0.42} />
              )}
              {/* Upper sash crossbar */}
              <line x1={wx * M} y1={-2.22 * M} x2={(wx + 0.62) * M} y2={-2.22 * M} stroke={INK} strokeWidth={3.5} />
              {/* Warm amber light spill onto window sill */}
              <line x1={(wx + 0.05) * M} y1={-1.82 * M} x2={(wx + 0.57) * M} y2={-1.82 * M} stroke="#ffd273" strokeWidth={4.5} strokeLinecap="round" opacity={0.8} />
            </g>
          ))}
          <Smoke2D x={4.1 * M} y={-3.55 * M} size={0.45 * M} wind={0.45} seed={seed + 19} t={tSec} particlesScale={particlesScale} />
        </g>
      );
    }

    case "stretcher": {
      const sway = clothFlutter(tSec, seed + 4, 3);
      return (
        <g transform={`scale(${flip}, 1)`}>
          <line x1={-0.75 * M} y1={-0.52 * M} x2={-0.95 * M} y2={0} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <line x1={-0.75 * M} y1={-0.52 * M} x2={-0.55 * M} y2={0} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <line x1={0.75 * M} y1={-0.52 * M} x2={0.55 * M} y2={0} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <line x1={0.75 * M} y1={-0.52 * M} x2={0.95 * M} y2={0} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <rect x={-1.35 * M} y={-0.62 * M} width={2.7 * M} height={0.14 * M} rx={6} fill="#8c6239" {...inkStyle(6)} />
          <rect x={-1.02 * M} y={-0.72 * M} width={2.04 * M} height={0.18 * M} rx={6} fill="#6d7a54" {...inkStyle(6)} />
          <path d={`M ${-0.65 * M} ${-0.84 * M} L ${0.55 * M} ${-0.84 * M} Q ${(0.64 * M + sway)} ${-0.7 * M} ${0.58 * M} ${-0.58 * M} L ${-0.65 * M} ${-0.58 * M} Z`} fill="#4d5a3b" {...inkStyle(5)} />
          {wet && <WetSpecularStreak x1={-0.55 * M} y1={-0.81 * M} x2={0.48 * M} y2={-0.81 * M} width={4.5} />}
          <ellipse cx={-0.82 * M} cy={-0.78 * M} rx={0.22 * M} ry={0.12 * M} fill="#eee9dc" {...inkStyle(5)} />
        </g>
      );
    }

    case "radio_set": {
      const antSway = hairSway(tSec, seed + 8, 16);
      const blink = 0.35 + 0.65 * Math.abs(Math.sin(tSec * 3.4 + seed));
      const needleAng = 25 * Math.sin(tSec * 4.5 + seed);
      return (
        <g>
          <rect x={-0.55 * M} y={-0.55 * M} width={1.1 * M} height={0.55 * M} fill="#7d5f3b" {...inkStyle(6)} />
          <path d={`M ${0.32 * M} ${-1.15 * M} Q ${(0.34 * M + antSway * 0.4)} ${-1.75 * M} ${(0.38 * M + antSway)} ${-2.4 * M}`} fill="none" stroke={INK} strokeWidth={7} strokeLinecap="round" />
          <circle cx={(0.38 * M + antSway).toFixed(1)} cy={-2.4 * M} r={6} fill="#c9373a" stroke={INK} strokeWidth={3} />
          <rect x={-0.46 * M} y={-1.16 * M} width={0.92 * M} height={0.62 * M} rx={6} fill="#4d5a42" {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={-0.38 * M} y1={-1.1 * M} x2={0.36 * M} y2={-1.1 * M} width={4.5} />}
          {[-0.36, -0.26, -0.16].map((gx, i) => (
            <line key={i} x1={gx * M} y1={-1.02 * M} x2={gx * M} y2={-0.68 * M} stroke={INK} strokeWidth={5} strokeLinecap="round" />
          ))}
          <circle cx={0.1 * M} cy={-0.88 * M} r={0.14 * M} fill="#e9e4d2" stroke={INK} strokeWidth={4} />
          <line
            x1={0.1 * M}
            y1={-0.88 * M}
            x2={0.1 * M + 0.1 * M * Math.sin((needleAng * Math.PI) / 180)}
            y2={-0.88 * M - 0.1 * M * Math.cos((needleAng * Math.PI) / 180)}
            stroke="#b8322e"
            strokeWidth={3.5}
          />
          <circle cx={0.33 * M} cy={-0.98 * M} r={0.05 * M} fill="#f2b830" opacity={blink.toFixed(2)} stroke={INK} strokeWidth={3} />
          <path d={`M ${-0.46 * M} ${-0.78 * M} Q ${-0.66 * M} ${-0.55 * M} ${-0.52 * M} ${-0.45 * M}`} fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" />
          <rect x={-0.56 * M} y={-0.66 * M} width={0.14 * M} height={0.32 * M} rx={5} fill="#25272b" {...inkStyle(4)} />
        </g>
      );
    }

    case "oxygen_cylinder": {
      const needle = 20 * Math.sin(tSec * 2.8 + seed);
      const hoseSway = clothFlutter(tSec, seed + 6, 4);
      return (
        <g>
          <line x1={-0.25 * M} y1={-0.16 * M} x2={-0.25 * M} y2={-1.55 * M} stroke={INK} strokeWidth={11} strokeLinecap="round" />
          <line x1={-0.25 * M} y1={-0.16 * M} x2={-0.25 * M} y2={-1.55 * M} stroke="#5a6066" strokeWidth={5} strokeLinecap="round" />
          <rect x={-0.28 * M} y={-0.16 * M} width={0.62 * M} height={0.12 * M} rx={3} fill="#464b50" {...inkStyle(5)} />
          <Wheel2D cx={-0.26 * M} cy={-0.18 * M} r={0.18 * M} />
          <path d={`M ${-0.18 * M} ${-0.18 * M} L ${-0.18 * M} ${-1.15 * M} Q ${-0.18 * M} ${-1.45 * M} 0 ${-1.48 * M} Q ${0.18 * M} ${-1.45 * M} ${0.18 * M} ${-1.15 * M} L ${0.18 * M} ${-0.18 * M} Z`} fill="#1d4d52" {...inkStyle(7)} />
          <path d={`M ${-0.18 * M} ${-1.12 * M} Q ${-0.18 * M} ${-1.45 * M} 0 ${-1.48 * M} Q ${0.18 * M} ${-1.45 * M} ${0.18 * M} ${-1.12 * M} Z`} fill="#e8e5dc" {...inkStyle(6)} />
          {wet && <WetSpecularStreak x1={-0.1 * M} y1={-1.3 * M} x2={-0.1 * M} y2={-0.3 * M} width={4.5} />}
          <rect x={-0.27 * M} y={-0.84 * M} width={0.5 * M} height={0.08 * M} fill="#3c4045" stroke={INK} strokeWidth={3.5} />
          <rect x={-0.06 * M} y={-1.66 * M} width={0.12 * M} height={0.18 * M} fill="#d4a843" {...inkStyle(4)} />
          <circle cx={0.18 * M} cy={-1.62 * M} r={0.1 * M} fill="#f4f1e8" stroke={INK} strokeWidth={4} />
          <line x1={0.18 * M} y1={-1.62 * M} x2={0.18 * M + 0.07 * M * Math.sin((needle * Math.PI) / 180)} y2={-1.62 * M - 0.07 * M * Math.cos((needle * Math.PI) / 180)} stroke="#b8322e" strokeWidth={3} />
          <path d={`M ${0.16 * M} ${-1.52 * M} Q ${(0.42 * M + hoseSway)} ${-1.1 * M} ${(0.22 * M + hoseSway * 0.6)} ${-0.65 * M}`} fill="none" stroke="#2c3035" strokeWidth={6} strokeLinecap="round" />
        </g>
      );
    }

    default: {
      return (
        <g>
          <rect x={-0.45 * M} y={-0.68 * M} width={0.9 * M} height={0.68 * M} rx={6} fill="#8b8e94" {...inkStyle(7)} />
          {wet && <WetSpecularStreak x1={-0.35 * M} y1={-0.62 * M} x2={0.35 * M} y2={-0.62 * M} width={4.5} />}
          <line x1={-0.45 * M} y1={-0.36 * M} x2={0.45 * M} y2={-0.36 * M} stroke={INK} strokeWidth={4} />
        </g>
      );
    }
  }
};
