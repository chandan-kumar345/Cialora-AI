"use client";

import React, { useEffect, useRef } from "react";
import type { RoleIconKey } from "./cialoraData";
import {
  clamp,
  drawGooBridge,
  drawOrganicFluidBlob,
  drawSculptedJelly,
  hexToRgb,
  lerp,
  lerpRgb,
  RgbTuple,
} from "./jellyRenderer";
import {
  drawJellyEyes2D,
  getShapeEyeAnchor,
  lerpEyeAnchor,
  roleIconToShapeId,
  WebGLJellyEngine,
} from "./jellyWebGLRenderer";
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
  /** Optional maximum jelly radius in CSS pixels (default 160) */
  maxRadius?: number;
  /** Optional list of icons to pre-compile in WebGL 2 during idle time */
  prewarmIcons?: RoleIconKey[];
}

function smoothstep(x: number): number {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

function easeOutCubic(x: number): number {
  const c = clamp(x, 0, 1);
  const inv = 1 - c;
  return 1 - inv * inv * inv;
}

function easeInOutCubic(x: number): number {
  const c = clamp(x, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function toNormRgb(c: RgbTuple): [number, number, number] {
  return [c[0] / 255, c[1] / 255, c[2] / 255];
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
  bgWordColor = "rgba(255, 255, 255, 0.94)",
  bgWordStrokeColor = "rgba(255, 255, 255, 0.24)",
  scale = 1,
  maxRadius = 160,
  prewarmIcons,
}: JellyCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);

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
    maxRadius,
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
    maxRadius,
  };

  const onDropletCountChangeRef = useRef(onDropletCountChange);
  onDropletCountChangeRef.current = onDropletCountChange;

  const prewarmRef = useRef<RoleIconKey[] | undefined>(prewarmIcons);
  prewarmRef.current = prewarmIcons;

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
    morphSpeed: 2.25,
    prevWord: bgWord,
    targetWord: bgWord,
    lastRenderedWord: bgWord,
    squashDisp: 0,
    squashVel: 0,
    recoilX: 0,
    recoilY: 0,
    recoilVx: 0,
    recoilVy: 0,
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

  useEffect(() => {
    const s = stateRef.current;
    if (morphSignal !== s.lastMorphSignal) {
      s.lastMorphSignal = morphSignal;
      const wasMid = s.morphBlend < 1;
      if (wasMid && s.morphBlend < 0.42) {
        s.morphBlend = 0.08;
        s.morphSpeed = 2.9;
      } else {
        s.prevIcon = s.currIcon;
        s.morphBlend = 0;
        s.morphSpeed = wasMid ? 2.75 : 2.25;
      }
      s.currIcon = icon;
      s.prevWord = s.lastRenderedWord;
      s.targetWord = bgWord;
      s.squashVel += 3.4;
      s.waveProgress = 0;
      s.waveColor = hexToRgb(colorA);
      for (let i = 0; i < s.wobbleVel.length; i++) {
        s.wobbleVel[i] += Math.sin(i * 1.4) * 20 + (i % 2 === 0 ? 11 : -11);
      }
    } else if (icon !== s.currIcon && s.morphBlend >= 1) {
      // Also smoothly morph if icon prop changes without bumping morphSignal
      s.prevIcon = s.currIcon;
      s.currIcon = icon;
      s.morphBlend = 0;
      s.morphSpeed = 2.4;
      s.prevWord = s.lastRenderedWord;
      s.targetWord = bgWord;
      s.squashVel += 2.6;
    } else if (bgWord !== s.targetWord) {
      s.prevWord = s.lastRenderedWord;
      s.targetWord = bgWord;
    }
  }, [morphSignal, icon, colorA, bgWord]);

  useEffect(() => {
    const s = stateRef.current;
    if (gatherSignal !== s.lastGatherSignal) {
      s.lastGatherSignal = gatherSignal;
      s.droplets.forEach((d) => {
        d.merging = true;
      });
    }
  }, [gatherSignal]);

  useEffect(() => {
    const container = containerRef.current;
    const bgCanvas = bgCanvasRef.current;
    const glCanvas = glCanvasRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!container || !bgCanvas || !glCanvas || !hudCanvas) return;

    const ctx = bgCanvas.getContext("2d");
    const hud = hudCanvas.getContext("2d");
    if (!ctx || !hud) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let rafId = 0;
    let width = 420;
    let height = 320;
    let glDpr = 1;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      glDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = rect.width;
      height = rect.height;

      bgCanvas.width = Math.round(width * dpr);
      bgCanvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      hudCanvas.width = Math.round(width * dpr);
      hudCanvas.height = Math.round(height * dpr);
      hud.setTransform(dpr, 0, 0, dpr, 0, 0);

      glCanvas.width = Math.round(width * glDpr);
      glCanvas.height = Math.round(height * glDpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let webgl: WebGLJellyEngine | null = null;
    try {
      webgl = new WebGLJellyEngine(glCanvas);
    } catch {
      webgl = null;
    }

    // Pre-compile active & listed showcase shapes during idle time so morphs stay buttery
    let prewarmCancelled = false;
    let prewarmTimer: number | null = null;
    if (webgl && !reducedMotion) {
      const initialIcons = prewarmRef.current ?? [propsRef.current.icon];
      const shapes = Array.from(
        new Set(initialIcons.map((ic) => roleIconToShapeId(ic)))
      );
      const queue: Array<[ReturnType<typeof roleIconToShapeId>, ReturnType<typeof roleIconToShapeId>?]> = [];
      shapes.forEach((sh, i) => {
        queue.push([sh]);
        if (shapes.length > 1) {
          const nextSh = shapes[(i + 1) % shapes.length];
          if (sh !== nextSh) queue.push([sh, nextSh]);
        }
      });
      const step = () => {
        if (prewarmCancelled || !webgl || webgl.isLost() || queue.length === 0) {
          return;
        }
        const pair = queue.shift()!;
        webgl.prewarmProgram(pair[0], pair[1], false);
        if (queue.length > 0) {
          prewarmTimer = window.setTimeout(step, 35);
        }
      };
      prewarmTimer = window.setTimeout(step, 60);
    }

    const getRelPos = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const getCenterAndRadius = () => {
      const s = stateRef.current;
      const sc = propsRef.current.scale;
      const maxR = propsRef.current.maxRadius;
      const baseR = Math.min(width * 0.27 * sc, height * 0.36 * sc, maxR);
      const cx =
        width * 0.5 +
        s.currOffsetX * Math.min(width * 0.22, 160) +
        s.recoilX;
      const cy = height * 0.5 + s.recoilY;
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
          dist > baseR + 64 &&
          s.droplets.filter((d) => !d.merging).length < 4
        ) {
          s.dragging = false;
          const angle = Math.atan2(dy, dx);
          s.droplets.push({
            x: p.x,
            y: p.y,
            vx: Math.cos(angle) * 3.8,
            vy: Math.sin(angle) * 3.8 - 1.0,
            r: 24,
            colorA: hexToRgb(propsRef.current.colorA),
            colorB: hexToRgb(propsRef.current.colorB),
            phase: Math.random() * Math.PI * 2,
            icon: propsRef.current.icon,
            label: propsRef.current.roleLabel,
          });
          onDropletCountChangeRef.current?.(
            s.droplets.filter((d) => !d.merging).length
          );
          jellyAudio.playPop();
          s.recoilVx = -Math.cos(angle) * 260;
          s.recoilVy = -Math.sin(angle) * 180;
          s.squashVel += 3.6;

          for (let i = 0; i < s.wobbleVel.length; i++) {
            const theta = (i / s.wobbleVel.length) * Math.PI * 2;
            s.wobbleVel[i] -= Math.cos(theta - angle) * 26;
          }
        }
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (!propsRef.current.interactive) return;
      const p = getRelPos(e);
      const s = stateRef.current;
      const { cx, cy, baseR } = getCenterAndRadius();
      if (Math.hypot(p.x - cx, p.y - cy) <= baseR * 1.28) {
        s.dragging = true;
        s.dragX = p.x;
        s.dragY = p.y;
        try {
          container.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        jellyAudio.playSquish(1.06);
        s.squashVel += 2.8;
        const hitAngle = Math.atan2(p.y - cy, p.x - cx);
        for (let i = 0; i < s.wobbleVel.length; i++) {
          const theta = (i / s.wobbleVel.length) * Math.PI * 2;
          s.wobbleVel[i] += Math.cos(theta - hitAngle) * 22;
        }
      }
    };

    const handlePointerUp = () => {
      const s = stateRef.current;
      if (s.dragging) {
        s.dragging = false;
        const { cx, cy } = getCenterAndRadius();
        const releaseAngle = Math.atan2(s.dragY - cy, s.dragX - cx);
        s.recoilVx = -Math.cos(releaseAngle) * 165;
        s.recoilVy = -Math.sin(releaseAngle) * 120;
        s.squashVel -= 2.4;
        for (let i = 0; i < s.wobbleVel.length; i++) {
          const theta = (i / s.wobbleVel.length) * Math.PI * 2;
          s.wobbleVel[i] -= Math.cos(theta - releaseAngle) * 22;
        }
      }
    };

    const handlePointerLeave = () => {
      stateRef.current.pointerActive = false;
      stateRef.current.dragging = false;
    };

    container.addEventListener("pointermove", handlePointerMove);
    container.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    container.addEventListener("pointerleave", handlePointerLeave);

    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      const dt60 = dt * 60;
      lastTime = now;
      const t = now / 1000;
      const p = propsRef.current;
      const s = stateRef.current;

      const damp = reducedMotion ? 1 : 1 - Math.exp(-13.5 * dt);
      s.currColorA = lerpRgb(s.currColorA, hexToRgb(p.colorA), damp);
      s.currColorB = lerpRgb(s.currColorB, hexToRgb(p.colorB), damp);
      s.currFluid = lerpRgb(s.currFluid, hexToRgb(p.fluidColor), damp);
      s.currOffsetX = lerp(s.currOffsetX, p.offsetX, damp);
      s.currSplit = lerp(s.currSplit, p.splitProgress, damp);
      s.morphBlend = reducedMotion
        ? 1
        : Math.min(1, s.morphBlend + dt * s.morphSpeed);
      if (s.morphBlend >= 1) {
        s.morphSpeed = 2.25;
      }
      s.blinkTimer = (s.blinkTimer + dt) % 4.0;

      // Real damped harmonic oscillator for gelatin squash/stretch
      const sf = -340 * s.squashDisp - 16 * s.squashVel;
      s.squashVel += sf * dt;
      s.squashDisp = reducedMotion
        ? 0
        : clamp(s.squashDisp + s.squashVel * dt, -0.26, 0.32);

      // Fast elastic recoil spring
      const rfX = -300 * s.recoilX - 19 * s.recoilVx;
      const rfY = -300 * s.recoilY - 19 * s.recoilVy;
      s.recoilVx += rfX * dt;
      s.recoilVy += rfY * dt;
      s.recoilX += s.recoilVx * dt;
      s.recoilY += s.recoilVy * dt;

      // Firm, fast wobble ring oscillator
      const n = s.wobbleDisp.length;
      let wobbleSqSum = 0;
      for (let i = 0; i < n; i++) {
        const left = s.wobbleDisp[(i - 1 + n) % n];
        const right = s.wobbleDisp[(i + 1) % n];
        const force =
          -270 * s.wobbleDisp[i] +
          70 * (left + right - 2 * s.wobbleDisp[i]) -
          9.6 * s.wobbleVel[i];
        s.wobbleVel[i] += force * dt;
        s.wobbleDisp[i] += s.wobbleVel[i] * dt;
        wobbleSqSum += s.wobbleDisp[i] * s.wobbleDisp[i];
      }
      const wobbleEnergy = reducedMotion
        ? 0
        : clamp(Math.sqrt(wobbleSqSum / n) * 0.28, 0, 2.2);

      ctx.clearRect(0, 0, width, height);
      hud.clearRect(0, 0, width, height);

      let useGL = webgl !== null && !webgl.isLost();
      if (useGL && webgl) {
        try {
          webgl.beginFrame(width, height, glDpr);
        } catch {
          webgl = null;
          useGL = false;
        }
      }

      if (p.enableColorWave && s.waveProgress < 1 && !reducedMotion) {
        s.waveProgress = Math.min(1, s.waveProgress + dt * 1.9);
        const w = easeOutCubic(s.waveProgress);
        const { cx: wcx, cy: wcy } = getCenterAndRadius();
        const baseRad = Math.max(24, 34 + w * Math.hypot(width, height) * 0.95);
        const amp = Math.sin(w * Math.PI) * 22;
        const nPts = 36;
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < nPts; i++) {
          const theta = (i / nPts) * Math.PI * 2;
          const rr =
            baseRad +
            Math.sin(theta * 5 + t * 4.5 - w * 4.2) * amp +
            Math.cos(theta * 3 - t * 3.0) * (amp * 0.45);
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
        ctx.fillStyle = `rgba(${s.waveColor[0]}, ${s.waveColor[1]}, ${s.waveColor[2]}, ${(1 - w) * 0.24})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${s.waveColor[0]}, ${s.waveColor[1]}, ${s.waveColor[2]}, ${(1 - w) * 0.42})`;
        ctx.lineWidth = 14;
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

      // Synced background word crossfade during fast morph
      let drawWord = s.targetWord;
      let wordAlpha = 1;
      if (s.morphBlend < 0.08 && s.prevWord) {
        drawWord = s.prevWord;
        wordAlpha = 1;
        s.lastRenderedWord = s.prevWord;
      } else if (s.morphBlend < 0.42 && s.prevWord && s.prevWord !== s.targetWord) {
        drawWord = s.prevWord;
        wordAlpha = 1 - smoothstep(clamp((s.morphBlend - 0.08) / 0.34, 0, 1));
        s.lastRenderedWord = s.prevWord;
      } else {
        drawWord = s.targetWord;
        wordAlpha =
          s.prevWord && s.prevWord !== s.targetWord && s.morphBlend < 1
            ? smoothstep(clamp((s.morphBlend - 0.42) / 0.46, 0, 1))
            : 1;
        s.lastRenderedWord = s.targetWord;
      }

      const wordLen = Math.max(drawWord.length, 2);
      const fontSize = Math.max(
        46,
        Math.min((width * 0.9) / (wordLen * 0.62), height * 0.38, 172)
      );
      if (drawWord && wordAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = wordAlpha;
        ctx.font = `900 ${fontSize}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = p.bgWordStrokeColor;
        ctx.lineWidth = Math.max(5, fontSize * 0.075);
        ctx.lineJoin = "round";
        ctx.strokeText(drawWord, width * 0.5, height * 0.5);
        ctx.fillStyle = p.bgWordColor;
        ctx.fillText(drawWord, width * 0.5, height * 0.5);
        ctx.restore();
      }

      const { cx, cy, baseR } = getCenterAndRadius();
      const squashX = 1 + s.squashDisp;
      const squashY = 1 / Math.sqrt(Math.max(0.65, squashX));
      const tiltAngle = reducedMotion ? 0 : Math.sin(t * 1.25) * 0.032;

      const drawJellyInstance = (
        jcx: number,
        jcy: number,
        jr: number,
        opts: {
          iconA: RoleIconKey;
          iconB?: RoleIconKey;
          morph?: number;
          colA: RgbTuple;
          colB: RgbTuple;
          t: number;
          showEyes?: boolean;
          lookX?: number;
          lookY?: number;
          isBlink?: boolean;
          scaleX?: number;
          scaleY?: number;
          tiltAngle?: number;
          morphSpin?: boolean;
          pullX?: number;
          pullY?: number;
          pullStrength?: number;
          dragPull?: { dx: number; dy: number; strength: number };
          wobbleAmp?: number;
          showDroplets?: boolean;
        }
      ) => {
        const rawM = opts.morph ?? 0;
        const mEase = easeInOutCubic(clamp(rawM, 0, 1));
        const shapeA = roleIconToShapeId(opts.iconA);
        const shapeB = opts.iconB ? roleIconToShapeId(opts.iconB) : shapeA;
        const turnSpinY =
          opts.morphSpin && rawM > 0.01 && rawM < 0.99
            ? Math.sin(Math.pow(rawM, 0.78) * Math.PI) * 0.78
            : 0;

        if (useGL && webgl) {
          let drawn = false;
          try {
            drawn = webgl.drawJelly(
              {
                cx: jcx,
                cy: jcy,
                radius: jr,
                shapeA,
                shapeB,
                morph: mEase,
                colA: toNormRgb(opts.colA),
                colB: toNormRgb(opts.colB),
                opacity: 1,
                rotX: 0,
                rotY: turnSpinY,
                rotZ: opts.tiltAngle ?? 0,
                scaleX: opts.scaleX ?? 1,
                scaleY: opts.scaleY ?? 1,
                pullX: opts.pullX ?? 0,
                pullY: opts.pullY ?? 0,
                pullStrength: opts.pullStrength ?? 0,
                auraOpacity: 0,
                time: opts.t,
                wobbleAmp: reducedMotion ? 0 : (opts.wobbleAmp ?? 0.36),
                showDroplets: opts.showDroplets ?? true,
                gloss: 1.0,
              },
              width,
              height
            );
          } catch {
            webgl = null;
            useGL = false;
          }

          if (drawn && opts.showEyes !== false) {
            const anchor =
              shapeA === shapeB || mEase <= 0.005
                ? getShapeEyeAnchor(shapeA)
                : mEase >= 0.995
                  ? getShapeEyeAnchor(shapeB)
                  : lerpEyeAnchor(
                      getShapeEyeAnchor(shapeA),
                      getShapeEyeAnchor(shapeB),
                      mEase
                    );
            drawJellyEyes2D(hud, jcx, jcy, jr, {
              anchor,
              lookX: opts.lookX,
              lookY: opts.lookY,
              blink: opts.isBlink,
              opacity: 1,
              rotZ: opts.tiltAngle ?? 0,
              rotY: turnSpinY,
              scaleX: opts.scaleX ?? 1,
              scaleY: opts.scaleY ?? 1,
            });
          }
          if (drawn) return;
        }

        drawSculptedJelly(ctx, jcx, jcy, jr, {
          icon: opts.iconA,
          morphToIcon: opts.iconB,
          morphBlend: rawM,
          colA: opts.colA,
          colB: opts.colB,
          t: opts.t,
          wobbleDisp: s.wobbleDisp,
          dragPull: opts.dragPull,
          refractedWord: drawWord,
          wordCenterX: width * 0.5,
          wordCenterY: height * 0.5,
          wordFontSize: fontSize,
          showEyes: opts.showEyes,
          lookX: opts.lookX,
          lookY: opts.lookY,
          isBlink: opts.isBlink,
          scaleX: opts.scaleX,
          scaleY: opts.scaleY,
          tiltAngle: opts.tiltAngle,
          morphSpin: opts.morphSpin,
          reducedMotion,
          showDroplets: opts.showDroplets,
        });
      };

      // Framerate-independent droplet kinematics
      let mergedAny = false;
      const surviving: Droplet[] = [];
      const mergeK = reducedMotion ? 1 : 1 - Math.exp(-14.0 * dt);
      const dropDamp = Math.exp(-6.5 * dt);
      s.droplets.forEach((d, idx) => {
        if (d.merging) {
          drawGooBridge(ctx, cx, cy, baseR, d.x, d.y, d.r, d.colorA, 0.72);
          d.x = lerp(d.x, cx, mergeK);
          d.y = lerp(d.y, cy, mergeK);
          d.r = lerp(d.r, 6, mergeK * 0.92);
          if (Math.hypot(d.x - cx, d.y - cy) < 16) {
            mergedAny = true;
            return;
          }
        } else {
          d.x += (d.vx + Math.cos(t * 1.8 + d.phase) * 0.24) * dt60;
          d.y += (d.vy + Math.sin(t * 2.2 + d.phase) * 0.28) * dt60;
          d.vx *= dropDamp;
          d.vy *= dropDamp;
        }

        drawJellyInstance(d.x, d.y, d.r, {
          iconA: d.icon,
          colA: d.colorA,
          colB: d.colorB,
          t: t + idx,
          showEyes: true,
          showDroplets: false,
        });
        surviving.push(d);
      });

      if (mergedAny || surviving.length !== s.droplets.length) {
        s.droplets = surviving;
        if (mergedAny) {
          s.squashVel += 3.2;
        }
        onDropletCountChangeRef.current?.(
          s.droplets.filter((d) => !d.merging).length
        );
      }

      let dragPull: { dx: number; dy: number; strength: number } | undefined;
      let glPullX = 0;
      let glPullY = 0;
      let glPullStrength = 0;
      if (s.dragging) {
        const dx = s.dragX - cx;
        const dy = s.dragY - cy;
        const dist = Math.hypot(dx, dy);
        dragPull = {
          dx,
          dy,
          strength: Math.min(82, Math.max(0, dist - baseR * 0.4) * 0.65),
        };
        glPullX = clamp(dx / Math.max(baseR, 1), -2.2, 2.2);
        glPullY = clamp(-dy / Math.max(baseR, 1), -2.2, 2.2);
        glPullStrength = clamp(dist / Math.max(baseR * 1.15, 1), 0.15, 1);
        if (!useGL) {
          drawGooBridge(ctx, cx, cy, baseR, s.dragX, s.dragY, 18, s.currColorA);
        }
      }

      let lookX = 0;
      let lookY = 0;
      if (p.lookDirection === "up") lookY = -baseR * 0.08;
      else if (p.lookDirection === "curious") {
        lookX = baseR * 0.06;
        lookY = -baseR * 0.04;
      } else if (s.pointerActive) {
        lookX = (s.pointerX - cx) * 0.045;
        lookY = (s.pointerY - cy) * 0.03;
      }

      drawJellyInstance(cx, cy, baseR, {
        iconA: s.prevIcon,
        iconB: s.currIcon,
        morph: s.morphBlend,
        colA: s.currColorA,
        colB: s.currColorB,
        t,
        dragPull,
        pullX: glPullX,
        pullY: glPullY,
        pullStrength: glPullStrength,
        wobbleAmp: 0.36 + wobbleEnergy,
        showEyes: p.showEyes,
        lookX,
        lookY,
        isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
        scaleX: squashX,
        scaleY: squashY,
        tiltAngle,
        morphSpin: true,
        showDroplets: baseR >= 44,
      });

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      prewarmCancelled = true;
      if (prewarmTimer !== null) window.clearTimeout(prewarmTimer);
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener("pointermove", handlePointerMove);
      container.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      container.removeEventListener("pointerleave", handlePointerLeave);
      if (webgl) {
        webgl.dispose();
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full touch-pan-y select-none ${
        interactive ? "cursor-grab active:cursor-grabbing" : ""
      } ${className}`}
      aria-label="Cielora AI sculpted translucent jelly illustration"
    >
      <canvas
        ref={bgCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <canvas
        ref={glCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <canvas
        ref={hudCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
    </div>
  );
}
