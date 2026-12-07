// Pure deterministic math for 2D effects: multi-tongue fire (>=5 tongues, >=12 embers),
// volumetric smoke, cloth/hair sway, and ambient floating dust motes.
// Pure .ts module (zero runtime imports) so both TSX components and Node tests import it directly.

export const INK_2D = "#141018";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const fract = (x: number) => x - Math.floor(x);
export const hash01 = (seed: number, k: number) => fract(Math.sin(seed * 127.1 + k * 311.7) * 43758.5453);

const mix = (a: string, b: string, t: number): string => {
  const A = parseInt(a.slice(1), 16);
  const B = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
};

// ---------------------------------------------------------------- cloth / hair sway
export const clothFlutter = (t: number, seed = 1, amp = 1): number =>
  amp * (0.65 * Math.sin(t * 3.4 + seed * 1.7) + 0.35 * Math.sin(t * 6.1 + seed * 3.3));

export const hairSway = (t: number, seed = 1, amp = 1): number =>
  amp * (0.7 * Math.sin(t * 2.5 + seed * 2.1) + 0.3 * Math.cos(t * 4.4 + seed * 0.9));

// ---------------------------------------------------------------- detailed 2D fire
export type TongueLayer = {
  outer: string;
  mid: string;
  core: string;
  tipX: number;
  tipY: number;
};

export type FireSpec = {
  tongues: TongueLayer[];
  detachedLicks: { d: string; color: string; opacity: number }[];
  hotspots: { cx: number; cy: number; rx: number; ry: number; opacity: number }[];
  embers: { x: number; y: number; r: number; opacity: number; color: string }[];
  sparks: { x1: number; y1: number; x2: number; y2: number; opacity: number }[];
  poolOuter: { rx: number; ry: number; opacity: number };
  poolInner: { rx: number; ry: number; opacity: number };
  inkWidth: number;
  maxTipY: number;
};

const irregularTonguePath = (
  bx: number,
  by: number,
  halfW: number,
  h: number,
  wShift: number,
  spd: number,
  ph: number,
  t: number
): { d: string; tipX: number; tipY: number } => {
  const tiers = [
    { f: 0.0, wBase: 0.9 },
    { f: 0.22, wBase: 1.06 },
    { f: 0.48, wBase: 0.76 },
    { f: 0.74, wBase: 0.45 },
    { f: 0.91, wBase: 0.2 },
  ];
  const leftPts: [number, number][] = [];
  const rightPts: [number, number][] = [];

  for (let k = 0; k < tiers.length; k++) {
    const { f, wBase } = tiers[k];
    const y = by - h * f;
    const spine = bx + wShift * Math.pow(f, 1.25) + halfW * 0.44 * Math.sin(t * spd * 0.9 - f * 4.6 + ph);
    const waveL = 1 + 0.34 * Math.sin(t * spd * 1.32 - f * 5.4 + ph * 1.25);
    const waveR = 1 + 0.34 * Math.cos(t * spd * 1.24 - f * 5.0 + ph * 0.85);
    leftPts.push([spine - halfW * wBase * waveL, y]);
    rightPts.push([spine + halfW * wBase * waveR, y]);
  }

  const tipX = bx + wShift * 1.08 + halfW * 0.55 * Math.sin(t * spd * 1.15 - 4.8 + ph);
  const tipY = by - h;

  const segs: string[] = [`M ${leftPts[0][0].toFixed(1)} ${leftPts[0][1].toFixed(1)}`];
  for (let k = 0; k < leftPts.length - 1; k++) {
    const [x0, y0] = leftPts[k];
    const [x1, y1] = leftPts[k + 1];
    const mx = (x0 + x1) * 0.5 + halfW * 0.14 * Math.sin(t * spd * 1.4 - k * 1.6 + ph);
    const my = (y0 + y1) * 0.5;
    segs.push(`Q ${x0.toFixed(1)} ${y0.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`);
  }
  const lastL = leftPts[leftPts.length - 1];
  segs.push(`Q ${lastL[0].toFixed(1)} ${lastL[1].toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)}`);

  const lastR = rightPts[rightPts.length - 1];
  segs.push(
    `Q ${lastR[0].toFixed(1)} ${lastR[1].toFixed(1)} ${((lastR[0] + rightPts[rightPts.length - 2][0]) * 0.5).toFixed(1)} ${((lastR[1] + rightPts[rightPts.length - 2][1]) * 0.5).toFixed(1)}`
  );
  for (let k = rightPts.length - 2; k >= 1; k--) {
    const [x0, y0] = rightPts[k];
    const [x1, y1] = rightPts[k - 1];
    const mx = (x0 + x1) * 0.5 + halfW * 0.14 * Math.cos(t * spd * 1.35 - k * 1.7 + ph);
    const my = (y0 + y1) * 0.5;
    segs.push(`Q ${x0.toFixed(1)} ${y0.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`);
  }
  const baseR = rightPts[0];
  segs.push(`L ${baseR[0].toFixed(1)} ${baseR[1].toFixed(1)}`);
  segs.push(`Q ${bx.toFixed(1)} ${(by + halfW * 0.34).toFixed(1)} ${leftPts[0][0].toFixed(1)} ${leftPts[0][1].toFixed(1)} Z`);
  return { d: segs.join(" "), tipX, tipY };
};

