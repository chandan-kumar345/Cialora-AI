"use client";

import React, { useRef } from "react";
import type { RoleIconKey } from "./cialoraData";
import {
  drawGooBridge,
  drawOrganicFluidBlob,
  drawSculptedJelly,
  hexToRgb,
  lerp,
  lerpRgb,
  RgbTuple,
} from "./jellyRenderer";
import { jellyAudio } from "./soundEngine";

export type JellyMode = "hero" | "mitosis" | "companion" | "duo";

interface Droplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  colorA: RgbTuple;
  colorB: RgbTuple;
  phase: number;
  icon: RoleIconKey;
  label: string;
  merging?: boolean;
}

interface JellyCanvasProps {
  mode: JellyMode;
  colorA: string;
  colorB: string;
  bgWord?: string;
  icon?: RoleIconKey;
  roleLabel?: string;
  splitProgress?: number;
  offsetX?: number;
  lookDirection?: "cursor" | "up" | "curious";
  className?: string;
  onDropletCountChange?: (count: number) => void;
  gatherSignal?: number;
  morphSignal?: number;
  showEyes?: boolean;
  interactive?: boolean;
  showFluidBackdrop?: boolean;
  fluidColor?: string;
  enableColorWave?: boolean;
  bgWordColor?: string;
  bgWordStrokeColor?: string;
  scale?: number;
}

