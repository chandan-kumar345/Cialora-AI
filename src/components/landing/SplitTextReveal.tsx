"use client";

import React, { useEffect, useRef, useState } from "react";

export function SplitHeadline({
  text,
  className = "",
  as: Tag = "h1",
  delayMs = 15,
  stepMs = 10,
  immediate,
}: {
  text: string;
  className?: string;
  as?: "h1" | "h2" | "h3";
  delayMs?: number;
  stepMs?: number;
  immediate?: boolean;
}) {
  const startVisible = immediate ?? Tag === "h1";
  const [visible, setVisible] = useState(startVisible);
  const [charPulse, setCharPulse] = useState<
    Record<number, { state: "hit" | "ripple"; seq: number }>
  >({});
  const seqRef = useRef(1);
  const clearTimersRef = useRef<Record<number, number>>({});
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (
      startVisible ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      el.getBoundingClientRect().top < window.innerHeight * 0.98
    ) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.01, rootMargin: "120px 0px 120px 0px" }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      Object.values(clearTimersRef.current).forEach((id) =>
        window.clearTimeout(id)
      );
    };
  }, [startVisible]);

  const triggerJellyHover = (centerIdx: number) => {
    const nextSeq = seqRef.current++;
    const hits: [number, "hit" | "ripple", number][] = [
      [centerIdx, "hit", 430],
      [centerIdx - 1, "ripple", 330],
      [centerIdx + 1, "ripple", 330],
    ];

    setCharPulse((prev) => {
      const updated = { ...prev };
      for (const [idx, kind] of hits) {
        if (idx >= 0) {
          updated[idx] = { state: kind, seq: nextSeq };
        }
      }
      return updated;
    });

    for (const [idx, , duration] of hits) {
      if (idx < 0) continue;
      if (clearTimersRef.current[idx]) {
        window.clearTimeout(clearTimersRef.current[idx]);
      }
      clearTimersRef.current[idx] = window.setTimeout(() => {
        setCharPulse((prev) => {
          const cur = prev[idx];
          if (!cur || cur.seq !== nextSeq) return prev;
          const copy = { ...prev };
          delete copy[idx];
          return copy;
        });
      }, duration);
    }
  };

  const words = text.split(" ");
  let charCounter = 0;

  return (
    <Tag ref={ref} aria-label={text} className={className}>
      {words.map((word, wIdx) => (
        <span
          key={`${word}-${wIdx}`}
          className="inline-block whitespace-nowrap"
          aria-hidden="true"
        >
          {word.split("").map((ch, cIdx) => {
            const idx = charCounter++;
            const active = charPulse[idx];
            return (
              <span
                key={`${wIdx}-${cIdx}`}
                onMouseEnter={() => triggerJellyHover(idx)}
                onClick={() => triggerJellyHover(idx)}
                className="inline-block cursor-default select-none transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  transitionDelay: startVisible
                    ? "0ms"
                    : `${Math.min(delayMs + idx * stepMs, 220)}ms`,
                  opacity: visible ? 1 : 0,
                  transform: visible
                    ? "translateY(0px) scale(1)"
                    : "translateY(18px) scale(0.92)",
                  filter: visible ? "blur(0px)" : "blur(3px)",
                }}
              >
                <span
                  key={active ? `${active.state}-${active.seq}` : "rest"}
                  data-jelly-state={active?.state}
                  className="jelly-hover-char"
                >
                  {ch}
                </span>
              </span>
            );
          })}
          {wIdx < words.length - 1 ? "\u00A0" : ""}
        </span>
      ))}
    </Tag>
  );
}

export function ScrollReveal({
  children,
  className = "",
  delay = 0,
  direction = "up",
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  direction?: "up" | "left" | "right" | "scale";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const initialTransform =
    direction === "left"
      ? "translateX(-28px)"
      : direction === "right"
        ? "translateX(28px)"
        : direction === "scale"
          ? "scale(0.92)"
          : "translateY(26px)";

  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${className}`}
      style={{
        transitionDelay: `${delay}ms`,
        opacity: shown ? 1 : 0,
        transform: shown ? "translate3d(0,0,0) scale(1)" : initialTransform,
      }}
    >
      {children}
    </div>
  );
}