const detachedLickPath = (cx: number, cy: number, rx: number, ry: number, skew: number, phase: number, t: number, seed: number): string => {
  const wob1 = rx * 0.45 * Math.sin(t * 15 + seed * 2.1);
  const wob2 = rx * 0.4 * Math.cos(t * 13 + seed * 3.4);
  const topX = cx + skew * 1.3 + wob1 * 0.7;
  const topY = cy - ry;
  const botX = cx - skew * 0.4;
  const botY = cy + ry * 0.85;
  const midL = cx - rx * (0.95 - 0.3 * phase) + wob1;
  const midR = cx + rx * (0.95 - 0.3 * phase) + wob2;
  return [
    `M ${botX.toFixed(1)} ${botY.toFixed(1)}`,
    `C ${(cx - rx * 1.1).toFixed(1)} ${(cy + ry * 0.25).toFixed(1)}, ${midL.toFixed(1)} ${(cy - ry * 0.35).toFixed(1)}, ${topX.toFixed(1)} ${topY.toFixed(1)}`,
    `C ${midR.toFixed(1)} ${(cy - ry * 0.25).toFixed(1)}, ${(cx + rx * 0.95).toFixed(1)} ${(cy + ry * 0.3).toFixed(1)}, ${botX.toFixed(1)} ${botY.toFixed(1)} Z`,
  ].join(" ");
};

/**
 * Pure deterministic fire builder around local (0, 0) base.
 * Guarantees >= 6 irregular multi-tier tongues (>=5 required) and >= 12 parabolic embers (12-30).
 */
