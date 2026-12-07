// Crisp SVG vector renderer for the articulated 2D character rig (ActorRig).
// Implements ~8 px outer silhouette / ~3 px interior structure / ~1.5 px fine detail outline hierarchy,
// sculpted jointed limbs, vector faces (brows, lids, pupils, mouth for all 14 Expr),
// uniform details (fold lines, shoulder straps, pocket seams, belt, boot cuff, cap band, hair/beard),
// and directional cel-shaded firelight rim + bounce.
import React from "react";
import { mix, shade } from "../engine/toon";
import { clothFlutter, INK_2D } from "./fxMath2d";
import { MILITARY_HATS, type ActorRig, type BootSpec, type P2, type SegmentChain } from "./rig2d";

const INK = INK_2D;

const ptsAttr = (pts: P2[]) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** Build a smooth tapered limb polygon connecting joint A (radius rA) to joint B (radius rB). */
const limbQuad = (a: P2, b: P2, rA: number, rB: number): P2[] => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  return [
    [a[0] + nx * rA, a[1] + ny * rA],
    [b[0] + nx * rB, b[1] + ny * rB],
    [b[0] - nx * rB, b[1] - ny * rB],
    [a[0] - nx * rA, a[1] - ny * rA],
  ];
};

/** Continuous 2-bone limb polygon path (with rounded joint caps & knee/elbow fullness). */
const chainPathD = (c: SegmentChain, rScale = 1): string => {
  const r0 = c.rStart * rScale;
  const r1 = c.rMid * rScale;
  const r2 = c.rEnd * rScale;
  const q1 = limbQuad(c.start, c.mid, r0, r1);
  const q2 = limbQuad(c.mid, c.end, r1, r2);
  // Blend outer knee/elbow corners smoothly
  const mOuter: P2 = [(q1[1][0] + q2[0][0]) * 0.5, (q1[1][1] + q2[0][1]) * 0.5];
  const mInner: P2 = [(q1[2][0] + q2[3][0]) * 0.5, (q1[2][1] + q2[3][1]) * 0.5];
  return [
    `M ${q1[0][0].toFixed(1)} ${q1[0][1].toFixed(1)}`,
    `Q ${q1[1][0].toFixed(1)} ${q1[1][1].toFixed(1)} ${mOuter[0].toFixed(1)} ${mOuter[1].toFixed(1)}`,
    `L ${q2[1][0].toFixed(1)} ${q2[1][1].toFixed(1)}`,
    `A ${r2.toFixed(1)} ${r2.toFixed(1)} 0 0 0 ${q2[2][0].toFixed(1)} ${q2[2][1].toFixed(1)}`,
    `Q ${q2[3][0].toFixed(1)} ${q2[3][1].toFixed(1)} ${mInner[0].toFixed(1)} ${mInner[1].toFixed(1)}`,
    `L ${q1[3][0].toFixed(1)} ${q1[3][1].toFixed(1)}`,
    `A ${r0.toFixed(1)} ${r0.toFixed(1)} 0 0 0 ${q1[0][0].toFixed(1)} ${q1[0][1].toFixed(1)} Z`,
  ].join(" ");
};

const bootPathD = (b: BootSpec, sideView: boolean, frontSign: number): string => {
  const s = b.scale;
  const [ax, ay] = b.ankle;
  if (sideView) {
    return [
      `M ${(ax - 14 * s).toFixed(1)} ${(ay - 18 * s).toFixed(1)}`,
      `L ${(ax + 14 * s).toFixed(1)} ${(ay - 18 * s).toFixed(1)}`,
      `L ${(ax + 16 * s).toFixed(1)} ${(ay + 6 * s).toFixed(1)}`,
      `Q ${(ax + 44 * s).toFixed(1)} ${(ay + 10 * s).toFixed(1)} ${(ax + 48 * s).toFixed(1)} ${(ay + 24 * s).toFixed(1)}`,
      `L ${(ax - 18 * s).toFixed(1)} ${(ay + 24 * s).toFixed(1)}`,
      `L ${(ax - 15 * s).toFixed(1)} ${(ay + 4 * s).toFixed(1)} Z`,
    ].join(" ");
  }
  const dir = frontSign;
  return [
    `M ${(ax - 14 * s).toFixed(1)} ${(ay - 18 * s).toFixed(1)}`,
    `L ${(ax + 14 * s).toFixed(1)} ${(ay - 18 * s).toFixed(1)}`,
    `L ${(ax + dir * 28 * s).toFixed(1)} ${(ay + 12 * s).toFixed(1)}`,
    `Q ${(ax + dir * 32 * s).toFixed(1)} ${(ay + 24 * s).toFixed(1)} ${(ax + dir * 22 * s).toFixed(1)} ${(ay + 24 * s).toFixed(1)}`,
    `L ${(ax - dir * 16 * s).toFixed(1)} ${(ay + 24 * s).toFixed(1)}`,
    `L ${(ax - dir * 14 * s).toFixed(1)} ${(ay + 4 * s).toFixed(1)} Z`,
  ].join(" ");
};

const torsoPathD = (rig: ActorRig): string => {
  const t = rig.segments.torso;
  const topMid: P2 = [(t.shoulderL[0] + t.shoulderR[0]) * 0.5, (t.shoulderL[1] + t.shoulderR[1]) * 0.5 - 10];
  const hemL = t.hipL[1] + 20;
  const hemR = t.hipR[1] + 20;
  const botMid: P2 = [(t.hipL[0] + t.hipR[0]) * 0.5, Math.max(hemL, hemR) + 12];
  return [
    `M ${t.shoulderL[0].toFixed(1)} ${(t.shoulderL[1] + 4).toFixed(1)}`,
    `Q ${topMid[0].toFixed(1)} ${topMid[1].toFixed(1)} ${t.shoulderR[0].toFixed(1)} ${(t.shoulderR[1] + 4).toFixed(1)}`,
    `Q ${(t.shoulderR[0] + 6).toFixed(1)} ${((t.shoulderR[1] + t.chestR[1]) * 0.5).toFixed(1)} ${t.chestR[0].toFixed(1)} ${t.chestR[1].toFixed(1)}`,
    `Q ${t.waistR[0].toFixed(1)} ${t.waistR[1].toFixed(1)} ${t.hipR[0].toFixed(1)} ${hemR.toFixed(1)}`,
    `Q ${botMid[0].toFixed(1)} ${botMid[1].toFixed(1)} ${t.hipL[0].toFixed(1)} ${hemL.toFixed(1)}`,
    `Q ${t.waistL[0].toFixed(1)} ${t.waistL[1].toFixed(1)} ${t.chestL[0].toFixed(1)} ${t.chestL[1].toFixed(1)}`,
    `Q ${(t.shoulderL[0] - 6).toFixed(1)} ${((t.shoulderL[1] + t.chestL[1]) * 0.5).toFixed(1)} ${t.shoulderL[0].toFixed(1)} ${(t.shoulderL[1] + 4).toFixed(1)} Z`,
  ].join(" ");
};

const robeOrDressPathD = (rig: ActorRig, isRobe: boolean, tSec: number, seed: number): string => {
  const t = rig.segments.torso;
  const soleY = 975;
  const hemY = isRobe ? soleY - 22 : soleY - 125;
  const flutter = clothFlutter(tSec, seed + 5, 7);
  const spread = rig.sideView ? 95 : isRobe ? 102 : 98;
  const cx = (t.hipL[0] + t.hipR[0]) * 0.5;
  const topMid: P2 = [(t.shoulderL[0] + t.shoulderR[0]) * 0.5, (t.shoulderL[1] + t.shoulderR[1]) * 0.5 - 12];
  return [
    `M ${t.shoulderL[0].toFixed(1)} ${t.shoulderL[1].toFixed(1)}`,
    `Q ${topMid[0].toFixed(1)} ${topMid[1].toFixed(1)} ${t.shoulderR[0].toFixed(1)} ${t.shoulderR[1].toFixed(1)}`,
    `L ${t.chestR[0].toFixed(1)} ${t.chestR[1].toFixed(1)}`,
    `Q ${(t.hipR[0] + 14).toFixed(1)} ${((t.hipR[1] + hemY) * 0.5).toFixed(1)} ${(cx + spread + flutter).toFixed(1)} ${hemY.toFixed(1)}`,
    `Q ${cx.toFixed(1)} ${(hemY + 14).toFixed(1)} ${(cx - spread + flutter * 0.6).toFixed(1)} ${hemY.toFixed(1)}`,
    `Q ${(t.hipL[0] - 14).toFixed(1)} ${((t.hipL[1] + hemY) * 0.5).toFixed(1)} ${t.chestL[0].toFixed(1)} ${t.chestL[1].toFixed(1)} Z`,
  ].join(" ");
};

const kurtaPathD = (rig: ActorRig, tSec: number, seed: number): string => {
  const t = rig.segments.torso;
  const cx = (t.hipL[0] + t.hipR[0]) * 0.5;
  const hemY = rig.pose === "sit" ? t.hipL[1] + 50 : t.hipL[1] + 155;
  const w = rig.sideView ? 66 : 86;
  const fl = clothFlutter(tSec, seed + 3, 5);
  return [
    `M ${t.chestL[0].toFixed(1)} ${t.chestL[1].toFixed(1)}`,
    `L ${t.chestR[0].toFixed(1)} ${t.chestR[1].toFixed(1)}`,
    `L ${(cx + w + fl).toFixed(1)} ${hemY.toFixed(1)}`,
    `Q ${cx.toFixed(1)} ${(hemY + 12).toFixed(1)} ${(cx - w + fl * 0.6).toFixed(1)} ${hemY.toFixed(1)} Z`,
  ].join(" ");
};

