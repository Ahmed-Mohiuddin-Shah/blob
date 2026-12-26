"use client";

import { useRef, useState } from "react";

export function PostCycle({
  slides,
}: {
  slides: { id: string; thumb: string; original: string }[];
}) {
  const [index, setIndex] = useState(0);
  const timer = useRef<number | null>(null);

  function start() {
    if (slides.length < 2) return;
    stop();
    timer.current = window.setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, 700);
  }
  function stop() {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  }

  const slide = slides[index] ?? slides[0];
  if (!slide) return null;
  return (
    <button
      type="button"
      className="block w-full"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      aria-label="Hold to cycle slides"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={slide.original}
        alt=""
        className="mx-auto max-h-[70vh] w-full rounded-media object-contain"
      />
      <p className="mt-3 text-center text-xs text-secondary">
        {index + 1} / {slides.length}
        {slides.length > 1 ? " · hold to cycle" : ""}
      </p>
    </button>
  );
}
