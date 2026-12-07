// The vertical short: one ThreeCanvas for the whole video (a single WebGL context), shots chosen by frame,
// then the identity/subject reveal, then the source slate. Hard cuts with a 5-frame dip.
import React from "react";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import type { Plan, ShotPlan } from "./plan";
import { World } from "./scene/World";
import { World2D } from "./scene2d/World2D";
import { INTERIOR, SKY } from "./scene/environments";
import { Banners, Captions, OnScreenText, RevealCard, Slate } from "./overlays/Overlays";

export const DefenceShort: React.FC<{ plan: Plan }> = ({ plan }) => {
  const frame = useCurrentFrame();
  const { reveal, slate, profile } = plan;
  const inSlate = frame >= slate.from;
  const inReveal = !inSlate && frame >= reveal.from;
  const shot: ShotPlan | undefined = plan.shots.find((s) => frame >= s.from && frame < s.to) ?? (inReveal ? undefined : plan.shots[plan.shots.length - 1]);
  let scene: React.ComponentProps<typeof World> | null = null;
  if (shot && !inReveal && !inSlate) {
    scene = { shot, tSec: (frame - shot.from) / plan.fps, u: (frame - shot.from) / Math.max(1, shot.to - shot.from), profile };
  } else if (inReveal) {
    const env = reveal.backdrop ?? plan.shots[plan.shots.length - 1]?.env ?? { kind: "memorial" };
    const lr = (frame - reveal.from) / Math.max(1, reveal.to - reveal.from);
    scene = { shot: { env, timeOfDay: reveal.timeOfDay, weather: "clear", camera: { move: "static_creep", framing: "wide", focus: [0, 0, -6], side: 1 }, actors: [], vehicles: [], props: [] }, tSec: (frame - reveal.from) / plan.fps, u: lr, profile };
  }
  const tod = scene ? SKY[scene.shot.timeOfDay] : SKY.night;
  const live = shot && !inReveal && !inSlate;
  const kind = shot?.transition ?? "dip";
  const dip = live && kind === "dip" && shot.from > 0 ? interpolate(frame - shot.from, [0, 5], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
  // doorway wipe: a dark canvas panel sweeps in over the last frames of the outgoing shot and off the incoming one
  const next = live ? plan.shots[plan.shots.indexOf(shot) + 1] : undefined;
  const W = 7;
  const wipeIn = live && kind === "doorway" && shot.from > 0 && frame - shot.from < W ? (frame - shot.from + 1) / W : null; // 0→1: panel leaves to the right
  const wipeOut = live && next?.transition === "doorway" && shot.to - frame <= W ? (W - (shot.to - frame) + 1) / W : null; // 0→1: panel enters from the left
  const panelX = wipeIn !== null ? wipeIn * 110 : wipeOut !== null ? -110 + wipeOut * 110 : null;
  return <AbsoluteFill style={{ background: "#120c16" }}>
    {scene && <AbsoluteFill style={{ background: INTERIOR.has(scene.shot.env.kind) ? "#2b3038" : `linear-gradient(180deg, ${tod.top} 0%, ${tod.horizon} 62%, ${tod.fog} 100%)` }} />}
    {!inSlate && <AbsoluteFill style={{ filter: inReveal ? `blur(${interpolate(frame - reveal.from, [0, 18], [0, 8], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}px) saturate(1.08)` : undefined }}>
      {/* during the reveal the scene softens behind the polaroid (a blur, never a dark tint) */}
      {plan.renderer === "2d"
        ? (scene && <World2D {...scene} />)
        : (
          <ThreeCanvas width={plan.width} height={plan.height} dpr={profile.scale} flat gl={{ antialias: profile.antialias, alpha: true, powerPreference: "low-power" }}>
            {scene && <World {...scene} />}
          </ThreeCanvas>
        )}
    </AbsoluteFill>}
    {shot && !inReveal && !inSlate && <OnScreenText shot={shot} frame={frame} />}
    {inReveal && <RevealCard r={reveal} frame={frame} />}
    {inSlate && <Slate plan={plan} frame={frame} />}
    {plan.showCaptions && !inSlate && !inReveal && <Captions caps={plan.captions} frame={frame} />}
    {dip > 0 && <AbsoluteFill style={{ background: "#120c16", opacity: dip }} />}
    {panelX !== null && <AbsoluteFill style={{ transform: `translateX(${panelX}%)`, background: "linear-gradient(90deg, #1b1a14 0%, #2c2b20 88%, #4a4733 100%)", boxShadow: "0 0 60px 30px #1b1a14" }} />}
    <Banners banners={plan.banners} />
    {plan.audio && <Audio src={staticFile(plan.audio)} />}
  </AbsoluteFill>;
};
