// Character "cards": the existing 2D toon cast drawn once into a canvas and used as a billboard texture in 3D.
// Walk cycles are quantised to 8 phases, so a crowd costs a handful of cached textures, not a draw per frame.
import * as THREE from "three";
import { Pen, bodyFront, bodySide, type Expr, type Outfit } from "./toon";

export type CardPose = "stand" | "walk" | "march" | "sit" | "wave" | "look";
export type CardFacing = "left" | "right" | "front" | "back";
const cache = new Map<string, THREE.CanvasTexture>();
const urlCache = new Map<string, string>();
export const PHASES = 8;

export const cardKey = (outfit: Outfit, pose: CardPose, facing: CardFacing, phaseIdx: number, expr: Expr, seed: number, res: number) =>
  JSON.stringify([outfit, pose, facing === "front" ? "f" : facing === "back" ? "b" : "s", phaseIdx, expr, seed, res]);

/** which card a walker shows, from its walk direction and the camera (screen-relative, never world-axis based):
 *  walking away → back, toward the camera → front, otherwise a profile facing its screen direction. */
export const walkFacing = (dir: [number, number], cam: [number, number, number], look: [number, number, number]): "left" | "right" | "front" | "back" => {
  const fx = look[0] - cam[0], fz = look[2] - cam[2], fl = Math.hypot(fx, fz) || 1, dl = Math.hypot(dir[0], dir[1]) || 1;
  const dx = dir[0] / dl, dz = dir[1] / dl, along = (dx * fx + dz * fz) / fl, right = (dx * -fz + dz * fx) / fl;
  if (along > 0.82) return "back";
  if (along < -0.82) return "front";
  return right >= 0 ? "right" : "left";
};

export const cardTexture = (outfit: Outfit, pose: CardPose, facing: CardFacing, phaseIdx: number, expr: Expr, seed: number, res: number) => {
  const key = cardKey(outfit, pose, facing, phaseIdx, expr, seed, res);
  const hit = cache.get(key);
  if (hit) return hit;
  const W = Math.round(600 * res), H = Math.round(1000 * res);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.scale(res, res);
  const p = new Pen(g);
  const phase = phaseIdx / PHASES;
  const moving = pose === "walk" || pose === "march";
  if (facing === "front" || facing === "back" || pose === "sit" || pose === "wave") {
    const back = facing === "back";
    bodyFront(p, outfit, {
      mode: pose === "sit" ? "sit" : pose === "march" ? "march" : pose === "walk" ? "stroll" : "stand", back,
      phase: moving ? phase : 0, expr, seed, facing: 0, wave: pose === "wave" && !back ? 0.5 + 0.5 * Math.sin(phase * Math.PI * 2) : undefined,
      look: pose === "look" ? 0.6 : 0, lift: pose === "march" ? 60 : 40,
    });
  } else {
    bodySide(p, outfit, { mode: moving ? "march" : "stand", phase: moving ? phase : 0, expr, seed, stomp: pose === "march" ? 1.15 : 0.8, stride: pose === "march" ? 1 : 0.8 });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 1;
  cache.set(key, t);
  return t;
};

/** cached PNG data URL of a character card for 2D SVG rendering (reuses cardTexture directly) */
export const cardDataUrl = (outfit: Outfit, pose: CardPose, facing: CardFacing, phaseIdx: number, expr: Expr, seed: number, res: number): string => {
  const key = cardKey(outfit, pose, facing, phaseIdx, expr, seed, res);
  const hit = urlCache.get(key);
  if (hit) return hit;
  const tex = cardTexture(outfit, pose, facing, phaseIdx, expr, seed, res);
  const url = (tex.image as HTMLCanvasElement).toDataURL("image/png");
  urlCache.set(key, url);
  return url;
};

/** walk-cycle phase index for a time (seconds): ~1.9 steps/s walking, 2 steps/s marching */
export const phaseAt = (pose: CardPose, tSec: number, seed: number) => {
  if (pose !== "walk" && pose !== "march" && pose !== "wave") return 0;
  const cyclesPerSec = pose === "march" ? 1.0 : pose === "wave" ? 0.8 : 0.95;
  return Math.floor((((tSec * cyclesPerSec + (seed % 7) / 7) % 1) + 1) % 1 * PHASES) % PHASES;
};
export const cacheSize = () => cache.size;
