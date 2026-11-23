"use client";

import { useEffect, useState } from "react";

export type RenoMascotMood = "idle" | "thinking" | "talking";

type Props = {
  mood?: RenoMascotMood;
  className?: string;
  /** Lebar/tinggi visual (px CSS). */
  size?: number;
  title?: string;
};

/**
 * Maskot Reno — PNG brand + micro-interaction per mood.
 * (Vector Lottie sebelumnya kepotong jadi lingkaran merah di ukuran FAB.)
 */
export default function RenoMascotLottie({
  mood = "idle",
  className = "",
  size = 45,
  title,
}: Props) {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const motionClass = reduceMotion
    ? ""
    : mood === "thinking"
      ? "reno-mascot--thinking"
      : mood === "talking"
        ? "reno-mascot--talking"
        : "reno-mascot--idle";

  return (
    <span
      className={`reno-mascot relative inline-flex shrink-0 items-end justify-center ${motionClass} ${className}`}
      style={{ width: size, height: size }}
      title={title}
      data-reno-mood={mood}
      aria-hidden={title ? undefined : true}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/tour-contact/mascot-head.png"
        alt=""
        width={Math.round(size * 0.92)}
        height={Math.round(size * 0.85)}
        className="reno-mascot__face !h-[85%] !w-[92%] max-h-full max-w-full object-contain object-bottom drop-shadow-[0_3px_8px_rgba(0,0,0,0.28)]"
        draggable={false}
      />

      {!reduceMotion && mood === "thinking" ? (
        <span className="reno-mascot__dots" aria-hidden>
          <span />
          <span />
          <span />
        </span>
      ) : null}

      {!reduceMotion && mood === "talking" ? (
        <span className="reno-mascot__bubble" aria-hidden />
      ) : null}
    </span>
  );
}

/** Map status asisten → mood animasi. */
export function renoMoodFromState(input: {
  busy?: boolean;
  open?: boolean;
  teaserVisible?: boolean;
  streaming?: boolean;
}): RenoMascotMood {
  if (input.busy || input.streaming) return "thinking";
  if (input.open || input.teaserVisible) return "talking";
  return "idle";
}