/** Sculpted head silhouette (tapered jaw & chin, fuller cranium than a flat circle). */
const headContourD = (cx: number, cy: number, rx: number, ry: number, sideView: boolean): string => {
  if (sideView) {
    // Profile with subtle brow ridge, nose-bridge indent, chin prominence & occipital curve
    return [
      `M ${(cx - rx * 0.85).toFixed(1)} ${(cy - ry * 0.25).toFixed(1)}`,
      `C ${(cx - rx * 0.92).toFixed(1)} ${(cy - ry * 0.98).toFixed(1)}, ${(cx + rx * 0.52).toFixed(1)} ${(cy - ry * 1.08).toFixed(1)}, ${(cx + rx * 0.86).toFixed(1)} ${(cy - ry * 0.35).toFixed(1)}`,
      `Q ${(cx + rx * 0.92).toFixed(1)} ${(cy - ry * 0.08).toFixed(1)} ${(cx + rx * 1.02).toFixed(1)} ${(cy + ry * 0.14).toFixed(1)}`,
      `Q ${(cx + rx * 0.86).toFixed(1)} ${(cy + ry * 0.28).toFixed(1)} ${(cx + rx * 0.84).toFixed(1)} ${(cy + ry * 0.66).toFixed(1)}`,
      `Q ${(cx + rx * 0.72).toFixed(1)} ${(cy + ry * 0.98).toFixed(1)} ${(cx + rx * 0.15).toFixed(1)} ${(cy + ry * 0.96).toFixed(1)}`,
      `Q ${(cx - rx * 0.62).toFixed(1)} ${(cy + ry * 0.86).toFixed(1)} ${(cx - rx * 0.78).toFixed(1)} ${(cy + ry * 0.35).toFixed(1)}`,
      `Q ${(cx - rx * 0.88).toFixed(1)} ${(cy + ry * 0.05).toFixed(1)} ${(cx - rx * 0.85).toFixed(1)} ${(cy - ry * 0.25).toFixed(1)} Z`,
    ].join(" ");
  }
  // Sculpted front/3-4 cranium + cheekbones + tapered jaw & chin
  return [
    `M ${(cx - rx * 0.96).toFixed(1)} ${(cy - ry * 0.16).toFixed(1)}`,
    `C ${(cx - rx * 0.98).toFixed(1)} ${(cy - ry * 0.96).toFixed(1)}, ${(cx + rx * 0.98).toFixed(1)} ${(cy - ry * 0.96).toFixed(1)}, ${(cx + rx * 0.96).toFixed(1)} ${(cy - ry * 0.16).toFixed(1)}`,
    `Q ${(cx + rx * 0.94).toFixed(1)} ${(cy + ry * 0.42).toFixed(1)} ${(cx + rx * 0.68).toFixed(1)} ${(cy + ry * 0.78).toFixed(1)}`,
    `Q ${(cx + rx * 0.28).toFixed(1)} ${(cy + ry * 1.02).toFixed(1)} ${cx.toFixed(1)} ${(cy + ry * 1.02).toFixed(1)}`,
    `Q ${(cx - rx * 0.28).toFixed(1)} ${(cy + ry * 1.02).toFixed(1)} ${(cx - rx * 0.68).toFixed(1)} ${(cy + ry * 0.78).toFixed(1)}`,
    `Q ${(cx - rx * 0.94).toFixed(1)} ${(cy + ry * 0.42).toFixed(1)} ${(cx - rx * 0.96).toFixed(1)} ${(cy - ry * 0.16).toFixed(1)} Z`,
  ].join(" ");
};

