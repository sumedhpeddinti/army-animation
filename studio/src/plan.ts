// The resolved render plan: computed by `ids render` from episode.json + library assets + timing, passed as inputProps.
// The renderer only plays it back — no research, no decisions, no network.
import type { Outfit, Expr } from "./engine/toon";

export type Vec3 = [number, number, number];
export type Profile = { scale: number; antialias: boolean; outline: boolean; particles: number };
export type EnvParams = { kind: string; seed?: number; ground?: string; accent?: string; density?: number };
export type ActorPlan = {
  outfit: Outfit; build?: string; heightM?: number; x: number; z: number; pose: "stand" | "walk" | "march" | "sit" | "wave" | "look";
  facing: "left" | "right" | "front"; expr: Expr; walkTo?: [number, number]; seed: number;
};
export type VehiclePlan = { type: string; colors?: Record<string, string>; params?: Record<string, unknown>; motion: string; from: Vec3; to?: Vec3; scale?: number };
export type PropPlan = { type: string; params?: Record<string, unknown>; x: number; y: number; z: number; scale: number; rotY: number };
export type CrowdPlan = {
  variants: { outfit: Outfit; heightM: number }[]; members: { v: number; x: number; z: number; k: number; s: number }[];
  pose: "stand" | "walk" | "wave" | "look"; heading: [number, number]; speed: number; area: [number, number, number, number];
};
export type ShotPlan = {
  shotId: string; from: number; to: number; env: EnvParams; timeOfDay: "day" | "dawn" | "golden" | "overcast" | "night";
  weather: "clear" | "snow" | "rain" | "mist" | "dust";
  camera: { move: string; framing: "wide" | "medium" | "close"; focus: number | Vec3 | null; side: 1 | -1 };
  actors: ActorPlan[]; vehicles: VehiclePlan[]; props: PropPlan[]; crowd?: CrowdPlan | null;
  onScreenText: { text: string; kind: "place" | "date" | "title" | "label" } | null; reconstruction: boolean;
  /** how this shot is cut IN: dip (5-frame dip, default), cut (hard cut), doorway (a dark canvas wipe across the cut —
   *  for walking into / out of a tent or through a door; it also covers the last frames of the previous shot),
   *  whip_pan (6-frame horizontal motion-smear transition into this shot) */
  transition?: "dip" | "cut" | "doorway" | "whip_pan";
};
export type CaptionPlan = { from: number; to: number; text: string };
export type RevealPlan = {
  from: number; to: number; mode: string; name: string; designationAtTime: string | null; idLine: string;
  image: { src: string; kind: "photograph" | "illustration"; credit: string; licence: string; aiGenerated: boolean } | null;
  backdrop: EnvParams | null; timeOfDay: ShotPlan["timeOfDay"];
};
export type Plan = {
  planVersion: 1; renderer: "3d" | "2d"; episodeId: string; title: string; channelName: string; fps: number; width: number; height: number; durationInFrames: number;
  profile: Profile; audio: string | null; captions: CaptionPlan[]; showCaptions: boolean; shots: ShotPlan[]; reveal: RevealPlan;
  slate: { from: number; to: number; lines: string[] };
  banners: string[];
};

/** a tiny valid plan so the Studio opens without inputProps (8 s, one shot) */
export const EMPTY_PLAN: Plan = {
  planVersion: 1, renderer: "3d", episodeId: "studio-default", title: "Studio default", channelName: "India Defence Stories", fps: 30, width: 1080, height: 1920,
  durationInFrames: 240, profile: { scale: 0.5, antialias: false, outline: true, particles: 0.5 }, audio: null, showCaptions: true,
  captions: [{ from: 10, to: 110, text: "Studio preview — no episode loaded" }],
  shots: [{
    shotId: "SH01", from: 0, to: 150, env: { kind: "himalaya_snow", seed: 3 }, timeOfDay: "dawn", weather: "snow",
    camera: { move: "establish_glide", framing: "wide", focus: null, side: 1 }, actors: [], vehicles: [], props: [{ type: "flag_india", x: 2, y: 0, z: -2, scale: 1, rotY: 0 }],
    onScreenText: { text: "Studio preview", kind: "title" }, reconstruction: true,
  }],
  reveal: { from: 150, to: 210, mode: "memorial", name: "Studio preview", designationAtTime: null, idLine: "No episode loaded", image: null, backdrop: { kind: "memorial", seed: 1 }, timeOfDay: "golden" },
  slate: { from: 210, to: 240, lines: ["No sources — studio default"] },
  banners: ["STUDIO DEFAULT — NOT AN EPISODE"],
};