export const fire = (size: number, wind: number, seed: number, t: number, particlesScale = 1): FireSpec => {
  const s = Math.max(12, size);
  const wShift = wind * s * 0.44;

  const tongueConfigs = [
    { ox: -0.37, hw: 0.19, hh: 0.74, spd: 8.1 },
    { ox: -0.22, hw: 0.23, hh: 0.98, spd: 9.6 },
    { ox: -0.06, hw: 0.27, hh: 1.16, spd: 7.7 },
    { ox: 0.09, hw: 0.25, hh: 1.08, spd: 10.1 },
    { ox: 0.24, hw: 0.22, hh: 0.88, spd: 9.2 },
    { ox: 0.37, hw: 0.17, hh: 0.68, spd: 10.8 },
  ];

  const tongues: TongueLayer[] = [];
  let maxTipY = -s * 0.9;

  tongueConfigs.forEach((cfg, i) => {
    const ph = seed * 3.17 + i * 2.09;
    const h = s * cfg.hh * (0.84 + 0.19 * Math.sin(t * cfg.spd + ph) + 0.09 * Math.cos(t * cfg.spd * 1.47 + ph * 1.3));
    const bx = cfg.ox * s;
    const hw = cfg.hw * s;

    const outer = irregularTonguePath(bx, 0, hw, h, wShift * (0.72 + 0.35 * cfg.hh), cfg.spd, ph, t);
    const mid = irregularTonguePath(bx * 0.88 + wShift * 0.08, -s * 0.025, hw * 0.66, h * 0.73, wShift * 0.56, cfg.spd * 1.18, ph + 0.8, t);
    const core = irregularTonguePath(bx * 0.72 + wShift * 0.04, -s * 0.045, hw * 0.37, h * 0.45, wShift * 0.34, cfg.spd * 1.38, ph + 1.6, t);

    if (outer.tipY < maxTipY) maxTipY = outer.tipY;
    tongues.push({ outer: outer.d, mid: mid.d, core: core.d, tipX: outer.tipX, tipY: outer.tipY });
  });

  const detachedLicks: FireSpec["detachedLicks"] = [];
  for (let i = 0; i < 4; i++) {
    const cyc = fract(t * (1.15 + i * 0.28) + hash01(seed, 10 + i));
    const src = tongues[(i + 1) % tongues.length];
    const startX = src.tipX * 0.85;
    const startY = src.tipY + s * 0.06;
    const bx = startX + wShift * cyc * 0.9 + Math.sin(t * 9.5 + i * 3.1 + seed) * s * 0.11;
    const by = startY - s * (0.04 + cyc * 0.58);
    const lifeScale = Math.sin(Math.min(1, cyc * 1.05) * Math.PI) * (1 - cyc * 0.45);
    if (lifeScale > 0.12) {
      detachedLicks.push({
        d: detachedLickPath(
          bx,
          by,
          s * (0.085 - 0.03 * (i % 2)) * lifeScale,
          s * (0.16 + 0.05 * (i % 2)) * lifeScale,
          wShift * 0.24,
          cyc,
          t,
          seed + i * 7
        ),
        color: cyc < 0.38 ? "#f4881e" : "#db3e18",
        opacity: clamp(lifeScale * 1.15, 0.25, 0.96),
      });
    }
  }

  const hotspots: FireSpec["hotspots"] = [-0.22, -0.07, 0.08, 0.21].map((ox, i) => {
    const flick = 0.65 + 0.35 * Math.sin(t * (16 + i * 3.5) + seed + i * 2.1);
    return {
      cx: ox * s + Math.sin(t * 9 + i * 2.7) * s * 0.02,
      cy: -s * (0.025 + (i % 2) * 0.022),
      rx: s * (0.022 + (i % 2) * 0.008) * flick,
      ry: s * (0.014 + (i % 2) * 0.005) * flick,
      opacity: 0.8 + 0.2 * flick,
    };
  });

  // Always emit >= 12 embers even at low particlesScale
  const emberCount = clamp(Math.round(24 * Math.max(0.6, particlesScale)), 12, 32);
  const embers: FireSpec["embers"] = [];
  for (let i = 0; i < emberCount; i++) {
    const h0 = hash01(seed, 30 + i);
    const h1 = hash01(seed, 50 + i);
    const h2 = hash01(seed, 70 + i);
    const spd = 0.45 + 0.52 * h0;
    const phase = fract(t * spd + h1);
    const startX = (hash01(seed, 90 + i) - 0.5) * s * 0.72;
    const vx0 = (hash01(seed, 110 + i) - 0.5) * 0.58;
    const y = -s * (0.14 + 2.75 * phase - 0.65 * phase * phase);
    const x =
      startX +
      vx0 * phase * s +
      wind * (0.55 * phase + 1.2 * phase * phase) * s +
      Math.sin(t * (4.6 + h2 * 3.2) + i * 2.3 + seed) * s * 0.14 * phase;
    const baseR = s * (0.042 + 0.026 * hash01(seed, 125 + i));
    const r = Math.max(1.8, baseR * (1 - 0.7 * phase));
    const flicker = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * (14 + 11 * h2) + i * 3.7 + seed));
    const opacity = clamp(Math.sin(Math.min(1, phase * 1.05) * Math.PI) * (1 - 0.42 * phase) * flicker, 0.08, 0.98);
    const color = phase < 0.28 ? "#fff6be" : phase < 0.62 ? "#ffb02e" : "#ea521a";
    embers.push({ x, y, r, opacity, color });
  }

  const sparkCount = clamp(Math.round(5 * Math.max(0.7, particlesScale)), 4, 8);
  const sparks: FireSpec["sparks"] = [];
  for (let i = 0; i < sparkCount; i++) {
    const cyc = fract(t * (0.95 + 0.5 * hash01(seed, 140 + i)) + hash01(seed, 160 + i));
    if (cyc < 0.48) {
      const p = cyc / 0.48;
      const vx = (hash01(seed, 180 + i) - 0.5) * 0.95 + wind * 0.8;
      const vy = -(1.85 + 0.75 * hash01(seed, 195 + i));
      const x1 = vx * p * s + wind * p * p * 0.7 * s;
      const y1 = -s * 0.18 + vy * p * s + 0.45 * p * p * s;
      const tvx = vx + 1.4 * wind * p;
      const tvy = vy + 0.9 * p;
      const tl = Math.hypot(tvx, tvy) || 1;
      const len = s * (0.18 * (1 - p * 0.55));
      sparks.push({ x1, y1, x2: x1 - (tvx / tl) * len, y2: y1 - (tvy / tl) * len, opacity: (1 - p) * 0.96 });
    }
  }

  const pulse = 0.09 * Math.sin(t * 10.5 + seed) + 0.045 * Math.cos(t * 16.2 + seed * 2);
  return {
    tongues,
    detachedLicks,
    hotspots,
    embers,
    sparks,
    poolOuter: { rx: s * (1.15 + pulse), ry: s * (0.28 + pulse * 0.38), opacity: 0.34 + pulse * 0.4 },
    poolInner: { rx: s * (0.62 + pulse * 0.7), ry: s * (0.16 + pulse * 0.22), opacity: 0.48 + pulse * 0.45 },
    inkWidth: clamp(s * 0.055, 2.2, 6),
    maxTipY,
  };
};