const renderHatGeometry = (
  rig: ActorRig,
  strW: number,
  detW: number,
  silhouetteOnly: boolean
): React.ReactNode => {
  const o = rig.outfit;
  const hat = o.hat;
  if (!hat) return null;
  const { cx, cy, rx, ry, tiltDeg } = rig.segments.head;
  const topY = cy - ry;
  const col =
    o.hatColor ??
    ({
      beret: "#5b2a3a",
      peakcap: "#5f6b45",
      helmet: "#4f5d3c",
      patka: "#6b4a2c",
      sailor: "#f4f4f0",
      flight_helmet: "#a7b0ba",
      fieldcap: "#5f6b45",
      topi: "#f4f1e8",
      hijab: "#2f4f6f",
      dupatta: "#c25a7a",
      turban: "#c9822f",
      cap: o.cap ?? "#c9373a",
      hair: o.hair ?? "#1e1714",
      shako: "#3a3d47",
      shako_tall: "#3a3d47",
      tophat: "#2e2a36",
      bonnet: "#e9cf8f",
    } as Record<string, string>)[hat] ??
    "#5b2a3a";
  const badge = o.badge ?? "#d8b24a";
  const bandCol = o.hatBand ?? "#231a18";
  const fillCol = (c: string) => (silhouetteOnly ? "currentColor" : c);
  const sw = silhouetteOnly ? 0 : strW;
  const dw = silhouetteOnly ? 0 : detW;

  const wrap = (node: React.ReactNode) => (
    <g transform={`rotate(${tiltDeg.toFixed(2)}, ${cx.toFixed(1)}, ${cy.toFixed(1)})`}>{node}</g>
  );

  if (hat === "beret") {
    const dir = rig.sideView ? -1 : 1;
    const crownY = topY + ry * 0.28;
    const hairCol = o.hair ?? "#1c1512";
    return wrap(
      <g>
        {/* Nape & temple hairline visible beneath beret rim */}
        {!silhouetteOnly && (
          <path
            d={
              rig.sideView
                ? `M ${(cx - rx * 0.9).toFixed(1)} ${(crownY + 4).toFixed(1)} Q ${(cx - rx * 0.96).toFixed(1)} ${(cy + 8).toFixed(1)} ${(cx - rx * 0.62).toFixed(1)} ${(cy + ry * 0.34).toFixed(1)} L ${(cx - rx * 0.44).toFixed(1)} ${(crownY + 8).toFixed(1)} Z`
                : `M ${(cx - rx * 0.92).toFixed(1)} ${(crownY + 4).toFixed(1)} Q ${(cx - rx * 1.0).toFixed(1)} ${(cy - 2).toFixed(1)} ${(cx - rx * 0.86).toFixed(1)} ${(cy + 12).toFixed(1)} L ${(cx - rx * 0.72).toFixed(1)} ${(crownY + 10).toFixed(1)} Z M ${(cx + rx * 0.92).toFixed(1)} ${(crownY + 2).toFixed(1)} Q ${(cx + rx * 1.0).toFixed(1)} ${(cy - 2).toFixed(1)} ${(cx + rx * 0.86).toFixed(1)} ${(cy + 12).toFixed(1)} L ${(cx + rx * 0.72).toFixed(1)} ${(crownY + 8).toFixed(1)} Z`
            }
            fill={hairCol}
            stroke={INK}
            strokeWidth={detW}
          />
        )}
        {/* Soft tilted wool beret crown */}
        <ellipse
          cx={(cx - dir * 10).toFixed(1)}
          cy={(crownY - 10).toFixed(1)}
          rx={rx * 1.24}
          ry={ry * 0.38}
          transform={`rotate(${-6 * dir}, ${cx - dir * 10}, ${crownY - 10})`}
          fill={fillCol(col)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
        {/* Leather cap band aligned flush with tilted beret rim */}
        <path
          d={`M ${(cx - rx * 0.94).toFixed(1)} ${(crownY + 3).toFixed(1)} Q ${cx.toFixed(1)} ${(crownY + 13).toFixed(1)} ${(cx + rx * 0.94).toFixed(1)} ${(crownY + 2).toFixed(1)}`}
          transform={`rotate(${-4 * dir}, ${cx.toFixed(1)}, ${(crownY + 4).toFixed(1)})`}
          fill="none"
          stroke={silhouetteOnly ? "none" : bandCol}
          strokeWidth={Math.max(4, sw * 2.2)}
          strokeLinecap="round"
        />
        {!silhouetteOnly && !rig.backView && (
          <>
            <path
              d={`M ${(cx - dir * 20).toFixed(1)} ${(crownY - 22).toFixed(1)} Q ${(cx - dir * 2).toFixed(1)} ${(crownY - 28).toFixed(1)} ${(cx + dir * 28).toFixed(1)} ${(crownY - 14).toFixed(1)}`}
              fill="none"
              stroke={shade(col, 0.72)}
              strokeWidth={dw}
              strokeLinecap="round"
            />
            <circle cx={(cx + (rig.sideView ? 28 : -26)).toFixed(1)} cy={(crownY - 8).toFixed(1)} r={7} fill={badge} stroke={INK} strokeWidth={dw} />
          </>
        )}
      </g>
    );
  }

  if (hat === "peakcap" || hat === "fieldcap" || hat === "shako" || hat === "shako_tall") {
    const isPeak = hat === "peakcap";
    const isShako = hat === "shako" || hat === "shako_tall";
    const yb = topY + ry * 0.44;
    const ht = hat === "shako_tall" ? ry * 0.92 : isShako ? ry * 0.75 : isPeak ? ry * 0.58 : ry * 0.44;
    const wt = isPeak ? rx * 1.18 : rx * 1.02;
    return wrap(
      <g>
        <path
          d={`M ${(cx - rx * 0.96).toFixed(1)} ${yb.toFixed(1)} L ${(cx - wt).toFixed(1)} ${(yb - ht).toFixed(1)} Q ${cx.toFixed(1)} ${(yb - ht - 10).toFixed(1)} ${(cx + wt).toFixed(1)} ${(yb - ht).toFixed(1)} L ${(cx + rx * 0.96).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb + 10).toFixed(1)} ${(cx - rx * 0.96).toFixed(1)} ${yb.toFixed(1)} Z`}
          fill={fillCol(col)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        {/* Cap band */}
        {!silhouetteOnly && (
          <path
            d={`M ${(cx - rx * 0.96).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb + 10).toFixed(1)} ${(cx + rx * 0.96).toFixed(1)} ${yb.toFixed(1)} L ${(cx + rx * 0.98).toFixed(1)} ${(yb - 15).toFixed(1)} Q ${cx.toFixed(1)} ${(yb - 6).toFixed(1)} ${(cx - rx * 0.98).toFixed(1)} ${(yb - 15).toFixed(1)} Z`}
            fill={isPeak ? (o.hatBand ?? "#7a2430") : shade(col, 0.75)}
            stroke={INK}
            strokeWidth={dw}
          />
        )}
        {/* Peak / visor */}
        {rig.sideView ? (
          <path
            d={`M ${(cx + rx * 0.55).toFixed(1)} ${(yb - 2).toFixed(1)} Q ${(cx + rx * 1.32).toFixed(1)} ${(yb + 8).toFixed(1)} ${(cx + rx * 1.15).toFixed(1)} ${(yb + 16).toFixed(1)} L ${(cx + rx * 0.45).toFixed(1)} ${(yb + 6).toFixed(1)} Z`}
            fill={fillCol(isPeak || isShako ? "#18191e" : shade(col, 0.78))}
            stroke={silhouetteOnly ? "none" : INK}
            strokeWidth={sw}
          />
        ) : (
          <path
            d={`M ${(cx - rx * 0.82).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb + 22).toFixed(1)} ${(cx + rx * 0.82).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb + 8).toFixed(1)} ${(cx - rx * 0.82).toFixed(1)} ${yb.toFixed(1)} Z`}
            fill={fillCol(isPeak || isShako ? "#18191e" : shade(col, 0.78))}
            stroke={silhouetteOnly ? "none" : INK}
            strokeWidth={sw}
          />
        )}
        {!silhouetteOnly && !rig.backView && (
          <circle cx={(cx + (rig.sideView ? rx * 0.65 : 0)).toFixed(1)} cy={(yb - ht * 0.55).toFixed(1)} r={7.5} fill={badge} stroke={INK} strokeWidth={dw} />
        )}
      </g>
    );
  }

  if (hat === "helmet" || hat === "flight_helmet") {
    const yb = topY + ry * 0.52;
    return wrap(
      <g>
        <path
          d={`M ${(cx - rx * 1.12).toFixed(1)} ${yb.toFixed(1)} C ${(cx - rx * 1.14).toFixed(1)} ${(topY - 22).toFixed(1)}, ${(cx + rx * 1.14).toFixed(1)} ${(topY - 22).toFixed(1)}, ${(cx + rx * 1.12).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb + 10).toFixed(1)} ${(cx - rx * 1.12).toFixed(1)} ${yb.toFixed(1)} Z`}
          fill={fillCol(col)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
        {!silhouetteOnly && hat === "helmet" && (
          <>
            <path d={`M ${(cx - rx * 1.14).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb + 12).toFixed(1)} ${(cx + rx * 1.14).toFixed(1)} ${yb.toFixed(1)}`} fill="none" stroke={shade(col, 0.72)} strokeWidth={dw * 2.2} strokeLinecap="round" />
            <path d={`M ${(cx - rx * 0.4).toFixed(1)} ${(yb - 36).toFixed(1)} L ${(cx - rx * 0.25).toFixed(1)} ${(yb - 52).toFixed(1)} M ${cx.toFixed(1)} ${(yb - 42).toFixed(1)} L ${(cx + rx * 0.14).toFixed(1)} ${(yb - 56).toFixed(1)}`} stroke={shade(col, 0.68)} strokeWidth={dw} strokeLinecap="round" />
          </>
        )}
        {!silhouetteOnly && hat === "flight_helmet" && !rig.backView && (
          <ellipse cx={(cx + (rig.sideView ? 28 : 0)).toFixed(1)} cy={(yb - 10).toFixed(1)} rx={rig.sideView ? 28 : rx * 0.76} ry={16} fill="#28313c" stroke={INK} strokeWidth={sw} />
        )}
      </g>
    );
  }

  if (hat === "turban" || hat === "patka") {
    const isTurban = hat === "turban";
    const yb = topY + ry * 0.56;
    const hBoost = isTurban ? 30 : 14;
    return wrap(
      <g>
        <path
          d={`M ${(cx - rx * 1.06).toFixed(1)} ${yb.toFixed(1)} C ${(cx - rx * 1.14).toFixed(1)} ${(topY - hBoost).toFixed(1)}, ${(cx + rx * 1.14).toFixed(1)} ${(topY - hBoost).toFixed(1)}, ${(cx + rx * 1.06).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb - 16).toFixed(1)} ${(cx - rx * 1.06).toFixed(1)} ${yb.toFixed(1)} Z`}
          fill={fillCol(col)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
        {!silhouetteOnly && (
          <g fill="none" stroke={shade(col, 0.72)} strokeWidth={dw * 1.2} strokeLinecap="round">
            <path d={`M ${(cx - rx * 0.98).toFixed(1)} ${(yb - 14).toFixed(1)} Q ${cx.toFixed(1)} ${(yb - 34).toFixed(1)} ${(cx + rx * 0.98).toFixed(1)} ${(yb - 18).toFixed(1)}`} />
            <path d={`M ${(cx - rx * 0.88).toFixed(1)} ${(yb - 34).toFixed(1)} Q ${cx.toFixed(1)} ${(yb - 56).toFixed(1)} ${(cx + rx * 0.88).toFixed(1)} ${(yb - 38).toFixed(1)}`} />
            {isTurban && <path d={`M ${(cx - rx * 0.7).toFixed(1)} ${(yb - 52).toFixed(1)} Q ${cx.toFixed(1)} ${(yb - 72).toFixed(1)} ${(cx + rx * 0.7).toFixed(1)} ${(yb - 54).toFixed(1)}`} />}
          </g>
        )}
      </g>
    );
  }

  if (hat === "sailor") {
    const yb = topY + ry * 0.44;
    return wrap(
      <g>
        <rect x={(cx - rx * 0.88).toFixed(1)} y={(yb - 34).toFixed(1)} width={(rx * 1.76).toFixed(1)} height={34} rx={8} fill={fillCol("#1d2a4a")} stroke={silhouetteOnly ? "none" : INK} strokeWidth={sw} />
        <ellipse cx={cx.toFixed(1)} cy={(yb - 36).toFixed(1)} rx={rx * 1.04} ry={18} fill={fillCol(col)} stroke={silhouetteOnly ? "none" : INK} strokeWidth={sw} />
      </g>
    );
  }

  if (hat === "topi") {
    const yb = topY + ry * 0.34;
    return wrap(
      <g>
        <path
          d={`M ${(cx - rx * 0.84).toFixed(1)} ${yb.toFixed(1)} L ${(cx - rx * 0.78).toFixed(1)} ${(yb - 30).toFixed(1)} Q ${cx.toFixed(1)} ${(yb - 42).toFixed(1)} ${(cx + rx * 0.78).toFixed(1)} ${(yb - 30).toFixed(1)} L ${(cx + rx * 0.84).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb + 8).toFixed(1)} ${(cx - rx * 0.84).toFixed(1)} ${yb.toFixed(1)} Z`}
          fill={fillCol(col)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
        {!silhouetteOnly &&
          Array.from({ length: 7 }, (_, i) => (
            <circle key={i} cx={(cx - rx * 0.56 + i * rx * 0.185).toFixed(1)} cy={(yb - 13).toFixed(1)} r={2.2} fill={shade(col, 0.76)} />
          ))}
      </g>
    );
  }

  if (hat === "hijab" || hat === "dupatta") {
    const yb = topY + ry * 0.44;
    return wrap(
      <g>
        <path
          d={`M ${(cx - rx * 1.12).toFixed(1)} ${(cy + ry * 1.05).toFixed(1)} C ${(cx - rx * 1.24).toFixed(1)} ${(topY - 22).toFixed(1)}, ${(cx + rx * 1.24).toFixed(1)} ${(topY - 22).toFixed(1)}, ${(cx + rx * 1.12).toFixed(1)} ${(cy + ry * 1.05).toFixed(1)} Q ${cx.toFixed(1)} ${(cy + ry * 1.22).toFixed(1)} ${(cx - rx * 1.12).toFixed(1)} ${(cy + ry * 1.05).toFixed(1)} Z`}
          fill={fillCol(col)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
        {!silhouetteOnly && (
          <path
            d={`M ${(cx - rx * 0.96).toFixed(1)} ${(yb + 12).toFixed(1)} Q ${cx.toFixed(1)} ${(yb - 16).toFixed(1)} ${(cx + rx * 0.96).toFixed(1)} ${(yb + 12).toFixed(1)}`}
            fill="none"
            stroke={shade(col, 0.74)}
            strokeWidth={dw * 1.4}
          />
        )}
      </g>
    );
  }

  if (hat === "cap") {
    const yb = topY + ry * 0.46;
    return wrap(
      <g>
        <path
          d={`M ${(cx - rx * 0.98).toFixed(1)} ${yb.toFixed(1)} C ${(cx - rx * 1.02).toFixed(1)} ${(topY - 14).toFixed(1)}, ${(cx + rx * 1.02).toFixed(1)} ${(topY - 14).toFixed(1)}, ${(cx + rx * 0.98).toFixed(1)} ${yb.toFixed(1)} Z`}
          fill={fillCol(col)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
        <path
          d={
            rig.sideView
              ? `M ${(cx + rx * 0.45).toFixed(1)} ${yb.toFixed(1)} Q ${(cx + rx * 1.38).toFixed(1)} ${(yb + 4).toFixed(1)} ${(cx + rx * 1.22).toFixed(1)} ${(yb + 12).toFixed(1)} L ${(cx + rx * 0.38).toFixed(1)} ${(yb + 6).toFixed(1)} Z`
              : `M ${(cx - rx * 0.78).toFixed(1)} ${yb.toFixed(1)} Q ${cx.toFixed(1)} ${(yb + 18).toFixed(1)} ${(cx + rx * 0.78).toFixed(1)} ${yb.toFixed(1)} Z`
          }
          fill={fillCol(shade(col, 0.8))}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
      </g>
    );
  }

  // Hair (natural styled hair silhouette with temple locks & crown part)
  const hairCol = o.hair ?? "#1e1714";
  const cutY = topY + ry * 0.56;
  return wrap(
    <g>
      {rig.sideView ? (
        <path
          d={`M ${(cx - rx * 0.94).toFixed(1)} ${(cy + ry * 0.52).toFixed(1)} C ${(cx - rx * 1.08).toFixed(1)} ${(topY - 16).toFixed(1)}, ${(cx + rx * 0.84).toFixed(1)} ${(topY - 20).toFixed(1)}, ${(cx + rx * 0.88).toFixed(1)} ${cutY.toFixed(1)} Q ${(cx + rx * 0.38).toFixed(1)} ${(cutY - 8).toFixed(1)} ${(cx - rx * 0.12).toFixed(1)} ${(cutY + 10).toFixed(1)} Q ${(cx - rx * 0.48).toFixed(1)} ${(cy + ry * 0.28).toFixed(1)} ${(cx - rx * 0.94).toFixed(1)} ${(cy + ry * 0.52).toFixed(1)} Z`}
          fill={fillCol(hairCol)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
      ) : (
        <path
          d={`M ${(cx - rx * 1.0).toFixed(1)} ${(cy + ry * 0.14).toFixed(1)} C ${(cx - rx * 1.08).toFixed(1)} ${(topY - 20).toFixed(1)}, ${(cx + rx * 1.08).toFixed(1)} ${(topY - 20).toFixed(1)}, ${(cx + rx * 1.0).toFixed(1)} ${(cy + ry * 0.14).toFixed(1)} L ${(cx + rx * 0.88).toFixed(1)} ${(cutY + 12).toFixed(1)} Q ${(cx + rx * 0.42).toFixed(1)} ${(cutY - 12).toFixed(1)} ${(cx - rx * 0.06).toFixed(1)} ${(cutY - 4).toFixed(1)} Q ${(cx - rx * 0.56).toFixed(1)} ${(cutY - 10).toFixed(1)} ${(cx - rx * 0.88).toFixed(1)} ${(cutY + 12).toFixed(1)} Z`}
          fill={fillCol(hairCol)}
          stroke={silhouetteOnly ? "none" : INK}
          strokeWidth={sw}
        />
      )}
      {!silhouetteOnly && (
        <path
          d={`M ${(cx - rx * 0.32).toFixed(1)} ${(topY + 12).toFixed(1)} Q ${cx.toFixed(1)} ${(topY + 4).toFixed(1)} ${(cx + rx * 0.44).toFixed(1)} ${(topY + 16).toFixed(1)}`}
          fill="none"
          stroke={mix(hairCol, "#ffffff", 0.22)}
          strokeWidth={dw}
          strokeLinecap="round"
        />
      )}
    </g>
  );
};

/** Crisp vector eye (sclera, iris, pupil, corneal glint, animated upper lid & crease). */
const VectorEye: React.FC<{
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rig: ActorRig;
  sideSign: -1 | 1;
  strW: number;
  detW: number;
  uid: string;
}> = ({ cx, cy, rx, ry, rig, sideSign, strW, detW, uid }) => {
  const f = rig.face;
  if (f.eyeShape === "dash" || f.upperLidFrac >= 0.92) {
    return (
      <path
        d={`M ${(cx - rx).toFixed(1)} ${(cy + 1).toFixed(1)} Q ${cx.toFixed(1)} ${(cy + 4).toFixed(1)} ${(cx + rx).toFixed(1)} ${(cy + 1).toFixed(1)}`}
        fill="none"
        stroke={INK}
        strokeWidth={Math.max(2.6, strW * 1.25)}
        strokeLinecap="round"
      />
    );
  }
  if (f.eyeShape === "happy") {
    return (
      <path
        d={`M ${(cx - rx * 0.95).toFixed(1)} ${(cy + 3).toFixed(1)} Q ${cx.toFixed(1)} ${(cy - ry * 0.9).toFixed(1)} ${(cx + rx * 0.95).toFixed(1)} ${(cy + 3).toFixed(1)}`}
        fill="none"
        stroke={INK}
        strokeWidth={Math.max(2.8, strW * 1.3)}
        strokeLinecap="round"
      />
    );
  }
  if (f.eyeShape === "squeeze") {
    return (
      <path
        d={`M ${(cx + sideSign * rx * 0.85).toFixed(1)} ${(cy - ry * 0.65).toFixed(1)} L ${(cx - sideSign * rx * 0.7).toFixed(1)} ${cy.toFixed(1)} L ${(cx + sideSign * rx * 0.85).toFixed(1)} ${(cy + ry * 0.65).toFixed(1)}`}
        fill="none"
        stroke={INK}
        strokeWidth={Math.max(2.6, strW * 1.2)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  if (f.eyeShape === "spiral") {
    const pts: string[] = [];
    for (let t = 1; t < 16; t++) {
      pts.push(`${(cx + Math.cos(t * 0.95) * t * 0.72).toFixed(1)},${(cy + Math.sin(t * 0.95) * t * 0.72).toFixed(1)}`);
    }
    return <polyline points={pts.join(" ")} fill="none" stroke={INK} strokeWidth={Math.max(2.0, detW * 1.4)} strokeLinecap="round" />;
  }

  const sclRy = f.eyeShape === "wide" ? ry * 1.28 : ry;
  const lidY = cy - sclRy + f.upperLidFrac * sclRy * 1.95;
  const px = cx + f.lookX * rx * 0.34;
  const py = cy + 0.5;
  const pupilR = Math.max(3.2, rx * 0.42 * f.pupilScale);
  const clipId = `eye_${uid}_${sideSign}`;

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <ellipse cx={cx.toFixed(1)} cy={cy.toFixed(1)} rx={rx.toFixed(1)} ry={sclRy.toFixed(1)} />
        </clipPath>
      </defs>
      {/* Sclera */}
      <ellipse cx={cx.toFixed(1)} cy={cy.toFixed(1)} rx={rx.toFixed(1)} ry={sclRy.toFixed(1)} fill="#fcfaf5" stroke={INK} strokeWidth={detW} />
      <g clipPath={`url(#${clipId})`}>
        {/* Iris & Pupil */}
        <circle cx={px.toFixed(1)} cy={py.toFixed(1)} r={(pupilR * 1.28).toFixed(1)} fill="#342622" />
        <circle cx={px.toFixed(1)} cy={py.toFixed(1)} r={pupilR.toFixed(1)} fill={INK} />
        <circle cx={(px - pupilR * 0.35).toFixed(1)} cy={(py - pupilR * 0.35).toFixed(1)} r={(pupilR * 0.32).toFixed(1)} fill="#ffffff" opacity={0.85} />
        {/* Upper eyelid drop */}
        {f.upperLidFrac > 0.02 && (
          <rect
            x={(cx - rx - 2).toFixed(1)}
            y={(cy - sclRy - 4).toFixed(1)}
            width={(rx * 2 + 4).toFixed(1)}
            height={Math.max(0, lidY - (cy - sclRy - 4)).toFixed(1)}
            fill={rig.skinShadow}
          />
        )}
      </g>
      {/* Upper lash line + subtle upper crease */}
      <path
        d={`M ${(cx - rx * 1.05).toFixed(1)} ${Math.max(cy - sclRy, lidY).toFixed(1)} Q ${cx.toFixed(1)} ${(Math.max(cy - sclRy, lidY) - 2).toFixed(1)} ${(cx + rx * 1.05).toFixed(1)} ${Math.max(cy - sclRy, lidY).toFixed(1)}`}
        fill="none"
        stroke={INK}
        strokeWidth={Math.max(2.4, strW * 1.05)}
        strokeLinecap="round"
      />
    </g>
  );
};

const renderVectorFace = (rig: ActorRig, strW: number, detW: number, uid: string): React.ReactNode => {
  if (rig.backView) return null;
  const { cx, cy, rx, ry, tiltDeg } = rig.segments.head;
  const f = rig.face;
  const u = rx / 50;
  const eyeY = cy - ry * 0.04;
  const eyeRx = 11.5 * u;
  const eyeRy = 9.0 * u;
  const browY = eyeY - (MILITARY_HATS.has(rig.outfit.hat ?? "") ? 16 : 19) * u;
  const mouthY = cy + ry * 0.44;
  const mouthX = rig.sideView ? cx + rx * 0.48 : cx;
  const hairCol = rig.outfit.hair ?? "#1e1714";

  const renderMouth = (mx: number, my: number, scaleX: number) => {
    const mw = Math.max(2.6, strW * 1.05);
    const w = 14 * u * scaleX;
    switch (f.mouthKind) {
      case "frown":
        return <path d={`M ${(mx - w).toFixed(1)} ${(my + 4).toFixed(1)} Q ${mx.toFixed(1)} ${(my - 5).toFixed(1)} ${(mx + w).toFixed(1)} ${(my + 4).toFixed(1)}`} fill="none" stroke={INK} strokeWidth={mw} strokeLinecap="round" />;
      case "smirk":
        return <path d={`M ${(mx - w * 0.8).toFixed(1)} ${(my + 1).toFixed(1)} Q ${(mx + w * 0.2).toFixed(1)} ${(my + 6).toFixed(1)} ${(mx + w).toFixed(1)} ${(my - 3).toFixed(1)}`} fill="none" stroke={INK} strokeWidth={mw} strokeLinecap="round" />;
      case "smile":
        return <path d={`M ${(mx - w * 1.05).toFixed(1)} ${(my - 2).toFixed(1)} Q ${mx.toFixed(1)} ${(my + 11).toFixed(1)} ${(mx + w * 1.05).toFixed(1)} ${(my - 2).toFixed(1)}`} fill="none" stroke={INK} strokeWidth={mw} strokeLinecap="round" />;
      case "grin":
        return (
          <g>
            <path d={`M ${(mx - w * 1.15).toFixed(1)} ${(my - 2).toFixed(1)} L ${(mx + w * 1.15).toFixed(1)} ${(my - 2).toFixed(1)} Q ${mx.toFixed(1)} ${(my + 17).toFixed(1)} ${(mx - w * 1.15).toFixed(1)} ${(my - 2).toFixed(1)} Z`} fill="#6b2029" stroke={INK} strokeWidth={detW} />
            <path d={`M ${(mx - w).toFixed(1)} ${(my - 1).toFixed(1)} L ${(mx + w).toFixed(1)} ${(my - 1).toFixed(1)} L ${(mx + w * 0.7).toFixed(1)} ${(my + 4).toFixed(1)} L ${(mx - w * 0.7).toFixed(1)} ${(my + 4).toFixed(1)} Z`} fill="#ffffff" />
          </g>
        );
      case "laugh":
        return (
          <g>
            <path d={`M ${(mx - w * 1.3).toFixed(1)} ${(my - 3).toFixed(1)} L ${(mx + w * 1.3).toFixed(1)} ${(my - 3).toFixed(1)} Q ${mx.toFixed(1)} ${(my + 22).toFixed(1)} ${(mx - w * 1.3).toFixed(1)} ${(my - 3).toFixed(1)} Z`} fill="#5e1b24" stroke={INK} strokeWidth={detW} />
            <path d={`M ${(mx - w * 1.05).toFixed(1)} ${(my - 2).toFixed(1)} L ${(mx + w * 1.05).toFixed(1)} ${(my - 2).toFixed(1)} L ${(mx + w * 0.8).toFixed(1)} ${(my + 4).toFixed(1)} L ${(mx - w * 0.8).toFixed(1)} ${(my + 4).toFixed(1)} Z`} fill="#ffffff" />
            <ellipse cx={mx.toFixed(1)} cy={(my + 12).toFixed(1)} rx={(w * 0.55).toFixed(1)} ry={5} fill="#e46874" />
          </g>
        );
      case "o":
        return <ellipse cx={(mx + 2).toFixed(1)} cy={(my + 2).toFixed(1)} rx={(5.5 * u).toFixed(1)} ry={(6.5 * u).toFixed(1)} fill="#6b2029" stroke={INK} strokeWidth={detW} />;
      case "O":
        return <ellipse cx={mx.toFixed(1)} cy={(my + 4).toFixed(1)} rx={(10 * u * scaleX).toFixed(1)} ry={(13 * u).toFixed(1)} fill="#5e1b24" stroke={INK} strokeWidth={detW} />;
      case "wave":
        return (
          <path
            d={`M ${(mx - w).toFixed(1)} ${(my + 2).toFixed(1)} Q ${(mx - w * 0.35).toFixed(1)} ${(my - 3).toFixed(1)} ${mx.toFixed(1)} ${(my + 2).toFixed(1)} T ${(mx + w).toFixed(1)} ${(my + 2).toFixed(1)}`}
            fill="none"
            stroke={INK}
            strokeWidth={mw}
            strokeLinecap="round"
          />
        );
      case "teeth":
        return (
          <g>
            <rect x={(mx - w).toFixed(1)} y={(my - 4).toFixed(1)} width={(w * 2).toFixed(1)} height={9} rx={3} fill="#ffffff" stroke={INK} strokeWidth={detW} />
            <line x1={(mx - w * 0.33).toFixed(1)} y1={(my - 4).toFixed(1)} x2={(mx - w * 0.33).toFixed(1)} y2={(my + 5).toFixed(1)} stroke={INK} strokeWidth={detW} />
            <line x1={(mx + w * 0.33).toFixed(1)} y1={(my - 4).toFixed(1)} x2={(mx + w * 0.33).toFixed(1)} y2={(my + 5).toFixed(1)} stroke={INK} strokeWidth={detW} />
          </g>
        );
      case "lick":
        return (
          <g>
            <path d={`M ${(mx - w).toFixed(1)} ${(my - 1).toFixed(1)} Q ${mx.toFixed(1)} ${(my + 9).toFixed(1)} ${(mx + w).toFixed(1)} ${(my - 1).toFixed(1)}`} fill="none" stroke={INK} strokeWidth={mw} strokeLinecap="round" />
            <ellipse cx={(mx + w * 0.55).toFixed(1)} cy={(my + 6).toFixed(1)} rx={5} ry={6.5} fill="#e86e78" stroke={INK} strokeWidth={detW} />
          </g>
        );
      case "neutral":
      default:
        return <path d={`M ${(mx - w * 0.85).toFixed(1)} ${(my + 1).toFixed(1)} Q ${mx.toFixed(1)} ${(my + 2.5).toFixed(1)} ${(mx + w * 0.85).toFixed(1)} ${my.toFixed(1)}`} fill="none" stroke={INK} strokeWidth={mw} strokeLinecap="round" />;
    }
  };

  return (
    <g transform={`rotate(${tiltDeg.toFixed(2)}, ${cx.toFixed(1)}, ${cy.toFixed(1)})`}>
      {rig.sideView ? (
        <>
          <VectorEye cx={cx + rx * 0.42} cy={eyeY} rx={eyeRx * 0.92} ry={eyeRy} rig={rig} sideSign={1} strW={strW} detW={detW} uid={uid} />
          {/* Tapered vector eyebrow */}
          <path
            d={`M ${(cx + rx * 0.62).toFixed(1)} ${(browY + f.browInnerY).toFixed(1)} Q ${(cx + rx * 0.4).toFixed(1)} ${(browY - 4 + (f.browInnerY + f.browOuterY) * 0.5).toFixed(1)} ${(cx + rx * 0.16).toFixed(1)} ${(browY + f.browOuterY).toFixed(1)}`}
            fill="none"
            stroke={INK}
            strokeWidth={Math.max(3.6, strW * 1.5)}
            strokeLinecap="round"
          />
          {/* Nose silhouette curve */}
          <path
            d={`M ${(cx + rx * 0.72).toFixed(1)} ${(eyeY + 3).toFixed(1)} Q ${(cx + rx * 1.06).toFixed(1)} ${(cy + ry * 0.16).toFixed(1)} ${(cx + rx * 0.78).toFixed(1)} ${(cy + ry * 0.22).toFixed(1)}`}
            fill="none"
            stroke={INK}
            strokeWidth={strW}
            strokeLinecap="round"
          />
          {/* Beard silhouette (profile) */}
          {rig.outfit.beard && (
            <path
              d={`M ${(cx + rx * 0.08).toFixed(1)} ${(cy + ry * 0.26).toFixed(1)} Q ${(cx + rx * 0.78).toFixed(1)} ${(cy + ry * 0.38).toFixed(1)} ${(cx + rx * 0.86).toFixed(1)} ${(cy + ry * 0.74).toFixed(1)} Q ${(cx + rx * 0.56).toFixed(1)} ${(cy + ry * 1.04).toFixed(1)} ${(cx - rx * 0.18).toFixed(1)} ${(cy + ry * 0.96).toFixed(1)} Q ${(cx - rx * 0.44).toFixed(1)} ${(cy + ry * 0.68).toFixed(1)} ${(cx - rx * 0.22).toFixed(1)} ${(cy + ry * 0.28).toFixed(1)} Z`}
              fill={rig.outfit.beard}
              stroke={INK}
              strokeWidth={detW}
            />
          )}
          {renderMouth(mouthX, mouthY, 0.72)}
          {rig.outfit.moustache && (
            <path
              d={`M ${(cx + rx * 0.72).toFixed(1)} ${(mouthY - 9).toFixed(1)} Q ${(cx + rx * 0.44).toFixed(1)} ${(mouthY - 11).toFixed(1)} ${(cx + rx * 0.28).toFixed(1)} ${(mouthY - 3).toFixed(1)}`}
              fill="none"
              stroke={rig.outfit.moustache}
              strokeWidth={Math.max(4.2, strW * 1.65)}
              strokeLinecap="round"
            />
          )}
        </>
      ) : (
        <>
          {/* Front / 3-4 face: both eyes, brows, nose bridge & tip, beard/moustache, mouth */}
          {([-1, 1] as const).map((side) => {
            const ex = cx + side * rx * 0.4;
            return (
              <g key={side}>
                <VectorEye cx={ex} cy={eyeY} rx={eyeRx} ry={eyeRy} rig={rig} sideSign={side} strW={strW} detW={detW} uid={uid} />
                <path
                  d={`M ${(ex - side * 12 * u).toFixed(1)} ${(browY + f.browInnerY).toFixed(1)} Q ${ex.toFixed(1)} ${(browY - 3 + (f.browInnerY + f.browOuterY) * 0.5).toFixed(1)} ${(ex + side * 12 * u).toFixed(1)} ${(browY + f.browOuterY).toFixed(1)}`}
                  fill="none"
                  stroke={INK}
                  strokeWidth={Math.max(3.6, strW * 1.5)}
                  strokeLinecap="round"
                />
              </g>
            );
          })}
          {/* Sculpted nose bridge + tip */}
          <path
            d={`M ${(cx + 2 * u).toFixed(1)} ${(eyeY + 3).toFixed(1)} L ${(cx + 4 * u).toFixed(1)} ${(cy + ry * 0.18).toFixed(1)} Q ${cx.toFixed(1)} ${(cy + ry * 0.24).toFixed(1)} ${(cx - 5 * u).toFixed(1)} ${(cy + ry * 0.2).toFixed(1)}`}
            fill="none"
            stroke={INK}
            strokeWidth={detW * 1.25}
            strokeLinecap="round"
          />
          {/* Beard silhouette (contoured jaw beard with natural cheek notch) */}
          {rig.outfit.beard && (
            <path
              d={`M ${(cx - rx * 0.86).toFixed(1)} ${(cy + ry * 0.16).toFixed(1)} Q ${(cx - rx * 0.42).toFixed(1)} ${(cy + ry * 0.34).toFixed(1)} ${cx.toFixed(1)} ${(cy + ry * 0.3).toFixed(1)} Q ${(cx + rx * 0.42).toFixed(1)} ${(cy + ry * 0.34).toFixed(1)} ${(cx + rx * 0.86).toFixed(1)} ${(cy + ry * 0.16).toFixed(1)} Q ${(cx + rx * 0.92).toFixed(1)} ${(cy + ry * 0.72).toFixed(1)} ${(cx + rx * 0.56).toFixed(1)} ${(cy + ry * 0.96).toFixed(1)} Q ${cx.toFixed(1)} ${(cy + ry * 1.1).toFixed(1)} ${(cx - rx * 0.56).toFixed(1)} ${(cy + ry * 0.96).toFixed(1)} Q ${(cx - rx * 0.92).toFixed(1)} ${(cy + ry * 0.72).toFixed(1)} ${(cx - rx * 0.86).toFixed(1)} ${(cy + ry * 0.16).toFixed(1)} Z`}
              fill={rig.outfit.beard}
              stroke={INK}
              strokeWidth={detW}
            />
          )}
          {renderMouth(mouthX, mouthY, 1)}
          {/* Moustache */}
          {rig.outfit.moustache &&
            ([-1, 1] as const).map((s) => (
              <path
                key={s}
                d={`M ${(mouthX + s * 2 * u).toFixed(1)} ${(mouthY - 9).toFixed(1)} Q ${(mouthX + s * 13 * u).toFixed(1)} ${(mouthY - 11).toFixed(1)} ${(mouthX + s * 21 * u).toFixed(1)} ${(mouthY - 5).toFixed(1)}`}
                fill="none"
                stroke={rig.outfit.moustache}
                strokeWidth={Math.max(4.0, strW * 1.5)}
                strokeLinecap="round"
              />
            ))}
          {/* Subtle temple hair locks if hatless/beret */}
          {!rig.outfit.hat && (
            <path d={`M ${(cx - rx * 0.9).toFixed(1)} ${(eyeY - 12).toFixed(1)} L ${(cx - rx * 0.86).toFixed(1)} ${(eyeY + 6).toFixed(1)}`} stroke={hairCol} strokeWidth={detW * 1.5} />
          )}
        </>
      )}
      {f.sweatDrop && (
        <path
          d={`M ${(cx + rx * 0.82).toFixed(1)} ${(eyeY - 26).toFixed(1)} Q ${(cx + rx * 0.94).toFixed(1)} ${(eyeY - 10).toFixed(1)} ${(cx + rx * 0.82).toFixed(1)} ${(eyeY - 6).toFixed(1)} Q ${(cx + rx * 0.7).toFixed(1)} ${(eyeY - 10).toFixed(1)} ${(cx + rx * 0.82).toFixed(1)} ${(eyeY - 26).toFixed(1)} Z`}
          fill="#9fd4ff"
          stroke={INK}
          strokeWidth={detW}
        />
      )}
      {/* Respectful niqab cloth veil over lower face */}
      {rig.outfit.niqab && (
        <path
          d={`M ${(cx - rx * 0.92).toFixed(1)} ${(eyeY + 12).toFixed(1)} Q ${cx.toFixed(1)} ${(eyeY + 8).toFixed(1)} ${(cx + rx * 0.92).toFixed(1)} ${(eyeY + 12).toFixed(1)} Q ${(cx + rx * 0.72).toFixed(1)} ${(cy + ry * 0.94).toFixed(1)} ${cx.toFixed(1)} ${(cy + ry * 1.04).toFixed(1)} Q ${(cx - rx * 0.72).toFixed(1)} ${(cy + ry * 0.94).toFixed(1)} ${(cx - rx * 0.92).toFixed(1)} ${(eyeY + 12).toFixed(1)} Z`}
          fill={rig.outfit.niqab}
          stroke={INK}
          strokeWidth={detW}
        />
      )}
    </g>
  );
};

const renderRifleSvg = (butt: P2, muzzle: P2, magSide: 1 | -1, strW: number, detW: number) => {
  const dx = muzzle[0] - butt[0];
  const dy = muzzle[1] - butt[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy * magSide;
  const ny = ux * magSide;
  const at = (t: number, off = 0): P2 => [butt[0] + dx * t + nx * off, butt[1] + dy * t + ny * off];
  const seg = (t0: number, t1: number, w0: number, w1: number, fill: string) => (
    <polygon points={ptsAttr([at(t0, -w0 / 2), at(t1, -w1 / 2), at(t1, w1 / 2), at(t0, w0 / 2)])} fill={fill} stroke={INK} strokeWidth={detW} strokeLinejoin="round" />
  );
  return (
    <g>
      <path d={`M ${at(0.12, -6)[0].toFixed(1)} ${at(0.12, -6)[1].toFixed(1)} Q ${at(0.42, -16)[0].toFixed(1)} ${at(0.42, -16)[1].toFixed(1)} ${at(0.7, -6)[0].toFixed(1)} ${at(0.7, -6)[1].toFixed(1)}`} fill="none" stroke="#55603e" strokeWidth={strW * 1.1} strokeLinecap="round" />
      {seg(0, 0.3, 18, 12, "#6b4a2c")}
      {seg(0.28, 0.56, 13, 13, "#3b3f44")}
      <polygon points={ptsAttr([at(0.44, 6), at(0.5, 6), at(0.53, 24), at(0.46, 24)])} fill="#2c2f33" stroke={INK} strokeWidth={detW} />
      {seg(0.55, 0.78, 11, 10, "#5a4a36")}
      {seg(0.77, 1.0, 5, 5, "#2a2d31")}
    </g>
  );
};

export type Actor2DProps = {
  rig: ActorRig;
  tSec: number;
  uid: string;
  fireBounce?: number;
  fireSide?: -1 | 0 | 1;
  /** When true, renders a clean solid silhouette in shadowColor (for pose-following cast shadows). */
  shadowColor?: string;
};

export const Actor2D: React.FC<Actor2DProps> = ({ rig, tSec, uid, fireBounce = 0, fireSide = 0, shadowColor }) => {
  const o = rig.outfit;
  const s = rig.strokes;
  const silW = s.silhouetteRig;
  const strW = s.structureRig;
  const detW = s.detailRig;

  const legCol = shadowColor ?? mix(o.pants, INK, 0.22);
  const farLegCol = shadowColor ?? mix(o.pants, INK, 0.45);
  const armCol = shadowColor ?? o.jacket;
  const farArmCol = shadowColor ?? shade(o.jacket, 0.8);
  const bootCol = shadowColor ?? (o.boots === INK ? "#221a26" : o.boots);
  const farBootCol = shadowColor ?? (o.boots === INK ? "#18121b" : shade(o.boots, 0.82));
  const skinCol = shadowColor ?? rig.skin;
  const jacketCol = shadowColor ?? o.jacket;
  const t = rig.segments.torso;
  const h = rig.segments.head;
  const isRobe = !!o.robe && rig.pose !== "sit";
  const isDress = (!!o.dress || isRobe) && rig.pose !== "sit";
  const isMilitary = !!(o.epaulettes || o.pockets || MILITARY_HATS.has(o.hat ?? ""));
  const bodyClipId = `ac_bdy_${uid}`;
  const headClipId = `ac_hd_${uid}`;

  const shY = (t.shoulderL[1] + t.shoulderR[1]) * 0.5;
  const neckX = rig.joints.neckBase[0] - 19;
  const neckY0 = h.cy + h.ry * 0.36;
  const neckH = Math.max(54, shY + 26 - neckY0);
  const headD = headContourD(h.cx, h.cy, h.rx, h.ry, rig.sideView);
  const torsoD = isDress ? robeOrDressPathD(rig, isRobe, tSec, o.hatColor?.length ?? 7) : torsoPathD(rig);
  const legLD = chainPathD(rig.segments.legL);
  const legRD = chainPathD(rig.segments.legR);
  const armLD = chainPathD(rig.segments.armL);
  const armRD = chainPathD(rig.segments.armR);
  const bootLD = bootPathD(rig.segments.bootL, rig.sideView, rig.sideView ? 1 : -1);
  const bootRD = bootPathD(rig.segments.bootR, rig.sideView, 1);

  if (shadowColor) {
    return (
      <g fill={shadowColor} stroke="none">
        {!isRobe && <path d={legLD} />}
        {!isRobe && <path d={legRD} />}
        <path d={bootLD} />
        <path d={bootRD} />
        <path d={armLD} />
        <rect x={neckX.toFixed(1)} y={neckY0.toFixed(1)} width={38} height={neckH.toFixed(1)} rx={10} />
        <path d={torsoD} />
        <path d={armRD} />
        <g transform={`rotate(${h.tiltDeg.toFixed(2)}, ${h.cx.toFixed(1)}, ${h.cy.toFixed(1)})`}>
          <path d={headD} />
        </g>
        <g style={{ color: shadowColor }}>{renderHatGeometry(rig, strW, detW, true)}</g>
      </g>
    );
  }

  const renderBootDetail = (b: BootSpec, col: string, frontSign: number) => (
    <g>
      {/* Boot sole tread & toe cap seam */}
      <line
        x1={(b.heel[0]).toFixed(1)}
        y1={(b.soleY - 2).toFixed(1)}
        x2={(b.toe[0]).toFixed(1)}
        y2={(b.soleY - 2).toFixed(1)}
        stroke={INK}
        strokeWidth={strW}
        strokeLinecap="round"
      />
      {/* Boot cuff / ankle wrap */}
      <rect
        x={(b.cuffTop[0] - b.cuffWidth * 0.52).toFixed(1)}
        y={(b.cuffTop[1] - 5).toFixed(1)}
        width={(b.cuffWidth * 1.04).toFixed(1)}
        height={11 * b.scale}
        rx={4}
        fill={shade(col, 1.15)}
        stroke={INK}
        strokeWidth={detW}
      />
      {/* Fine lace / toe seam */}
      <line
        x1={(b.ankle[0] + frontSign * 4 * b.scale).toFixed(1)}
        y1={(b.ankle[1] + 5 * b.scale).toFixed(1)}
        x2={(b.ankle[0] + frontSign * 16 * b.scale).toFixed(1)}
        y2={(b.ankle[1] + 10 * b.scale).toFixed(1)}
        stroke={INK}
        strokeWidth={detW}
        strokeLinecap="round"
      />
    </g>
  );

  const renderArm = (arm: SegmentChain, pathD: string, col: string, sideSign: -1 | 1) => {
    const [hx, hy] = arm.end;
    const hr = arm.rEnd * 1.18;
    return (
      <g>
        <path d={pathD} fill={col} stroke={INK} strokeWidth={strW} strokeLinejoin="round" />
        {/* Sleeve cuff seam & elbow fold line */}
        <line
          x1={(arm.end[0] - arm.rEnd * 0.7).toFixed(1)}
          y1={(arm.end[1] - 8).toFixed(1)}
          x2={(arm.end[0] + arm.rEnd * 0.7).toFixed(1)}
          y2={(arm.end[1] - 8).toFixed(1)}
          stroke={INK}
          strokeWidth={detW}
        />
        <path
          d={`M ${(arm.mid[0] - sideSign * 7).toFixed(1)} ${(arm.mid[1] - 2).toFixed(1)} Q ${arm.mid[0].toFixed(1)} ${(arm.mid[1] + 5).toFixed(1)} ${(arm.mid[0] + sideSign * 7).toFixed(1)} ${(arm.mid[1] - 1).toFixed(1)}`}
          fill="none"
          stroke={shade(col, 0.65)}
          strokeWidth={detW}
          strokeLinecap="round"
        />
        {/* Sculpted hand + thumb */}
        <ellipse cx={hx.toFixed(1)} cy={(hy + hr * 0.35).toFixed(1)} rx={hr} ry={hr * 1.12} fill={skinCol} stroke={INK} strokeWidth={strW} />
        <ellipse cx={(hx - sideSign * hr * 0.65).toFixed(1)} cy={(hy + hr * 0.1).toFixed(1)} rx={hr * 0.42} ry={hr * 0.65} fill={skinCol} stroke={INK} strokeWidth={detW} />
      </g>
    );
  };

  const cx = (t.hipL[0] + t.hipR[0]) * 0.5;
  const chY = (t.chestL[1] + t.chestR[1]) * 0.5;
  const waY = (t.waistL[1] + t.waistR[1]) * 0.5;
  const hpY = (t.hipL[1] + t.hipR[1]) * 0.5;
  const torsoSpan = Math.abs(t.chestR[0] - t.chestL[0]);

  return (
    <g>
      <defs>
        <clipPath id={bodyClipId}>
          <path d={torsoD} />
        </clipPath>
        <clipPath id={headClipId}>
          <path d={headD} />
        </clipPath>
      </defs>

      {/* LAYER 1: Outer silhouette pass (~8 px at 1080 wide) behind all fills so internal joints stay clean */}
      <g fill={INK} stroke={INK} strokeWidth={silW * 2} strokeLinejoin="round" strokeLinecap="round">
        {!isRobe && <path d={legLD} />}
        {!isRobe && <path d={legRD} />}
        <path d={bootLD} />
        <path d={bootRD} />
        <path d={armLD} />
        {o.tunic && !isDress && <path d={kurtaPathD(rig, tSec, 11)} />}
        <rect x={neckX.toFixed(1)} y={neckY0.toFixed(1)} width={38} height={neckH.toFixed(1)} rx={10} />
        <path d={torsoD} />
        <path d={armRD} />
        <g transform={`rotate(${h.tiltDeg.toFixed(2)}, ${h.cx.toFixed(1)}, ${h.cy.toFixed(1)})`}>
          <path d={headD} />
        </g>
        <g style={{ color: INK }}>{renderHatGeometry(rig, strW, detW, true)}</g>
      </g>

      {/* LAYER 2: Far limbs & legs */}
      {!isRobe && (
        <g>
          {/* Left / far leg */}
          <path d={legLD} fill={rig.sideView ? farLegCol : legCol} stroke={INK} strokeWidth={strW} strokeLinejoin="round" />
          {/* Knee fold line */}
          <path
            d={`M ${(rig.joints.kneeL[0] - 9).toFixed(1)} ${rig.joints.kneeL[1].toFixed(1)} Q ${rig.joints.kneeL[0].toFixed(1)} ${(rig.joints.kneeL[1] + 5).toFixed(1)} ${(rig.joints.kneeL[0] + 9).toFixed(1)} ${rig.joints.kneeL[1].toFixed(1)}`}
            fill="none"
            stroke={shade(legCol, 0.65)}
            strokeWidth={detW}
          />
          <path d={bootLD} fill={rig.sideView ? farBootCol : bootCol} stroke={INK} strokeWidth={strW} strokeLinejoin="round" />
          {renderBootDetail(rig.segments.bootL, rig.sideView ? farBootCol : bootCol, rig.sideView ? 1 : -1)}

          {/* Right / near leg */}
          <path d={legRD} fill={legCol} stroke={INK} strokeWidth={strW} strokeLinejoin="round" />
          <path
            d={`M ${(rig.joints.kneeR[0] - 9).toFixed(1)} ${rig.joints.kneeR[1].toFixed(1)} Q ${rig.joints.kneeR[0].toFixed(1)} ${(rig.joints.kneeR[1] + 5).toFixed(1)} ${(rig.joints.kneeR[0] + 9).toFixed(1)} ${rig.joints.kneeR[1].toFixed(1)}`}
            fill="none"
            stroke={shade(legCol, 0.65)}
            strokeWidth={detW}
          />
          <path d={bootRD} fill={bootCol} stroke={INK} strokeWidth={strW} strokeLinejoin="round" />
          {renderBootDetail(rig.segments.bootR, bootCol, 1)}
        </g>
      )}
      {isRobe && (
        <g>
          <path d={bootLD} fill={bootCol} stroke={INK} strokeWidth={strW} />
          <path d={bootRD} fill={bootCol} stroke={INK} strokeWidth={strW} />
        </g>
      )}

      {/* Far arm */}
      {renderArm(rig.segments.armL, armLD, rig.sideView ? farArmCol : armCol, -1)}

      {/* Kurta / tunic skirt below belt */}
      {o.tunic && !isDress && (
        <g>
          <path d={kurtaPathD(rig, tSec, 11)} fill={o.tunic} stroke={INK} strokeWidth={strW} strokeLinejoin="round" />
          <line x1={cx.toFixed(1)} y1={waY.toFixed(1)} x2={cx.toFixed(1)} y2={(hpY + 140).toFixed(1)} stroke={shade(o.tunic, 0.72)} strokeWidth={detW} />
        </g>
      )}

      {/* Rifle behind body if front view */}
      {rig.rifle && !rig.sideView && renderRifleSvg(rig.rifle.butt, rig.rifle.muzzle, rig.rifle.magSide, strW, detW)}
      {rig.sword && (
        <line
          x1={rig.sword.hilt[0].toFixed(1)}
          y1={rig.sword.hilt[1].toFixed(1)}
          x2={rig.sword.tip[0].toFixed(1)}
          y2={rig.sword.tip[1].toFixed(1)}
          stroke="#c9ccd2"
          strokeWidth={strW * 1.4}
          strokeLinecap="round"
        />
      )}

      {/* Neck cylinder seated behind jacket collar (bottom) and jaw (top) */}
      <rect
        x={neckX.toFixed(1)}
        y={neckY0.toFixed(1)}
        width={38}
        height={neckH.toFixed(1)}
        rx={10}
        fill={rig.skinShadow}
        stroke={INK}
        strokeWidth={strW}
      />

      {/* LAYER 3: Torso / Jacket / Dress with uniform detail */}
      <g>
        <path d={torsoD} fill={isRobe ? o.robe! : isDress ? o.dress! : jacketCol} stroke={INK} strokeWidth={strW} strokeLinejoin="round" />
        <g clipPath={`url(#${bodyClipId})`}>
          {/* Cel shadow edge on far side of torso */}
          <rect
            x={(cx + torsoSpan * 0.24).toFixed(1)}
            y={(shY - 40).toFixed(1)}
            width={(torsoSpan * 0.45).toFixed(1)}
            height={520}
            fill={shade(isRobe ? o.robe! : isDress ? o.dress! : jacketCol, 0.74)}
            opacity={0.42}
          />
          {/* Camouflage blotches */}
          {o.camo?.map((cm, ci) => (
            <ellipse
              key={`cm_${ci}`}
              cx={(cx + ((ci % 2 ? 1 : -1) * (18 + ci * 9))).toFixed(1)}
              cy={(chY + 18 + ci * 34).toFixed(1)}
              rx={22 + (ci % 2) * 8}
              ry={12 + (ci % 3) * 4}
              fill={cm}
              opacity={0.85}
            />
          ))}
          {/* Center button placket + cloth fold lines */}
          {!rig.backView && !rig.sideView && !isDress && (
            <>
              <line x1={cx.toFixed(1)} y1={shY.toFixed(1)} x2={cx.toFixed(1)} y2={(hpY + 16).toFixed(1)} stroke={INK} strokeWidth={detW} />
              {[0.18, 0.42, 0.66].map((f, bi) => (
                <circle key={bi} cx={(cx + 4).toFixed(1)} cy={((shY + (waY - shY) * f)).toFixed(1)} r={3.2} fill={o.buttons ?? shade(jacketCol, 0.65)} stroke={INK} strokeWidth={detW * 0.8} />
              ))}
            </>
          )}
          {/* Chest pocket seams (stitched flap + pleat + button) */}
          {o.pockets && !rig.backView && (
            <g>
              {(rig.sideView ? [1] : [-1, 1]).map((ps) => {
                const px = rig.sideView ? cx + torsoSpan * 0.16 : cx + ps * torsoSpan * 0.22;
                const py = chY + 10;
                const pw = rig.sideView ? 28 : 32;
                const ph = 38;
                return (
                  <g key={ps}>
                    <rect x={(px - pw / 2).toFixed(1)} y={py.toFixed(1)} width={pw} height={ph} rx={3} fill={shade(jacketCol, 0.92)} stroke={INK} strokeWidth={detW} />
                    {/* Pocket center pleat seam */}
                    <line x1={px.toFixed(1)} y1={(py + 10).toFixed(1)} x2={px.toFixed(1)} y2={(py + ph).toFixed(1)} stroke={shade(jacketCol, 0.68)} strokeWidth={detW} />
                    {/* Pocket flap */}
                    <polygon points={`${(px - pw / 2 - 2).toFixed(1)},${py.toFixed(1)} ${(px + pw / 2 + 2).toFixed(1)},${py.toFixed(1)} ${(px + pw / 2).toFixed(1)},${(py + 12).toFixed(1)} ${px.toFixed(1)},${(py + 16).toFixed(1)} ${(px - pw / 2).toFixed(1)},${(py + 12).toFixed(1)}`} fill={shade(jacketCol, 0.84)} stroke={INK} strokeWidth={detW} />
                    <circle cx={px.toFixed(1)} cy={(py + 9).toFixed(1)} r={2.4} fill={o.buttons ?? "#c9b57a"} />
                  </g>
                );
              })}
            </g>
          )}
          {/* Ribbon bar */}
          {o.ribbons?.length && !rig.backView && !rig.sideView && (
            <g>
              {o.ribbons.map((rc, ri) => (
                <rect
                  key={ri}
                  x={(cx - torsoSpan * 0.22 - (o.ribbons!.length * 11) / 2 + ri * 11).toFixed(1)}
                  y={(chY - 8).toFixed(1)}
                  width={10}
                  height={7}
                  fill={rc}
                  stroke={INK}
                  strokeWidth={detW * 0.7}
                />
              ))}
            </g>
          )}
          {/* Collar */}
          {!rig.backView && (o.collar !== undefined || isMilitary) && (
            <g>
              <polygon
                points={`${(cx - 24).toFixed(1)},${(shY - 6).toFixed(1)} ${cx.toFixed(1)},${(shY + 28).toFixed(1)} ${(cx - 6).toFixed(1)},${(shY - 8).toFixed(1)}`}
                fill={o.collar ?? shade(jacketCol, 0.88)}
                stroke={INK}
                strokeWidth={detW}
              />
              {!rig.sideView && (
                <polygon
                  points={`${(cx + 24).toFixed(1)},${(shY - 6).toFixed(1)} ${cx.toFixed(1)},${(shY + 28).toFixed(1)} ${(cx + 6).toFixed(1)},${(shY - 8).toFixed(1)}`}
                  fill={o.collar ?? shade(jacketCol, 0.88)}
                  stroke={INK}
                  strokeWidth={detW}
                />
              )}
            </g>
          )}
          {/* Waist belt + metallic buckle + keepers */}
          {(o.waistBelt || isMilitary) && (
            <g>
              <rect
                x={(cx - torsoSpan * 0.65).toFixed(1)}
                y={(waY + 8).toFixed(1)}
                width={(torsoSpan * 1.3).toFixed(1)}
                height={18}
                fill={o.waistBelt ?? "#4a4636"}
                stroke={INK}
                strokeWidth={strW * 0.9}
              />
              {!rig.backView && (
                <rect
                  x={(cx - (rig.sideView ? -6 : 9)).toFixed(1)}
                  y={(waY + 6).toFixed(1)}
                  width={18}
                  height={22}
                  rx={3}
                  fill="#c9ae68"
                  stroke={INK}
                  strokeWidth={detW}
                />
              )}
            </g>
          )}
          {/* Cross-belt (Sam Browne) */}
          {o.belt && (
            <line
              x1={t.shoulderL[0].toFixed(1)}
              y1={t.shoulderL[1].toFixed(1)}
              x2={t.waistR[0].toFixed(1)}
              y2={(waY + 12).toFixed(1)}
              stroke={o.belt}
              strokeWidth={14}
            />
          )}
          {/* Ceremonial sash */}
          {o.sash && (
            <rect
              x={(cx - torsoSpan * 0.65).toFixed(1)}
              y={(waY - 8).toFixed(1)}
              width={(torsoSpan * 1.3).toFixed(1)}
              height={24}
              fill={o.sash}
              stroke={INK}
              strokeWidth={detW}
            />
          )}
          {/* Fine cloth fold lines across chest & waist blousing */}
          <g fill="none" stroke={shade(isRobe ? o.robe! : jacketCol, 0.65)} strokeWidth={detW} strokeLinecap="round" opacity={0.75}>
            <path d={`M ${(t.chestL[0] + 10).toFixed(1)} ${(chY + 8).toFixed(1)} Q ${(cx - 24).toFixed(1)} ${(chY + 24).toFixed(1)} ${(cx - 10).toFixed(1)} ${(waY - 6).toFixed(1)}`} />
            <path d={`M ${(t.chestR[0] - 10).toFixed(1)} ${(chY + 8).toFixed(1)} Q ${(cx + 24).toFixed(1)} ${(chY + 24).toFixed(1)} ${(cx + 10).toFixed(1)} ${(waY - 6).toFixed(1)}`} />
            <path d={`M ${(cx - 32).toFixed(1)} ${(waY + 2).toFixed(1)} Q ${cx.toFixed(1)} ${(waY + 9).toFixed(1)} ${(cx + 32).toFixed(1)} ${(waY + 2).toFixed(1)}`} />
          </g>
          {/* Warm firelight chest bounce clipped cleanly inside torso */}
          {fireBounce > 0.05 && !rig.backView && (
            <ellipse
              cx={(cx + fireSide * torsoSpan * 0.28).toFixed(1)}
              cy={chY.toFixed(1)}
              rx={torsoSpan * 0.55}
              ry={125}
              fill="#ff8f2c"
              opacity={(0.32 * fireBounce).toFixed(2)}
            />
          )}
        </g>

        {/* Shoulder straps (epaulettes) seated cleanly along the shoulder slope on military / uniformed figures */}
        {isMilitary && (
          <g>
            {(rig.sideView ? [1] : [-1, 1]).map((sd) => {
              const p0 = sd < 0 ? t.shoulderL : t.shoulderR;
              const pOut: P2 = rig.sideView ? [cx - 12, shY + 2] : [p0[0] - sd * 10, p0[1] + 5];
              const pIn: P2 = rig.sideView ? [cx + 16, shY + 2] : [cx + sd * 22, shY - 1];
              return (
                <g key={sd}>
                  <line
                    x1={pOut[0].toFixed(1)}
                    y1={pOut[1].toFixed(1)}
                    x2={pIn[0].toFixed(1)}
                    y2={pIn[1].toFixed(1)}
                    stroke={INK}
                    strokeWidth={9}
                    strokeLinecap="round"
                  />
                  <line
                    x1={pOut[0].toFixed(1)}
                    y1={pOut[1].toFixed(1)}
                    x2={pIn[0].toFixed(1)}
                    y2={pIn[1].toFixed(1)}
                    stroke={o.epaulettes ?? shade(jacketCol, 0.82)}
                    strokeWidth={5.5}
                    strokeLinecap="round"
                  />
                  <circle cx={pIn[0].toFixed(1)} cy={pIn[1].toFixed(1)} r={2.8} fill={o.buttons ?? "#d8b24a"} stroke={INK} strokeWidth={detW * 0.7} />
                </g>
              );
            })}
          </g>
        )}

        {/* Scarf / Saree pallu / Dupatta drape */}
        {o.scarf && (
          <g>
            <path
              d={`M ${t.shoulderL[0].toFixed(1)} ${t.shoulderL[1].toFixed(1)} Q ${cx.toFixed(1)} ${(shY + 34).toFixed(1)} ${t.shoulderR[0].toFixed(1)} ${t.shoulderR[1].toFixed(1)}`}
              fill="none"
              stroke={INK}
              strokeWidth={22}
              strokeLinecap="round"
            />
            <path
              d={`M ${t.shoulderL[0].toFixed(1)} ${t.shoulderL[1].toFixed(1)} Q ${cx.toFixed(1)} ${(shY + 34).toFixed(1)} ${t.shoulderR[0].toFixed(1)} ${t.shoulderR[1].toFixed(1)}`}
              fill="none"
              stroke={o.scarf}
              strokeWidth={14}
              strokeLinecap="round"
            />
            <path
              d={`M ${(t.shoulderR[0] - 8).toFixed(1)} ${t.shoulderR[1].toFixed(1)} Q ${(t.chestR[0] + clothFlutter(tSec, 9, 10)).toFixed(1)} ${hpY.toFixed(1)} ${(t.hipR[0] + clothFlutter(tSec, 9, 14)).toFixed(1)} ${(hpY + 65).toFixed(1)}`}
              fill="none"
              stroke={o.scarf}
              strokeWidth={13}
              strokeLinecap="round"
            />
          </g>
        )}
      </g>

      {/* Rifle in front if profile */}
      {rig.rifle && rig.sideView && renderRifleSvg(rig.rifle.butt, rig.rifle.muzzle, rig.rifle.magSide, strW, detW)}

      {/* Near arm (drawn over torso) */}
      {renderArm(rig.segments.armR, armRD, armCol, 1)}

      {/* LAYER 4: Head, Ear, Vector Face & Headgear */}
      <g>
        {/* Ears (behind head contour) */}
        {!rig.backView && (
          rig.sideView ? (
            <ellipse cx={(h.cx - h.rx * 0.72).toFixed(1)} cy={(h.cy + 6).toFixed(1)} rx={10} ry={16} fill={rig.skinShadow} stroke={INK} strokeWidth={strW} />
          ) : (
            <>
              <ellipse cx={(h.cx - h.rx * 0.96).toFixed(1)} cy={(h.cy + 4).toFixed(1)} rx={9} ry={15} fill={rig.skinShadow} stroke={INK} strokeWidth={strW} />
              <ellipse cx={(h.cx + h.rx * 0.96).toFixed(1)} cy={(h.cy + 4).toFixed(1)} rx={9} ry={15} fill={rig.skinShadow} stroke={INK} strokeWidth={strW} />
            </>
          )
        )}

        {/* Head base + cel cheek shadow + firelight bounce */}
        <g transform={`rotate(${h.tiltDeg.toFixed(2)}, ${h.cx.toFixed(1)}, ${h.cy.toFixed(1)})`}>
          <path d={headD} fill={skinCol} stroke={INK} strokeWidth={strW} />
          <g clipPath={`url(#${headClipId})`}>
            {/* Far cheek cel shadow crescent */}
            <ellipse cx={(h.cx + h.rx * 0.72).toFixed(1)} cy={(h.cy + 12).toFixed(1)} rx={h.rx * 0.45} ry={h.ry * 0.95} fill={rig.skinShadow} opacity={0.42} />
            {/* Warm firelight cheek bounce */}
            {fireBounce > 0.05 && !rig.backView && (
              <ellipse
                cx={(h.cx + fireSide * h.rx * 0.65).toFixed(1)}
                cy={(h.cy + 8).toFixed(1)}
                rx={h.rx * 0.65}
                ry={h.ry * 0.85}
                fill="#ffaa3d"
                opacity={(0.42 * fireBounce).toFixed(2)}
              />
            )}
            {/* Back of head hair when backView */}
            {rig.backView && (
              <rect x={(h.cx - h.rx).toFixed(1)} y={(h.cy - h.ry).toFixed(1)} width={h.rx * 2} height={h.ry * 1.25} fill={o.hair ?? "#1e1714"} />
            )}
          </g>
        </g>

        {/* Vector facial features + beard/moustache */}
        {renderVectorFace(rig, strW, detW, uid)}

        {/* Headgear / hair */}
        {renderHatGeometry(rig, strW, detW, false)}
      </g>

      {/* LAYER 5: Crisp directional cel rim light strictly on the outer fire-facing contour when within ~2.5 m of fire */}
      {fireBounce > 0.08 && fireSide !== 0 && (
        <g fill="none" stroke="#ffad3b" strokeLinecap="round" opacity={Math.min(0.95, 0.45 + 0.5 * fireBounce).toFixed(2)}>
          {/* Outer head & cheek contour arc */}
          <g transform={`rotate(${h.tiltDeg.toFixed(2)}, ${h.cx.toFixed(1)}, ${h.cy.toFixed(1)})`}>
            {rig.sideView ? (
              fireSide > 0 ? (
                <path
                  d={`M ${(h.cx + h.rx * 0.82).toFixed(1)} ${(h.cy - h.ry * 0.42).toFixed(1)} Q ${(h.cx + h.rx * 1.04).toFixed(1)} ${(h.cy + h.ry * 0.14).toFixed(1)} ${(h.cx + h.rx * 0.82).toFixed(1)} ${(h.cy + h.ry * 0.68).toFixed(1)}`}
                  strokeWidth={Math.max(4, strW * 1.65)}
                />
              ) : (
                <path
                  d={`M ${(h.cx - h.rx * 0.82).toFixed(1)} ${(h.cy - h.ry * 0.35).toFixed(1)} Q ${(h.cx - h.rx * 0.92).toFixed(1)} ${(h.cy + h.ry * 0.25).toFixed(1)} ${(h.cx - h.rx * 0.6).toFixed(1)} ${(h.cy + h.ry * 0.84).toFixed(1)}`}
                  strokeWidth={Math.max(4, strW * 1.65)}
                />
              )
            ) : (
              <path
                d={`M ${(h.cx + fireSide * h.rx * 0.86).toFixed(1)} ${(h.cy - h.ry * 0.48).toFixed(1)} C ${(h.cx + fireSide * h.rx * 1.0).toFixed(1)} ${(h.cy - h.ry * 0.16).toFixed(1)}, ${(h.cx + fireSide * h.rx * 0.95).toFixed(1)} ${(h.cy + h.ry * 0.42).toFixed(1)}, ${(h.cx + fireSide * h.rx * 0.64).toFixed(1)} ${(h.cy + h.ry * 0.8).toFixed(1)}`}
                strokeWidth={Math.max(4, strW * 1.65)}
              />
            )}
          </g>
          {/* Shoulder & torso fire-facing outer rim */}
          <path
            d={`M ${(fireSide < 0 ? t.shoulderL[0] - 2 : t.shoulderR[0] + 2).toFixed(1)} ${((fireSide < 0 ? t.shoulderL[1] : t.shoulderR[1]) + 4).toFixed(1)} L ${(fireSide < 0 ? t.chestL[0] - 2 : t.chestR[0] + 2).toFixed(1)} ${(fireSide < 0 ? t.chestL[1] : t.chestR[1]).toFixed(1)} L ${(fireSide < 0 ? t.hipL[0] - 2 : t.hipR[0] + 2).toFixed(1)} ${((fireSide < 0 ? t.hipL[1] : t.hipR[1]) + 18).toFixed(1)}`}
            strokeWidth={Math.max(4, strW * 1.5)}
          />
          {/* Fire-facing outer trouser edge */}
          <path
            d={`M ${((fireSide < 0 ? rig.joints.hipL[0] : rig.joints.hipR[0]) + fireSide * 18).toFixed(1)} ${((fireSide < 0 ? rig.joints.hipL[1] : rig.joints.hipR[1]) + 22).toFixed(1)} L ${((fireSide < 0 ? rig.joints.kneeL[0] : rig.joints.kneeR[0]) + fireSide * 14).toFixed(1)} ${(fireSide < 0 ? rig.joints.kneeL[1] : rig.joints.kneeR[1]).toFixed(1)} L ${((fireSide < 0 ? rig.joints.ankleL[0] : rig.joints.ankleR[0]) + fireSide * 10).toFixed(1)} ${(fireSide < 0 ? rig.joints.ankleL[1] : rig.joints.ankleR[1]).toFixed(1)}`}
            strokeWidth={Math.max(3.5, strW * 1.25)}
          />
        </g>
      )}
    </g>
  );
};