export function JellyCanvas({
  mode,
  colorA,
  colorB,
  bgWord = "",
  icon = "megaphone",
  roleLabel = "Campaign",
  splitProgress = 0,
  offsetX = 0,
  lookDirection = "cursor",
  className = "",
  onDropletCountChange,
  gatherSignal = 0,
  morphSignal = 0,
  showEyes = true,
  interactive = true,
  showFluidBackdrop = false,
  fluidColor = "#E8DEFF",
  enableColorWave = true,
  bgWordColor = "rgba(255, 255, 255, 0.92)",
  bgWordStrokeColor = "rgba(255, 255, 255, 0.24)",
  scale = 1,
}: JellyCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const propsRef = useRef({
    mode,
    colorA,
    colorB,
    bgWord,
    icon,
    roleLabel,
    splitProgress,
    offsetX,
    lookDirection,
    showEyes,
    interactive,
    showFluidBackdrop,
    fluidColor,
    enableColorWave,
    bgWordColor,
    bgWordStrokeColor,
    scale,
  });

  propsRef.current = {
    mode,
    colorA,
    colorB,
    bgWord,
    icon,
    roleLabel,
    splitProgress,
    offsetX,
    lookDirection,
    showEyes,
    interactive,
    showFluidBackdrop,
    fluidColor,
    enableColorWave,
    bgWordColor,
    bgWordStrokeColor,
    scale,
  };

  const stateRef = useRef({
    wobbleVel: new Float32Array(36),
    wobbleDisp: new Float32Array(36),
    currColorA: hexToRgb(colorA),
    currColorB: hexToRgb(colorB),
    currFluid: hexToRgb(fluidColor),
    currOffsetX: offsetX,
    currSplit: splitProgress,
    prevIcon: icon,
    currIcon: icon,
    morphBlend: 1,
    squash: 0,
    pointerX: 0,
    pointerY: 0,
    pointerActive: false,
    dragging: false,
    dragX: 0,
    dragY: 0,
    droplets: [] as Droplet[],
    lastMorphSignal: morphSignal,
    lastGatherSignal: gatherSignal,
    blinkTimer: 0,
    waveProgress: 1,
    waveColor: hexToRgb(fluidColor),
  });

  React.useEffect(() => {
    const s = stateRef.current;
    if (morphSignal !== s.lastMorphSignal) {
      s.lastMorphSignal = morphSignal;
      s.prevIcon = s.currIcon;
      s.currIcon = icon;
      s.morphBlend = 0;
      s.squash = 1;
      s.waveProgress = 0;
      s.waveColor = hexToRgb(colorA);
      for (let i = 0; i < s.wobbleVel.length; i++) {
        s.wobbleVel[i] += Math.sin(i * 1.4) * 12 + (i % 2 === 0 ? 7 : -7);
      }
    }
  }, [morphSignal, icon, colorA]);

  React.useEffect(() => {
    const s = stateRef.current;
    if (gatherSignal !== s.lastGatherSignal) {
      s.lastGatherSignal = gatherSignal;
      s.droplets.forEach((d) => {
        d.merging = true;
      });
    }
  }, [gatherSignal]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let rafId = 0;
    let width = 500;
    let height = 340;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const getRelPos = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const getCenterAndRadius = () => {
      const s = stateRef.current;
      const sc = propsRef.current.scale;
      const baseR = Math.min(width * 0.24 * sc, height * 0.34 * sc, 152);
      const cx = width * 0.5 + s.currOffsetX * Math.min(width * 0.22, 160);
      const cy = height * 0.5;
      return { cx, cy, baseR };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const p = getRelPos(e);
      const s = stateRef.current;
      s.pointerX = p.x;
      s.pointerY = p.y;
      s.pointerActive = true;

      if (s.dragging) {
        s.dragX = p.x;
        s.dragY = p.y;
        const { cx, cy, baseR } = getCenterAndRadius();
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.hypot(dx, dy);

        if (
          propsRef.current.mode === "hero" &&
          dist > baseR + 68 &&
          s.droplets.filter((d) => !d.merging).length < 4
        ) {
          s.dragging = false;
          const angle = Math.atan2(dy, dx);
          s.droplets.push({
            x: p.x,
            y: p.y,
            vx: Math.cos(angle) * 3.0,
            vy: Math.sin(angle) * 3.0 - 1.0,
            r: 22,
            colorA: hexToRgb(propsRef.current.colorA),
            colorB: hexToRgb(propsRef.current.colorB),
            phase: Math.random() * Math.PI * 2,
            icon: propsRef.current.icon,
            label: propsRef.current.roleLabel,
          });
          onDropletCountChange?.(s.droplets.filter((d) => !d.merging).length);
          jellyAudio.playPop();

          for (let i = 0; i < s.wobbleVel.length; i++) {
            const theta = (i / s.wobbleVel.length) * Math.PI * 2;
            s.wobbleVel[i] -= Math.cos(theta - angle) * 18;
          }
        }
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (!propsRef.current.interactive) return;
      const p = getRelPos(e);
      const s = stateRef.current;
      const { cx, cy, baseR } = getCenterAndRadius();
      if (Math.hypot(p.x - cx, p.y - cy) <= baseR * 1.24) {
        s.dragging = true;
        s.dragX = p.x;
        s.dragY = p.y;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        jellyAudio.playSquish(1.05);
        const hitAngle = Math.atan2(p.y - cy, p.x - cx);
        for (let i = 0; i < s.wobbleVel.length; i++) {
          const theta = (i / s.wobbleVel.length) * Math.PI * 2;
          s.wobbleVel[i] += Math.cos(theta - hitAngle) * 15;
        }
      }
    };

    const handlePointerUp = () => {
      const s = stateRef.current;
      if (s.dragging) {
        s.dragging = false;
        const { cx, cy } = getCenterAndRadius();
        const releaseAngle = Math.atan2(s.dragY - cy, s.dragX - cx);
        for (let i = 0; i < s.wobbleVel.length; i++) {
          const theta = (i / s.wobbleVel.length) * Math.PI * 2;
          s.wobbleVel[i] -= Math.cos(theta - releaseAngle) * 14;
        }
      }
    };

    const handlePointerLeave = () => {
      stateRef.current.pointerActive = false;
      stateRef.current.dragging = false;
    };

    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    canvas.addEventListener("pointerleave", handlePointerLeave);

    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const t = now / 1000;
      const p = propsRef.current;
      const s = stateRef.current;

      const damp = 1 - Math.exp(-9 * dt);
      s.currColorA = lerpRgb(s.currColorA, hexToRgb(p.colorA), damp);
      s.currColorB = lerpRgb(s.currColorB, hexToRgb(p.colorB), damp);
      s.currFluid = lerpRgb(s.currFluid, hexToRgb(p.fluidColor), damp);
      s.currOffsetX = lerp(s.currOffsetX, p.offsetX, damp);
      s.currSplit = lerp(s.currSplit, p.splitProgress, damp);
      s.morphBlend = Math.min(1, s.morphBlend + dt * 2.8);
      s.squash = Math.max(0, s.squash - dt * 2.6);
      s.blinkTimer = (s.blinkTimer + dt) % 4.0;

      const n = s.wobbleDisp.length;
      for (let i = 0; i < n; i++) {
        const left = s.wobbleDisp[(i - 1 + n) % n];
        const right = s.wobbleDisp[(i + 1) % n];
        const force =
          -150 * s.wobbleDisp[i] +
          40 * (left + right - 2 * s.wobbleDisp[i]) -
          7.4 * s.wobbleVel[i];
        s.wobbleVel[i] += force * dt;
        s.wobbleDisp[i] += s.wobbleVel[i] * dt;
      }

      ctx.clearRect(0, 0, width, height);

      if (p.enableColorWave && s.waveProgress < 1) {
        s.waveProgress = Math.min(1, s.waveProgress + dt * 1.35);
        const w = s.waveProgress * s.waveProgress * (3 - 2 * s.waveProgress);
        const { cx: wcx, cy: wcy } = getCenterAndRadius();
        const baseRad = Math.max(28, 36 + w * Math.hypot(width, height) * 1.12);
        const amp = Math.sin(w * Math.PI) * 26;
        const nPts = 48;
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < nPts; i++) {
          const theta = (i / nPts) * Math.PI * 2;
          const rr =
            baseRad +
            Math.sin(theta * 7 + t * 5 - w * 4.5) * amp +
            Math.cos(theta * 11 - t * 3.5) * (amp * 0.4);
          pts.push({
            x: wcx + Math.cos(theta) * rr,
            y: wcy + Math.sin(theta) * rr,
          });
        }

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(
          (pts[nPts - 1].x + pts[0].x) * 0.5,
          (pts[nPts - 1].y + pts[0].y) * 0.5
        );
        for (let i = 0; i < nPts; i++) {
          const nxt = pts[(i + 1) % nPts];
          ctx.quadraticCurveTo(
            pts[i].x,
            pts[i].y,
            (pts[i].x + nxt.x) * 0.5,
            (pts[i].y + nxt.y) * 0.5
          );
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(${s.waveColor[0]}, ${s.waveColor[1]}, ${s.waveColor[2]}, ${(1 - w * 0.45) * 0.45})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${s.waveColor[0]}, ${s.waveColor[1]}, ${s.waveColor[2]}, ${(1 - w) * 0.55})`;
        ctx.lineWidth = 18;
        ctx.stroke();
        ctx.restore();
      }

      if (p.showFluidBackdrop) {
        drawOrganicFluidBlob(
          ctx,
          width * 0.5,
          height * 0.52,
          width * 0.36,
          height * 0.38,
          s.currFluid,
          t,
          0.75
        );
      }

      const wordLen = Math.max(p.bgWord.length, 2);
      const fontSize = Math.max(
        48,
        Math.min((width * 0.88) / (wordLen * 0.64), height * 0.36, 175)
      );
      if (p.bgWord) {
        ctx.save();
        ctx.font = `900 ${fontSize}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = p.bgWordStrokeColor;
        ctx.lineWidth = Math.max(6, fontSize * 0.08);
        ctx.lineJoin = "round";
        ctx.strokeText(p.bgWord, width * 0.5, height * 0.5);
        ctx.fillStyle = p.bgWordColor;
        ctx.fillText(p.bgWord, width * 0.5, height * 0.5);
        ctx.restore();
      }

      const { cx, cy, baseR } = getCenterAndRadius();

      let mergedAny = false;
      const surviving: Droplet[] = [];
      s.droplets.forEach((d, idx) => {
        if (d.merging) {
          drawGooBridge(ctx, cx, cy, baseR, d.x, d.y, d.r, d.colorA, 0.72);
          d.x = lerp(d.x, cx, 0.18);
          d.y = lerp(d.y, cy, 0.18);
          d.r = lerp(d.r, 6, 0.16);
          if (Math.hypot(d.x - cx, d.y - cy) < 16) {
            mergedAny = true;
            return;
          }
        } else {
          d.x += d.vx + Math.cos(t * 1.6 + d.phase) * 0.2;
          d.y += d.vy + Math.sin(t * 2 + d.phase) * 0.25;
          d.vx *= 0.96;
          d.vy *= 0.96;
        }

        drawSculptedJelly(ctx, d.x, d.y, d.r, {
          icon: d.icon,
          colA: d.colorA,
          colB: d.colorB,
          t: t + idx,
          showEyes: true,
          reducedMotion,
        });
        surviving.push(d);
      });

      if (mergedAny || surviving.length !== s.droplets.length) {
        s.droplets = surviving;
        onDropletCountChange?.(s.droplets.filter((d) => !d.merging).length);
      }

      let dragPull: { dx: number; dy: number; strength: number } | undefined;
      if (s.dragging) {
        const dx = s.dragX - cx;
        const dy = s.dragY - cy;
        const dist = Math.hypot(dx, dy);
        dragPull = {
          dx,
          dy,
          strength: Math.min(82, Math.max(0, dist - baseR * 0.4) * 0.65),
        };
        drawGooBridge(ctx, cx, cy, baseR, s.dragX, s.dragY, 18, s.currColorA);
      }

      let lookX = 0;
      let lookY = -baseR * 0.16;
      if (p.lookDirection === "up") lookY = -baseR * 0.34;
      else if (p.lookDirection === "curious") {
        lookX = baseR * 0.1;
        lookY = -baseR * 0.2;
      } else if (s.pointerActive) {
        lookX = (s.pointerX - cx) * 0.05;
        lookY = -baseR * 0.16 + (s.pointerY - cy) * 0.03;
      }

      drawSculptedJelly(ctx, cx, cy, baseR, {
        icon: s.prevIcon,
        morphToIcon: s.currIcon,
        morphBlend: s.morphBlend,
        colA: s.currColorA,
        colB: s.currColorB,
        t,
        wobbleDisp: s.wobbleDisp,
        dragPull,
        refractedWord: p.bgWord,
        wordCenterX: width * 0.5,
        wordCenterY: height * 0.5,
        wordFontSize: fontSize,
        showEyes: p.showEyes,
        lookX,
        lookY,
        isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
        scaleX: 1 + Math.sin(s.squash * Math.PI) * 0.14,
        scaleY: 1 - Math.sin(s.squash * Math.PI) * 0.1,
        tiltAngle: reducedMotion ? 0 : Math.sin(t * 1.1) * 0.03,
        morphSpin: true,
        reducedMotion,
      });

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
    };
  }, [onDropletCountChange]);

  return (
    <canvas
      ref={canvasRef}
      className={`block h-full w-full touch-pan-y select-none ${
        interactive ? "cursor-grab active:cursor-grabbing" : ""
      } ${className}`}
      aria-label="Cielora AI sculpted translucent jelly illustration"
    />
  );
}