// ---------------------------------------------------------------- volumetric smoke
export type SmokePuff = {
  blobs: { cx: number; cy: number; rx: number; ry: number }[];
  fill: string;
  opacity: number;
};

export const smoke = (size: number, wind: number, seed: number, t: number, particlesScale = 1, dark = false): SmokePuff[] => {
  const s = Math.max(14, size);
  const count = clamp(Math.round(9 * Math.max(0.75, particlesScale)), 6, 10);
  const out: SmokePuff[] = [];
  for (let i = 0; i < count; i++) {
    const speed = 0.28 + 0.12 * hash01(seed, 200 + i);
    const phase = fract(t * speed + i / count + hash01(seed, 220 + i) * 0.07);
    const cx = wind * (0.4 * phase + 1.35 * phase * phase) * s * 2.2 + Math.sin(t * 2.1 + i * 1.9 + seed) * s * 0.24 * (0.35 + phase);
    const cy = -s * 0.22 - phase * s * 4.5;
    const rad = s * (0.28 + 0.92 * phase);
    const op = Math.sin(Math.min(1, phase * 1.05) * Math.PI) * (dark ? 0.68 : 0.48) * (1 - phase * 0.45);

    const warmAmt = clamp(1 - phase / 0.45, 0, 1);
    const neutral = dark ? (i % 2 === 0 ? "#48454e" : "#64606b") : i % 2 === 0 ? "#85818a" : "#a8a4ae";
    const warmCol = dark ? "#df7a3e" : "#ea9554";
    const fill = mix(neutral, warmCol, warmAmt * 0.78);

    const blobs = [
      { cx, cy, rx: rad, ry: rad * 0.8 },
      { cx: cx - rad * 0.38, cy: cy + rad * 0.1, rx: rad * 0.76, ry: rad * 0.64 },
      { cx: cx + rad * 0.4, cy: cy + rad * 0.06, rx: rad * 0.72, ry: rad * 0.6 },
    ];
    out.push({ blobs, fill, opacity: Math.max(0.03, op) });
  }
  return out;
};

// ---------------------------------------------------------------- ambient dust motes (continuous motion floor)
export type DustMote = {
  x: number;
  y: number;
  r: number;
  opacity: number;
};

export const ambientMotes = (tSec: number, seed: number, count = 18, width = 1080, height = 1920): DustMote[] => {
  const out: DustMote[] = [];
  for (let i = 0; i < count; i++) {
    const hx = hash01(seed + 19, i * 4 + 1);
    const hy = hash01(seed + 19, i * 4 + 2);
    const hs = hash01(seed + 19, i * 4 + 3);
    const vx = 26 + hs * 38;
    const vy = -12 - hs * 16;
    const x = (((hx * width + tSec * vx + Math.sin(tSec * 1.4 + i * 2.1) * 24) % (width + 120)) + (width + 120)) % (width + 120) - 60;
    const y = (((hy * height + tSec * vy + Math.cos(tSec * 1.1 + i * 1.7) * 18) % (height + 120)) + (height + 120)) % (height + 120) - 60;
    const r = 2.0 + (i % 3) * 1.3;
    const opacity = 0.22 + 0.28 * (0.5 + 0.5 * Math.sin(tSec * (1.8 + hs * 1.5) + i * 2.7));
    out.push({ x, y, r, opacity });
  }
  return out;
};
