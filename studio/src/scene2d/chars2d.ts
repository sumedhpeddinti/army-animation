// Legacy 2D character card helper kept for compatibility; delegates blink timing to rig2d.ts.
import { Pen, bodyFront, bodySide, type Expr, type Outfit } from "../engine/toon";
import { PHASES, type CardFacing, type CardPose } from "../engine/cards";
import { blinkAt, blinkIntervalSec } from "./rig2d";

export { blinkAt, blinkIntervalSec };

const urlCache = new Map<string, string>();
const DEF_LIGHT = (-120 * Math.PI) / 180;

export type CharCardOpts = {
  outfit: Outfit;
  pose: CardPose;
  facing: CardFacing;
  phaseIdx: number;
  expr: Expr;
  seed: number;
  res: number;
  blink?: number;
  /** Canvas angle (radians) from which primary light strikes the character; defaults to upper-left. */
  light?: number;
  /** Warm firelight bounce strength [0, 1] on the face & front body when near/looking at a fire. */
  fireBounce?: number;
  /** Screen-space horizontal side of the fire relative to the character (-1 left, +1 right, 0 center). */
  fireSide?: number;
};

export const charCardDataUrl = (opts: CharCardOpts): string => {
  const {
    outfit,
    pose,
    facing,
    phaseIdx,
    expr,
    seed,
    res,
    blink = 0,
    light = DEF_LIGHT,
    fireBounce = 0,
    fireSide = 0,
  } = opts;

  const qLight = Math.round((light / (Math.PI * 2)) * 12);
  const qBounce = Math.round(Math.min(1, Math.max(0, fireBounce)) * 4);
  const qSide = fireSide < -0.25 ? -1 : fireSide > 0.25 ? 1 : 0;
  const fKey = facing === "front" ? "f" : facing === "back" ? "b" : "s";
  const key = JSON.stringify([outfit, pose, fKey, phaseIdx, expr, seed, +res.toFixed(2), blink, qLight, qBounce, qSide]);
  const hit = urlCache.get(key);
  if (hit) return hit;

  const W = Math.round(600 * res);
  const H = Math.round(1000 * res);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.scale(res, res);
  const p = new Pen(g);
  const phase = phaseIdx / PHASES;
  const moving = pose === "walk" || pose === "march";
  const lightAngle = (qLight / 12) * Math.PI * 2;

  if (facing === "front" || facing === "back" || pose === "sit" || pose === "wave") {
    const back = facing === "back";
    bodyFront(p, outfit, {
      mode: pose === "sit" ? "sit" : pose === "march" ? "march" : pose === "walk" ? "stroll" : "stand",
      back,
      phase: moving ? phase : 0,
      expr,
      seed,
      facing: 0,
      blink,
      light: lightAngle,
      wave: pose === "wave" && !back ? 0.5 + 0.5 * Math.sin(phase * Math.PI * 2) : undefined,
      look: pose === "look" ? 0.6 : 0,
      lift: pose === "march" ? 60 : 40,
    });
  } else {
    bodySide(p, outfit, {
      mode: moving ? "march" : "stand",
      phase: moving ? phase : 0,
      expr,
      seed,
      blink,
      light: lightAngle,
      stomp: pose === "march" ? 1.15 : 0.8,
      stride: pose === "march" ? 1 : 0.8,
    });
  }

  // Firelit warm bounce on the face & front chest (clipped strictly inside the drawn silhouette)
  const bFrac = qBounce / 4;
  if (bFrac > 0 && facing !== "back") {
    // Note: left-facing characters are horizontally flipped by SVG scale(-1, 1), so their canvas-right (+x) faces screen-left
    const localSide = facing === "left" ? -qSide : qSide;
    const faceGx = 300 + localSide * 62;
    const faceGy = 285;
    g.save();
    g.globalCompositeOperation = "source-atop";
    const fg = g.createRadialGradient(faceGx, faceGy, 10, faceGx, faceGy, 210);
    fg.addColorStop(0, `rgba(255, 178, 72, ${(0.38 * bFrac).toFixed(3)})`);
    fg.addColorStop(0.55, `rgba(255, 118, 34, ${(0.22 * bFrac).toFixed(3)})`);
    fg.addColorStop(1, "rgba(255, 92, 24, 0)");
    g.fillStyle = fg;
    g.fillRect(0, 0, 600, 1000);

    const tg = g.createRadialGradient(300 + localSide * 55, 510, 15, 300 + localSide * 55, 510, 230);
    tg.addColorStop(0, `rgba(255, 148, 52, ${(0.26 * bFrac).toFixed(3)})`);
    tg.addColorStop(0.65, `rgba(240, 88, 22, ${(0.12 * bFrac).toFixed(3)})`);
    tg.addColorStop(1, "rgba(240, 88, 22, 0)");
    g.fillStyle = tg;
    g.fillRect(0, 0, 600, 1000);
    g.restore();
  }

  const url = c.toDataURL("image/png");
  urlCache.set(key, url);
  return url;
};
