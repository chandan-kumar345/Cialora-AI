"use client";

import React, { useEffect, useImperativeHandle, useRef } from "react";
import {
  CIALORA_ROLES,
  CialoraRole,
  DAY_CHAPTERS,
  MITOSIS_SPECIALISTS,
  PALETTES,
  RoleIconKey,
} from "./cialoraData";
import {
  clamp,
  drawGooBridge,
  drawSculptedJelly,
  hexToRgb,
  lerp,
  lerpRgb,
  rgbCss,
  RgbTuple,
} from "./jellyRenderer";
import { jellyAudio } from "./soundEngine";

export interface SectionRefsMap {
  root: HTMLDivElement | null;
  be: HTMLElement | null;
  who: HTMLElement | null;
  day: HTMLElement | null;
  team: HTMLElement | null;
  boss: HTMLElement | null;
  questions: HTMLElement | null;
  get: HTMLElement | null;
  getSpot: HTMLDivElement | null;
  dayRows: (HTMLElement | null)[];
  whoItems: (HTMLLIElement | null)[];
  whoCopy: HTMLDivElement | null;
  bossCard: HTMLDivElement | null;
}

export interface DropletInfo {
  id: string;
  role: CialoraRole;
}

export interface PersistentStageHandle {
  handlePointerDown: (clientX: number, clientY: number) => boolean;
  handlePointerMove: (clientX: number, clientY: number) => void;
  handlePointerUp: () => void;
  updateDropletRole: (dropletId: string, role: CialoraRole) => void;
  selectDroplet: (dropletId: string | null) => void;
}

interface Droplet {
  id: string;
  role: CialoraRole;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  r: number;
  slotIdx: number;
  colorA: RgbTuple;
  colorB: RgbTuple;
  phase: number;
  merging?: boolean;
}

interface MicroSplash {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  col: RgbTuple;
}

interface PersistentJellyStageProps {
  sectionsRef: React.MutableRefObject<SectionRefsMap>;
  heroRole: CialoraRole;
  carouselRole: CialoraRole;
  carouselIdx: number;
  manualSplitOverride: number | null;
  morphSignal: number;
  mergeSignal: number;
  bossApproved: boolean;
  openFaqIdx: number;
  selectedDropletId: string | null;
  onActiveNavChange: (id: string) => void;
  onActiveDayChange: (idx: number) => void;
  onMitosisStepChange: (step: number) => void;
  onDropletsChange: (droplets: DropletInfo[]) => void;
  onSelectDroplet: (dropletId: string | null) => void;
}

function getClusterSlotOffset(
  slotIdx: number,
  width: number,
  height: number
): { dx: number; dy: number } {
  const side = slotIdx % 2 === 0 ? -1 : 1;
  const tier = Math.floor(slotIdx / 2);
  const tierXPush = tier === 1 ? Math.min(width * 0.06, 56) : tier >= 2 ? -Math.min(width * 0.03, 28) : 0;
  const spreadX =
    Math.max(305, Math.min(width * 0.36, 445)) + tierXPush;
  const offsetsY = [-height * 0.14, height * 0.17, -height * 0.27];
  return {
    dx: side * spreadX,
    dy: offsetsY[tier % offsetsY.length],
  };
}

function smoothstep(x: number): number {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

export const PersistentJellyStage = React.forwardRef<
  PersistentStageHandle,
  PersistentJellyStageProps
>(function PersistentJellyStage(
  {
    sectionsRef,
    heroRole,
    carouselRole,
    carouselIdx,
    manualSplitOverride,
    morphSignal,
    mergeSignal,
    bossApproved,
    openFaqIdx,
    selectedDropletId,
    onActiveNavChange,
    onActiveDayChange,
    onMitosisStepChange,
    onDropletsChange,
    onSelectDroplet,
  },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const liveProps = useRef({
    heroRole,
    carouselRole,
    carouselIdx,
    manualSplitOverride,
    bossApproved,
    openFaqIdx,
    selectedDropletId,
  });
  liveProps.current = {
    heroRole,
    carouselRole,
    carouselIdx,
    manualSplitOverride,
    bossApproved,
    openFaqIdx,
    selectedDropletId,
  };

  const simRef = useRef({
    wobbleVel: new Float32Array(36),
    wobbleDisp: new Float32Array(36),
    currBg: hexToRgb(heroRole.palette.bg),
    currInk: hexToRgb(heroRole.palette.ink),
    currColA: hexToRgb(heroRole.palette.jellyA),
    currColB: hexToRgb(heroRole.palette.jellyB),
    currFluid: hexToRgb(heroRole.palette.spot),
    currX: 0.5,
    currY: 0.5,
    currScale: 1,
    currOpacity: 1,
    currWhoOpacity: 0,
    currWhoSpread: 0,
    currCarouselFloat: carouselIdx,
    prevCarouselTarget: carouselIdx,
    currDayFloat: 0,
    currSplit: 0,
    lastScrollY: 0,
    scrollSpeed: 0,
    colorWaveProgress: 1,
    colorWaveFrom: hexToRgb(heroRole.palette.bg),
    colorWaveTo: hexToRgb(heroRole.palette.bg),
    colorWaveSpot: hexToRgb(heroRole.palette.spot),
    colorWaveX: 0.5,
    colorWaveY: 0.56,
    currFluidAlpha: 0.36,
    currFluidX: 0.5,
    currFluidY: 0.5,
    currFluidRx: 0.28,
    currFluidRy: 0.32,
    pointerX: 0,
    pointerY: 0,
    pointerActive: false,
    draggingCenter: false,
    draggingDropletId: null as string | null,
    dragStartX: 0,
    dragStartY: 0,
    dragX: 0,
    dragY: 0,
    droplets: [] as Droplet[],
    splashes: [] as MicroSplash[],
    prevHeroIcon: heroRole.icon as RoleIconKey,
    currHeroIcon: heroRole.icon as RoleIconKey,
    heroMorphProgress: 1,
    heroSquash: 0,
    heroRecoilX: 0,
    heroRecoilY: 0,
    heroRecoilVx: 0,
    heroRecoilVy: 0,
    blinkTimer: 0,
    lastNavId: "be",
    lastDayIdx: 0,
    lastMitosisStep: 0,
    lastMorphSignal: morphSignal,
    lastMergeSignal: mergeSignal,
    heroCenterX: 400,
    heroCenterY: 340,
    heroBaseR: 120,
    nextDropletSeq: 1,
  });

  // Smooth shortest-path circular tracking for carousel animation
  useEffect(() => {
    const s = simRef.current;
    const len = CIALORA_ROLES.length;
    let delta = carouselIdx - s.prevCarouselTarget;
    if (delta > len / 2) delta -= len;
    if (delta < -len / 2) delta += len;
    s.prevCarouselTarget = carouselIdx;
    s.currCarouselFloat = s.currCarouselFloat - delta === s.currCarouselFloat ? s.currCarouselFloat : s.currCarouselFloat;
    // Shift continuous target smoothly via modulo wrap offset
    const targetContinuous =
      Math.round((s.currCarouselFloat - carouselIdx) / len) * len + carouselIdx;
    s.prevCarouselTarget = targetContinuous;

    if (s.lastNavId === "who") {
      const targetPal = CIALORA_ROLES[carouselIdx]?.palette;
      if (targetPal) {
        s.colorWaveFrom = s.currBg;
        s.colorWaveTo = hexToRgb(targetPal.bg);
        s.colorWaveSpot = hexToRgb(targetPal.spot);
        s.colorWaveX = 0.5;
        s.colorWaveY = 0.46;
        s.colorWaveProgress = 0;
      }
    }
  }, [carouselIdx]);

  const emitDroplets = () => {
    const active = simRef.current.droplets
      .filter((d) => !d.merging)
      .map((d) => ({ id: d.id, role: d.role }));
    onDropletsChange(active);
  };

  useEffect(() => {
    const s = simRef.current;
    if (morphSignal !== s.lastMorphSignal) {
      s.lastMorphSignal = morphSignal;
      s.prevHeroIcon = s.currHeroIcon;
      s.currHeroIcon = heroRole.icon;
      s.heroMorphProgress = 0;
      s.heroSquash = 1;
      s.colorWaveFrom = s.currBg;
      s.colorWaveTo = hexToRgb(heroRole.palette.bg);
      s.colorWaveSpot = hexToRgb(heroRole.palette.spot);
      s.colorWaveX = s.heroCenterX / Math.max(window.innerWidth, 1);
      s.colorWaveY = s.heroCenterY / Math.max(window.innerHeight, 1);
      s.colorWaveProgress = 0;

      for (let i = 0; i < s.wobbleVel.length; i++) {
        s.wobbleVel[i] += Math.sin(i * 1.6) * 14 + (i % 2 === 0 ? 9 : -9);
      }
      const col = hexToRgb(heroRole.palette.jellyA);
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2 + Math.random() * 0.6;
        s.splashes.push({
          x: s.heroCenterX + Math.cos(ang) * s.heroBaseR * 0.72,
          y: s.heroCenterY + Math.sin(ang) * s.heroBaseR * 0.72,
          vx: Math.cos(ang) * (1.8 + Math.random() * 1.5),
          vy: Math.sin(ang) * (1.8 + Math.random() * 1.5) - 0.6,
          r: 4 + Math.random() * 4,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.35,
          col,
        });
      }
    }
  }, [morphSignal, heroRole]);

  useEffect(() => {
    const s = simRef.current;
    if (mergeSignal !== s.lastMergeSignal) {
      s.lastMergeSignal = mergeSignal;
      s.droplets.forEach((d) => {
        d.merging = true;
      });
      onSelectDroplet(null);
    }
  }, [mergeSignal, onSelectDroplet]);

  useImperativeHandle(ref, () => ({
    updateDropletRole(dropletId: string, role: CialoraRole) {
      const s = simRef.current;
      const target = s.droplets.find((d) => d.id === dropletId);
      if (!target) return;
      target.role = role;
      target.colorA = hexToRgb(role.palette.jellyA);
      target.colorB = hexToRgb(role.palette.jellyB);
      target.vy -= 2.2;
      s.colorWaveFrom = s.currBg;
      s.colorWaveTo = hexToRgb(role.palette.bg);
      s.colorWaveSpot = hexToRgb(role.palette.spot);
      s.colorWaveX = target.x / Math.max(window.innerWidth, 1);
      s.colorWaveY = target.y / Math.max(window.innerHeight, 1);
      s.colorWaveProgress = 0;
      const col = hexToRgb(role.palette.jellyA);
      for (let k = 0; k < 4; k++) {
        const ang = Math.random() * Math.PI * 2;
        simRef.current.splashes.push({
          x: target.x,
          y: target.y,
          vx: Math.cos(ang) * 2.2,
          vy: Math.sin(ang) * 2.2,
          r: 3.5 + Math.random() * 3,
          life: 0,
          maxLife: 0.65,
          col,
        });
      }
      emitDroplets();
    },

    selectDroplet(dropletId: string | null) {
      onSelectDroplet(dropletId);
    },

    handlePointerDown(clientX: number, clientY: number) {
      const s = simRef.current;

      for (const d of s.droplets) {
        if (!d.merging && Math.hypot(clientX - d.x, clientY - d.y) <= d.r + 22) {
          s.draggingDropletId = d.id;
          s.dragStartX = clientX;
          s.dragStartY = clientY;
          s.dragX = clientX;
          s.dragY = clientY;
          onSelectDroplet(d.id);
          jellyAudio.playPop();
          return true;
        }
      }

      const dist = Math.hypot(clientX - s.heroCenterX, clientY - s.heroCenterY);
      if (dist <= s.heroBaseR * 1.26) {
        s.draggingCenter = true;
        s.dragStartX = clientX;
        s.dragStartY = clientY;
        s.dragX = clientX;
        s.dragY = clientY;
        onSelectDroplet(null);
        jellyAudio.playSquish(1.05);

        const hitAngle = Math.atan2(
          clientY - s.heroCenterY,
          clientX - s.heroCenterX
        );
        for (let i = 0; i < s.wobbleVel.length; i++) {
          const theta = (i / s.wobbleVel.length) * Math.PI * 2;
          s.wobbleVel[i] += Math.cos(theta - hitAngle) * 16;
        }
        return true;
      }

      return false;
    },

    handlePointerMove(clientX: number, clientY: number) {
      const s = simRef.current;
      s.pointerX = clientX;
      s.pointerY = clientY;
      s.pointerActive = true;

      if (s.draggingDropletId) {
        s.dragX = clientX;
        s.dragY = clientY;
        const piece = s.droplets.find((d) => d.id === s.draggingDropletId);
        if (piece) {
          piece.x = clientX;
          piece.y = clientY;
          piece.targetX = clientX;
          piece.targetY = clientY;
        }
        return;
      }

      if (s.draggingCenter) {
        s.dragX = clientX;
        s.dragY = clientY;
        const dx = clientX - s.heroCenterX;
        const dy = clientY - s.heroCenterY;
        const dist = Math.hypot(dx, dy);

        if (dist > s.heroBaseR * 0.7 && Math.random() < 0.28) {
          s.splashes.push({
            x: clientX + (Math.random() - 0.5) * 20,
            y: clientY + (Math.random() - 0.5) * 20,
            vx: (Math.random() - 0.5) * 1.4,
            vy: (Math.random() - 0.5) * 1.4 - 0.4,
            r: 3 + Math.random() * 4,
            life: 0,
            maxLife: 0.65,
            col: hexToRgb(liveProps.current.heroRole.palette.jellyA),
          });
        }

        const activeCount = s.droplets.filter((d) => !d.merging).length;
        if (dist > s.heroBaseR + 62 && activeCount < 6) {
          s.draggingCenter = false;
          const angle = Math.atan2(dy, dx);
          const role = liveProps.current.heroRole;
          const slotIdx = activeCount;
          const slot = getClusterSlotOffset(
            slotIdx,
            window.innerWidth,
            window.innerHeight
          );
          const newId = `piece-${s.nextDropletSeq++}`;

          const childR =
            window.innerWidth >= 1024
              ? 72 + (slotIdx % 2) * 8
              : 50 + (slotIdx % 2) * 5;
          s.droplets.push({
            id: newId,
            role,
            x: clientX,
            y: clientY,
            targetX: s.heroCenterX + slot.dx,
            targetY: s.heroCenterY + slot.dy,
            vx: Math.cos(angle) * 4.2,
            vy: Math.sin(angle) * 4.2 - 1.2,
            r: childR,
            slotIdx,
            colorA: hexToRgb(role.palette.jellyA),
            colorB: hexToRgb(role.palette.jellyB),
            phase: Math.random() * Math.PI * 2,
          });

          s.heroRecoilVx = -Math.cos(angle) * 260;
          s.heroRecoilVy = -Math.sin(angle) * 180;
          s.heroSquash = 0.85;

          for (let i = 0; i < s.wobbleVel.length; i++) {
            const theta = (i / s.wobbleVel.length) * Math.PI * 2;
            s.wobbleVel[i] -= Math.cos(theta - angle) * 24;
          }

          onSelectDroplet(newId);
          emitDroplets();
          jellyAudio.playPop();
        }
      }
    },

    handlePointerUp() {
      const s = simRef.current;

      if (s.draggingDropletId) {
        const piece = s.droplets.find((d) => d.id === s.draggingDropletId);
        s.draggingDropletId = null;
        if (piece) {
          const distToCenter = Math.hypot(
            piece.x - s.heroCenterX,
            piece.y - s.heroCenterY
          );
          if (distToCenter < s.heroBaseR * 1.08) {
            piece.merging = true;
            if (liveProps.current.selectedDropletId === piece.id) {
              onSelectDroplet(null);
            }
            jellyAudio.playSwapChord();
          }
        }
      }

      if (s.draggingCenter) {
        s.draggingCenter = false;
        const releaseAngle = Math.atan2(
          s.dragY - s.heroCenterY,
          s.dragX - s.heroCenterX
        );
        s.heroRecoilVx = -Math.cos(releaseAngle) * 120;
        s.heroRecoilVy = -Math.sin(releaseAngle) * 90;
        for (let i = 0; i < s.wobbleVel.length; i++) {
          const theta = (i / s.wobbleVel.length) * Math.PI * 2;
          s.wobbleVel[i] -= Math.cos(theta - releaseAngle) * 16;
        }
      }
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const onGlobalPointerMove = (e: PointerEvent) => {
      simRef.current.pointerX = e.clientX;
      simRef.current.pointerY = e.clientY;
      simRef.current.pointerActive = true;
    };
    window.addEventListener("pointermove", onGlobalPointerMove, { passive: true });

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const t = now / 1000;

      const s = simRef.current;
      const p = liveProps.current;
      const refs = sectionsRef.current;
      const isDesktop = width >= 1024;
      const midY = height * 0.48;

      const rectOf = (el: HTMLElement | null) =>
        el ? el.getBoundingClientRect() : null;

      const rBe = rectOf(refs.be);
      const rWho = rectOf(refs.who);
      const rDay = rectOf(refs.day);
      const rTeam = rectOf(refs.team);
      const rBoss = rectOf(refs.boss);
      const rQuestions = rectOf(refs.questions);
      const rGet = rectOf(refs.get);

      let currentSec = "be";
      const candidates: [string, DOMRect | null][] = [
        ["be", rBe],
        ["who", rWho],
        ["day", rDay],
        ["team", rTeam],
        ["boss", rBoss],
        ["questions", rQuestions],
        ["get", rGet],
      ];
      for (const [id, r] of candidates) {
        if (r && r.top <= midY && r.bottom >= midY * 0.45) {
          currentSec = id;
        }
      }
      if (currentSec !== s.lastNavId) {
        s.lastNavId = currentSec;
        onActiveNavChange(currentSec);
      }

      // Continuous float progress through #day (0..3)
      let dayFloat = 0;
      let closestDayIdx = 0;
      let minDayDist = Infinity;
      const dayRowYs: number[] = [];
      refs.dayRows.forEach((row, idx) => {
        if (!row) return;
        const rr = row.getBoundingClientRect();
        const cy = rr.top + rr.height / 2;
        dayRowYs.push(cy);
        const dist = Math.abs(cy - height * 0.5);
        if (dist < minDayDist) {
          minDayDist = dist;
          closestDayIdx = idx;
        }
      });

      if (dayRowYs.length >= 2) {
        const y0 = dayRowYs[0];
        const yLast = dayRowYs[dayRowYs.length - 1];
        if (height * 0.5 <= y0) {
          dayFloat = 0;
        } else if (height * 0.5 >= yLast) {
          dayFloat = DAY_CHAPTERS.length - 1;
        } else {
          for (let i = 0; i < dayRowYs.length - 1; i++) {
            const a = dayRowYs[i];
            const b = dayRowYs[i + 1];
            if (height * 0.5 >= a && height * 0.5 <= b) {
              dayFloat = i + (height * 0.5 - a) / Math.max(b - a, 1);
              break;
            }
          }
        }
      }
      if (closestDayIdx !== s.lastDayIdx) {
        s.lastDayIdx = closestDayIdx;
        onActiveDayChange(closestDayIdx);
      }

      // Continuous mitosis scrub across #team
      let targetSplit = 0;
      if (rTeam) {
        const scrollable = Math.max(rTeam.height - height, 1);
        targetSplit = clamp(-rTeam.top / scrollable, 0.04, 0.98);
      }
      if (p.manualSplitOverride !== null) {
        targetSplit = p.manualSplitOverride;
      }
      const mStep = targetSplit < 0.3 ? 0 : targetSplit < 0.72 ? 1 : 2;
      if (mStep !== s.lastMitosisStep) {
        s.lastMitosisStep = mStep;
        onMitosisStepChange(mStep);
      }

      // Smooth hero morph & recoil springs (~0.62s turnaround morph cycle)
      s.heroMorphProgress = clamp(s.heroMorphProgress + dt * 1.6, 0, 1);
      s.heroSquash = Math.max(0, s.heroSquash - dt * 2.2);

      const recoilSpringX = -165 * s.heroRecoilX - 15 * s.heroRecoilVx;
      const recoilSpringY = -165 * s.heroRecoilY - 15 * s.heroRecoilVy;
      s.heroRecoilVx += recoilSpringX * dt;
      s.heroRecoilVy += recoilSpringY * dt;
      s.heroRecoilX += s.heroRecoilVx * dt;
      s.heroRecoilY += s.heroRecoilVy * dt;

      // Scroll targets
      let targetBg = hexToRgb(p.heroRole.palette.bg);
      let targetInk = hexToRgb(p.heroRole.palette.ink);
      let targetColA = hexToRgb(p.heroRole.palette.jellyA);
      let targetColB = hexToRgb(p.heroRole.palette.jellyB);
      let targetFluid = hexToRgb(p.heroRole.palette.spot);

      let targetX = 0.5;
      let targetY = 0.49;
      let targetScale = isDesktop ? 1.0 : 0.78;
      let targetOpacity = 1;
      let targetWhoOpacity = 0;
      let targetWhoSpread = 0;
      let targetFluidAlpha = 0.42;
      let targetFluidX = 0.5;
      let targetFluidY = 0.5;
      let targetFluidRx = 0.3;
      let targetFluidRy = 0.32;

      let activeIcon: RoleIconKey = s.prevHeroIcon;
      let morphToIcon: RoleIconKey | undefined = s.currHeroIcon;
      let morphBlend = s.heroMorphProgress;
      let bgWord = p.heroRole.shortWord;
      let lookDirection: "cursor" | "up" | "curious" = "cursor";
      let renderMitosis = false;
      let eyesSleepy = false;
      let eyesHappy = false;
      let tiltAngle = reducedMotion ? 0 : Math.sin(t * 1.1) * 0.03;

      // Snappy base motion that accelerates seamlessly during fast scrolling
      const curScrollY = window.scrollY;
      const dyScroll = Math.abs(curScrollY - s.lastScrollY);
      s.lastScrollY = curScrollY;
      const instScrollSpeed = dyScroll / Math.max(dt, 0.008);
      s.scrollSpeed = lerp(s.scrollSpeed, instScrollSpeed, clamp(dt * 14, 0, 1));
      const fastScrollRatio = clamp((s.scrollSpeed - 420) / 1200, 0, 1);
      const dynamicPosRate = lerp(8.5, 26.0, fastScrollRatio);
      const posDamp = reducedMotion ? 1 : 1 - Math.exp(-dynamicPosRate * dt);
      s.currDayFloat = lerp(s.currDayFloat, dayFloat, posDamp);

      if (currentSec === "be") {
        const leaveHero = smoothstep(
          rBe ? clamp((-rBe.top - height * 0.14) / (height * 0.62), 0, 1) : 0
        );
        const whoReveal = clamp(
          rWho ? (height * 0.88 - rWho.top) / (height * 0.64) : 0,
          0,
          1
        );
        const heroPal = p.heroRole.palette;
        const whoPal = p.carouselRole.palette;
        targetBg = lerpRgb(hexToRgb(heroPal.bg), hexToRgb(whoPal.bg), leaveHero);
        targetInk = lerpRgb(hexToRgb(heroPal.ink), hexToRgb(whoPal.ink), leaveHero);
        targetColA = lerpRgb(
          hexToRgb(heroPal.jellyA),
          hexToRgb(whoPal.jellyA),
          leaveHero
        );
        targetColB = lerpRgb(
          hexToRgb(heroPal.jellyB),
          hexToRgb(whoPal.jellyB),
          leaveHero
        );
        targetFluid = lerpRgb(
          hexToRgb(heroPal.spot),
          hexToRgb(whoPal.spot),
          leaveHero
        );
        targetX = 0.5;
        targetY = lerp(isDesktop ? 0.615 : 0.59, 0.46, smoothstep(whoReveal));
        targetScale = lerp(isDesktop ? 1.04 : 0.85, 0.96, smoothstep(whoReveal));
        targetOpacity = 1 - clamp(whoReveal / 0.28, 0, 1);
        targetWhoOpacity = clamp(whoReveal / 0.25, 0, 1);
        targetWhoSpread = whoReveal;
        // Keep #be -> #who clean without an early background puddle behind the fanning jellies
        targetFluidAlpha = 0;
        targetFluidRx = 0.28;
        targetFluidRy = 0.3;
      } else if (currentSec === "who") {
        const whoPal = p.carouselRole.palette;
        const whoReveal = clamp(
          rWho ? (height * 0.88 - rWho.top) / (height * 0.64) : 1,
          0,
          1
        );
        const gatherOut =
          1 -
          clamp(
            rWho ? (-rWho.top - height * 0.08) / (height * 0.36) : 0,
            0,
            1
          );
        const enterDay = smoothstep(
          rWho ? clamp((-rWho.top - height * 0.34) / (height * 0.44), 0, 1) : 0
        );
        const day0 = DAY_CHAPTERS[0].palette;
        targetBg = lerpRgb(hexToRgb(whoPal.bg), hexToRgb(day0.bg), enterDay);
        targetInk = lerpRgb(hexToRgb(whoPal.ink), hexToRgb(day0.ink), enterDay);
        targetColA = lerpRgb(
          hexToRgb(whoPal.jellyA),
          hexToRgb(day0.jellyA),
          enterDay
        );
        targetColB = lerpRgb(
          hexToRgb(whoPal.jellyB),
          hexToRgb(day0.jellyB),
          enterDay
        );
        targetFluid = lerpRgb(
          hexToRgb(whoPal.wall),
          hexToRgb(day0.wall),
          enterDay
        );
        // Distribute out of ONE jelly on entry, then gather/melt back into ONE before gliding into #day
        targetWhoSpread = whoReveal * gatherOut;
        targetWhoOpacity = 1 - smoothstep(clamp((enterDay - 0.1) / 0.72, 0, 1));
        targetOpacity = smoothstep(clamp(enterDay / 0.75, 0, 1));
        targetX = lerp(0.5, isDesktop ? 0.71 : 0.5, enterDay);
        targetY = lerp(0.46, isDesktop ? 0.54 : 0.78, enterDay);
        targetScale = lerp(0.96, isDesktop ? 1.12 : 0.76, enterDay);
        targetFluidAlpha = lerp(0, 0.84, enterDay);
        targetFluidX = lerp(0.5, isDesktop ? 0.66 : 0.5, enterDay);
        targetFluidRx = lerp(0.28, 0.44, enterDay);
        targetFluidRy = lerp(0.3, 0.54, enterDay);
        activeIcon = DAY_CHAPTERS[0].icon;
        morphToIcon = undefined;
        morphBlend = 0;
        bgWord = enterDay > 0.55 ? DAY_CHAPTERS[0].timeWord : "";
      } else if (currentSec === "day") {
        const smoothDay = s.currDayFloat;
        const idx0 = clamp(Math.floor(smoothDay), 0, DAY_CHAPTERS.length - 1);
        const idx1 = clamp(idx0 + 1, 0, DAY_CHAPTERS.length - 1);
        const frac = smoothstep(smoothDay - idx0);
        const ch0 = DAY_CHAPTERS[idx0];
        const ch1 = DAY_CHAPTERS[idx1];

        targetBg = lerpRgb(hexToRgb(ch0.palette.bg), hexToRgb(ch1.palette.bg), frac);
        targetInk = lerpRgb(
          hexToRgb(ch0.palette.ink),
          hexToRgb(ch1.palette.ink),
          frac
        );
        targetColA = lerpRgb(
          hexToRgb(ch0.palette.jellyA),
          hexToRgb(ch1.palette.jellyA),
          frac
        );
        targetColB = lerpRgb(
          hexToRgb(ch0.palette.jellyB),
          hexToRgb(ch1.palette.jellyB),
          frac
        );
        targetFluid = lerpRgb(
          hexToRgb(ch0.palette.wall),
          hexToRgb(ch1.palette.wall),
          frac
        );

        const x0 = ch0.align === "left" ? 0.71 : 0.29;
        const x1 = ch1.align === "left" ? 0.71 : 0.29;
        const arcLift = Math.sin(frac * Math.PI) * 0.05;
        targetX = isDesktop ? lerp(x0, x1, frac) : 0.5;
        targetY = isDesktop ? 0.54 - arcLift : 0.79;
        targetScale = isDesktop ? 1.12 - Math.sin(frac * Math.PI) * 0.08 : 0.68;
        targetOpacity = isDesktop ? 1 : 0.32;
        targetFluidX = isDesktop ? targetX - (targetX - 0.5) * 0.18 : 0.5;
        targetFluidY = isDesktop ? 0.52 : 0.75;
        targetFluidRx = isDesktop ? 0.39 : 0.48;
        targetFluidRy = isDesktop ? 0.54 : 0.42;
        targetFluidAlpha = 0.88;

        activeIcon = ch0.icon;
        morphToIcon = ch1.icon;
        morphBlend = frac;
        eyesSleepy = frac > 0.32 && frac < 0.68;

        const nearest = frac < 0.5 ? idx0 : idx1;
        bgWord = isDesktop ? DAY_CHAPTERS[nearest].timeWord : "";
        tiltAngle =
          (x1 - x0) * Math.sin(frac * Math.PI) * 0.36 +
          (reducedMotion ? 0 : Math.sin(t * 1.3) * 0.03);
      } else if (currentSec === "team") {
        renderMitosis = true;
        targetBg = hexToRgb(PALETTES.ice.bg);
        targetInk = hexToRgb(PALETTES.ice.ink);
        targetColA = hexToRgb("#0EA5E9");
        targetColB = hexToRgb("#2563EB");
        targetFluid = hexToRgb(PALETTES.ice.wall);
        targetX = isDesktop ? 0.67 : 0.5;
        targetY = isDesktop ? 0.54 : 0.66;
        targetScale = isDesktop ? 1.02 : 0.72;
        targetOpacity = 1;
        targetFluidX = isDesktop ? 0.67 : 0.5;
        targetFluidY = isDesktop ? 0.53 : 0.66;
        targetFluidRx = isDesktop ? 0.44 : 0.54;
        targetFluidRy = isDesktop ? 0.58 : 0.44;
        targetFluidAlpha = 0.92;
        bgWord = "";
      } else if (currentSec === "boss") {
        targetBg = hexToRgb(PALETTES.ice.bg);
        targetInk = hexToRgb(PALETTES.ice.ink);
        targetColA = hexToRgb("#9333EA");
        targetColB = hexToRgb("#6D28D9");
        targetFluid = hexToRgb("#E2D4FF");
        if (refs.bossCard && isDesktop) {
          const cr = refs.bossCard.getBoundingClientRect();
          targetX = (cr.left + cr.width * 0.5) / Math.max(width, 1);
          targetY = clamp((cr.bottom + 115) / Math.max(height, 1), 0.56, 0.8);
        } else {
          targetX = isDesktop ? 0.28 : 0.5;
          targetY = isDesktop ? 0.7 : 0.76;
        }
        targetScale = isDesktop ? 0.86 : 0.6;
        targetOpacity = isDesktop ? 1 : 0.4;
        targetFluidX = isDesktop ? 0.28 : 0.5;
        targetFluidY = 0.62;
        targetFluidRx = isDesktop ? 0.34 : 0.48;
        targetFluidRy = 0.48;
        targetFluidAlpha = 0.84;
        activeIcon = "crown";
        morphToIcon = undefined;
        morphBlend = 0;
        bgWord = "";
        lookDirection = "up";
        eyesHappy = p.bossApproved;
      } else if (currentSec === "questions") {
        targetBg = hexToRgb("#F3ECFF");
        targetInk = hexToRgb(PALETTES.lavender.ink);
        targetColA = hexToRgb("#F59E0B");
        targetColB = hexToRgb("#EA580C");
        targetFluid = hexToRgb("#E2D4FF");
        targetX = isDesktop ? 0.26 : 0.5;
        targetY = isDesktop ? 0.56 : 0.82;
        targetScale = isDesktop ? 0.94 : 0.56;
        targetOpacity = isDesktop ? 1 : 0.26;
        targetFluidX = isDesktop ? 0.26 : 0.5;
        targetFluidY = 0.56;
        targetFluidRx = 0.32;
        targetFluidRy = 0.42;
        targetFluidAlpha = 0.76;
        activeIcon = "crown";
        morphToIcon = undefined;
        morphBlend = 0;
        bgWord = isDesktop ? "hmm" : "";
        lookDirection = "curious";
      } else if (currentSec === "get") {
        // Bottom screen jelly does not change shape — keep one steady calm background color!
        targetBg = hexToRgb("#F3ECFF");
        targetInk = hexToRgb(PALETTES.lavender.ink);
        targetColA = hexToRgb("#FF3B8E");
        targetColB = hexToRgb("#E11D74");
        targetFluid = hexToRgb("#FFD4E6");
        if (refs.getSpot) {
          const gr = refs.getSpot.getBoundingClientRect();
          targetX = (gr.left + gr.width * 0.5) / Math.max(width, 1);
          targetY = (gr.top + gr.height * 0.55) / Math.max(height, 1);
          targetOpacity = clamp((gr.bottom - 110) / 130, 0, 1);
        } else {
          targetX = 0.5;
          targetY = isDesktop ? 0.52 : 0.48;
          targetOpacity = 1;
        }
        targetScale = isDesktop ? 0.62 : 0.5;
        targetFluidX = targetX;
        targetFluidY = targetY;
        targetFluidRx = 0.28;
        targetFluidRy = 0.32;
        targetFluidAlpha = 0.78;
        activeIcon = "crown";
        morphToIcon = undefined;
        morphBlend = 0;
        bgWord = "Cielora";
        eyesHappy = true;
      }

      const applyFlow = currentSec !== "get";
      const deltaFlowX = applyFlow ? (targetX - s.currX) * width : 0;
      const deltaFlowY = applyFlow ? (targetY - s.currY) * height : 0;
      const flowStretchAmt = reducedMotion
        ? 0
        : clamp(Math.hypot(deltaFlowX, deltaFlowY) * 0.0012, 0, 0.13);
      const flowScaleY =
        1 +
        flowStretchAmt *
          (Math.abs(deltaFlowY) >= Math.abs(deltaFlowX) ? 1 : -0.35);
      const flowScaleX = 1 / Math.sqrt(flowScaleY);
      const flowTilt = reducedMotion
        ? 0
        : clamp(deltaFlowX * 0.0015, -0.18, 0.18);

      const damp = reducedMotion ? 1 : posDamp;
      const colorDamp = reducedMotion ? 1 : 1 - Math.exp(-6.5 * dt);

      // Hold outer page background while wave expands smoothly outward from jelly center
      const waveIsActive =
        s.colorWaveProgress < 1 &&
        (currentSec === "be" || currentSec === "who");
      const effectiveTargetBg = waveIsActive
        ? lerpRgb(
            s.colorWaveFrom,
            targetBg,
            clamp((s.colorWaveProgress - 0.7) / 0.3, 0, 1)
          )
        : targetBg;

      s.currBg = waveIsActive
        ? effectiveTargetBg
        : lerpRgb(s.currBg, effectiveTargetBg, colorDamp);
      s.currInk = lerpRgb(s.currInk, targetInk, colorDamp);
      s.currColA = lerpRgb(s.currColA, targetColA, colorDamp);
      s.currColB = lerpRgb(s.currColB, targetColB, colorDamp);
      s.currFluid = lerpRgb(s.currFluid, targetFluid, colorDamp);

      s.currX = lerp(s.currX, targetX, damp);
      s.currY = lerp(s.currY, targetY, damp);
      const spreadDamp = reducedMotion ? 1 : 1 - Math.exp(-16.0 * dt);
      s.currScale = lerp(s.currScale, targetScale, damp);
      s.currOpacity = lerp(s.currOpacity, targetOpacity, damp);
      s.currWhoOpacity = lerp(s.currWhoOpacity, targetWhoOpacity, damp);
      s.currWhoSpread = lerp(s.currWhoSpread, targetWhoSpread, spreadDamp);
      s.currCarouselFloat = lerp(s.currCarouselFloat, s.prevCarouselTarget, damp);
      s.currSplit = lerp(s.currSplit, targetSplit, damp);
      s.currFluidAlpha = lerp(s.currFluidAlpha, targetFluidAlpha, colorDamp);
      s.currFluidX = lerp(s.currFluidX, targetFluidX, damp);
      s.currFluidY = lerp(s.currFluidY, targetFluidY, damp);
      s.currFluidRx = lerp(s.currFluidRx, targetFluidRx, damp);
      s.currFluidRy = lerp(s.currFluidRy, targetFluidRy, damp);
      s.blinkTimer = (s.blinkTimer + dt) % 4.0;

      if (refs.root) {
        refs.root.style.backgroundColor = rgbCss(s.currBg);
        refs.root.style.color = rgbCss(s.currInk);
      }

      const n = s.wobbleDisp.length;
      for (let i = 0; i < n; i++) {
        const left = s.wobbleDisp[(i - 1 + n) % n];
        const right = s.wobbleDisp[(i + 1) % n];
        const force =
          -155 * s.wobbleDisp[i] +
          42 * (left + right - 2 * s.wobbleDisp[i]) -
          7.2 * s.wobbleVel[i];
        s.wobbleVel[i] += force * dt;
        s.wobbleDisp[i] += s.wobbleVel[i] * dt;
      }

      ctx.clearRect(0, 0, width, height);

      // Progressive wavy sinusoidal wavelength color transition starting from the jelly center!
      if (
        s.colorWaveProgress < 1 &&
        (currentSec === "be" || currentSec === "who")
      ) {
        s.colorWaveProgress = clamp(s.colorWaveProgress + dt * 0.88, 0, 1);
        const wEase = smoothstep(s.colorWaveProgress);
        const wx = s.colorWaveX * width;
        const wy = s.colorWaveY * height;
        const maxRad = Math.hypot(width, height) * 1.18;
        const baseRad = Math.max(56, 70 + wEase * maxRad);
        const waveAmp = Math.sin(wEase * Math.PI) * Math.min(44, width * 0.042);

        const count = 52;
        const wavePts: { x: number; y: number }[] = [];
        for (let i = 0; i < count; i++) {
          const theta = (i / count) * Math.PI * 2;
          const ripple =
            Math.sin(theta * 8 + t * 5.2 - wEase * 5.0) * waveAmp +
            Math.cos(theta * 12 - t * 3.6) * (waveAmp * 0.42);
          const rr = Math.max(24, baseRad + ripple);
          wavePts.push({
            x: wx + Math.cos(theta) * rr,
            y: wy + Math.sin(theta) * rr,
          });
        }

        ctx.save();
        ctx.beginPath();
        const firstMidX = (wavePts[count - 1].x + wavePts[0].x) * 0.5;
        const firstMidY = (wavePts[count - 1].y + wavePts[0].y) * 0.5;
        ctx.moveTo(firstMidX, firstMidY);
        for (let i = 0; i < count; i++) {
          const next = wavePts[(i + 1) % count];
          const midX = (wavePts[i].x + next.x) * 0.5;
          const midY = (wavePts[i].y + next.y) * 0.5;
          ctx.quadraticCurveTo(wavePts[i].x, wavePts[i].y, midX, midY);
        }
        ctx.closePath();

        // Outer soft luminous wavelength feather rim + inner solid new color fill
        ctx.strokeStyle = `rgba(${s.colorWaveSpot[0]}, ${s.colorWaveSpot[1]}, ${s.colorWaveSpot[2]}, ${
          0.45 * (1 - wEase * 0.35)
        })`;
        ctx.lineWidth = 42;
        ctx.stroke();

        ctx.fillStyle = rgbCss(s.colorWaveTo);
        ctx.fill();

        ctx.strokeStyle = `rgba(255, 255, 255, ${0.26 * (1 - wEase * 0.4)})`;
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.restore();
      } else {
        s.colorWaveProgress = 1;
      }

      // No surrounding puddle aura while scrolling — clean pure solid background everywhere!

      const cx = width * s.currX + (currentSec === "be" ? s.heroRecoilX : 0);
      const cy = height * s.currY + (currentSec === "be" ? s.heroRecoilY : 0);
      const baseR =
        Math.min(width * 0.2, height * 0.195, 148) * s.currScale;

      if (currentSec === "be") {
        s.heroCenterX = cx;
        s.heroCenterY = cy;
        s.heroBaseR = baseR;
      }

      // Render splash particles
      const nextSplashes: MicroSplash[] = [];
      for (const sp of s.splashes) {
        sp.life += dt;
        if (sp.life < sp.maxLife) {
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.vx *= 0.94;
          sp.vy *= 0.94;
          const a = (1 - sp.life / sp.maxLife) * Math.max(s.currOpacity, 0.25);
          drawSculptedJelly(ctx, sp.x, sp.y, sp.r * (1 - sp.life * 0.35), {
            icon: "crown",
            colA: sp.col,
            colB: sp.col,
            t,
            showEyes: false,
            showDroplets: false,
            opacity: a,
            reducedMotion,
          });
          nextSplashes.push(sp);
        }
      }
      s.splashes = nextSplashes;

      // Render 5-Slot 3D Sculpted Wet-Glass Carousel Arc directly in Canvas (#who)
      // On scroll into #who, side jellies distribute out of ONE central jelly along stretchy goo bridges,
      // and gather back into ONE central jelly when scrolling out toward #day.
      if (s.currWhoOpacity > 0.03) {
        const len = CIALORA_ROLES.length;
        const arcCenterX = width * 0.5;
        const arcCenterY = height * 0.46;
        const slotSpacing = clamp(width * 0.175, 130, 220);
        const centerR = clamp(Math.min(width * 0.11, height * 0.14), 68, 102);
        const fan = clamp(s.currWhoSpread, 0, 1);

        const slotsToDraw: {
          role: CialoraRole;
          delta: number;
          abs: number;
          sx: number;
          sy: number;
          radius: number;
        }[] = [];

        const slotMetaByIdx = new Map<
          number,
          { sx: number; sy: number; localFan: number; abs: number; alpha: number }
        >();

        for (let i = 0; i < len; i++) {
          let delta = i - s.currCarouselFloat;
          while (delta > len / 2) delta -= len;
          while (delta < -len / 2) delta += len;
          const abs = Math.abs(delta);
          if (abs <= 2.45) {
            const targetSx = arcCenterX + delta * slotSpacing;
            const targetSy = arcCenterY + abs * abs * 14;
            const slotStart = abs > 1.2 ? 0.14 : 0.0;
            const localFan = smoothstep(
              clamp((fan - slotStart) / (1 - slotStart), 0, 1)
            );
            const sx = lerp(arcCenterX, targetSx, localFan);
            const sy = lerp(arcCenterY, targetSy, localFan);
            const arcScale = lerp(1.06, 0.5, clamp(abs / 2, 0, 1));
            const radius =
              centerR * (abs < 0.25 ? arcScale : lerp(0.42, arcScale, localFan));
            const fadeOutside = clamp(
              1 - Math.max(0, abs - 1) * 0.48,
              0.34,
              1
            );
            const alpha =
              s.currWhoOpacity *
              (abs < 0.45
                ? 1
                : lerp(0, fadeOutside, smoothstep(clamp(fan / 0.28, 0, 1))));
            slotMetaByIdx.set(i, { sx, sy, localFan, abs, alpha });
            slotsToDraw.push({
              role: CIALORA_ROLES[i],
              delta,
              abs,
              sx,
              sy,
              radius,
            });
          }
        }

        // Synchronize #who DOM pill texts with canvas jellies so texts also distribute & merge back into ONE on scroll!
        if (refs.whoItems && refs.whoItems.length > 0) {
          for (let i = 0; i < len; i++) {
            const el = refs.whoItems[i];
            if (!el) continue;
            const meta = slotMetaByIdx.get(i);
            if (!meta) {
              el.style.opacity = "0";
              el.style.pointerEvents = "none";
              continue;
            }
            const dx = meta.sx - arcCenterX;
            const dy = meta.sy - arcCenterY;
            const labelScale =
              meta.abs < 0.35 ? 1 : lerp(0.55, 1, meta.localFan);
            const labelAlpha =
              meta.abs < 0.35
                ? s.currWhoOpacity
                : s.currWhoOpacity *
                  smoothstep(clamp((fan - 0.14) / 0.48, 0, 1));
            el.style.transform = `translate3d(calc(-50% + ${dx.toFixed(1)}px), ${dy.toFixed(1)}px, 0) scale(${labelScale.toFixed(3)})`;
            el.style.opacity = clamp(labelAlpha, 0, 1).toFixed(3);
            el.style.pointerEvents =
              labelAlpha > 0.25 && fan > 0.45 ? "auto" : "none";
          }
        }
        if (refs.whoCopy) {
          const copyAlpha =
            s.currWhoOpacity * smoothstep(clamp((fan - 0.42) / 0.52, 0, 1));
          refs.whoCopy.style.opacity = clamp(copyAlpha, 0, 1).toFixed(3);
          refs.whoCopy.style.transform = `translate3d(0, ${((1 - fan) * 14).toFixed(1)}px, 0)`;
        }

        if (fan > 0.04 && fan < 0.92) {
          const bridgeAlpha =
            Math.sin(clamp((fan - 0.04) / 0.88, 0, 1) * Math.PI) *
            0.9 *
            s.currWhoOpacity;
          for (const item of slotsToDraw) {
            if (item.abs >= 0.45) {
              drawGooBridge(
                ctx,
                arcCenterX,
                arcCenterY,
                centerR * 0.96,
                item.sx,
                item.sy,
                item.radius,
                hexToRgb(item.role.palette.jellyA),
                bridgeAlpha
              );
            }
          }
        }

        // Draw back-to-front so center item sits cleanly in front
        slotsToDraw.sort((a, b) => b.abs - a.abs);

        for (const item of slotsToDraw) {
          const fadeOutside = clamp(
            1 - Math.max(0, item.abs - 1) * 0.48,
            0.34,
            1
          );
          const alpha =
            s.currWhoOpacity *
            (item.abs < 0.45
              ? 1
              : lerp(0, fadeOutside, smoothstep(clamp(fan / 0.28, 0, 1))));

          if (alpha <= 0.02) continue;

          drawSculptedJelly(ctx, item.sx, item.sy, item.radius, {
            icon: item.role.icon,
            colA: hexToRgb(item.role.palette.jellyA),
            colB: hexToRgb(item.role.palette.jellyB),
            t: t + item.delta * 0.7,
            showEyes: item.abs < 1.2,
            lookX: s.pointerActive ? (s.pointerX - item.sx) * 0.04 : 0,
            lookY: -item.radius * 0.16,
            isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
            tiltAngle: item.delta * 0.06 * fan,
            opacity: alpha,
            showDroplets: item.abs < 0.6 && fan > 0.45,
            reducedMotion,
          });
        }
      } else {
        if (refs.whoItems && refs.whoItems.length > 0) {
          for (let i = 0; i < refs.whoItems.length; i++) {
            const el = refs.whoItems[i];
            if (!el) continue;
            el.style.opacity = "0";
            el.style.pointerEvents = "none";
          }
        }
        if (refs.whoCopy) {
          refs.whoCopy.style.opacity = "0";
        }
      }

      // Draw MUCH BIGGER giant blurred display text BEHIND single jelly
      const wordLen = Math.max(bgWord.length, 2);
      const maxFitByWidth = (width * 0.9) / (wordLen * 0.62);
      const fontSize = clamp(Math.min(maxFitByWidth, height * 0.36), 68, 240);
      if (bgWord && s.currOpacity > 0.08 && !renderMitosis) {
        ctx.save();
        ctx.globalAlpha = s.currOpacity;
        ctx.font = `900 ${fontSize}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
        ctx.lineWidth = Math.max(6, fontSize * 0.075);
        ctx.lineJoin = "round";
        ctx.strokeText(bgWord, cx, cy);
        ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
        ctx.fillText(bgWord, cx, cy);
        ctx.restore();
      }

      // Render Mitosis Split Sequence (#team) OR Single Sculpted Jelly
      if (renderMitosis) {
        const sp = s.currSplit;
        const spread = sp <= 0.5 ? sp * 2 : (1 - sp) * 2;
        const smoothSpread = spread * spread * (3 - 2 * spread);

        const coreBaseR = Math.min(width * 0.142, height * 0.19, 118);
        const coreScale = 1 - smoothSpread * 0.34;
        const coreR = coreBaseR * coreScale;

        // Wide generous spacing matching Jellico's mitosis spread!
        const orbitDistX = isDesktop
          ? clamp(width * 0.215, 200, 265)
          : clamp(width * 0.31, 110, 165);
        const orbitDistY = isDesktop
          ? clamp(height * 0.24, 155, 198)
          : clamp(height * 0.21, 98, 148);

        const specialistCorners = [
          { dx: -0.92, dy: -0.86 }, // Top-left: Viral Reels
          { dx: 0.92, dy: -0.86 },  // Top-right: Promotion
          { dx: -0.92, dy: 0.86 },  // Bottom-left: Automation
          { dx: 0.92, dy: 0.86 },   // Bottom-right: Ads & Messaging
        ];

        // Initial prompt thought bubble floating cleanly above the core jelly!
        if (smoothSpread < 0.28 && sp < 0.45 && isDesktop) {
          const promptAlpha = clamp(1 - smoothSpread / 0.25, 0, 1);
          const bx = cx;
          const by = cy - coreR * 1.65;
          const msg = "Launch our promo across viral reels, ads & WhatsApp.";

          ctx.save();
          ctx.globalAlpha = promptAlpha;
          // 2 dark thought dots
          ctx.fillStyle = rgbCss(hexToRgb(PALETTES.ice.darkPill));
          ctx.beginPath();
          ctx.arc(bx + 10, cy - coreR * 1.18, 4.5, 0, Math.PI * 2);
          ctx.arc(bx + 18, cy - coreR * 1.32, 7.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = "800 13.5px Figtree, system-ui, sans-serif";
          const tw = ctx.measureText(msg).width;
          const bw = tw + 44;
          const bh = 44;
          const grad = ctx.createLinearGradient(0, by - bh / 2, 0, by + bh / 2);
          grad.addColorStop(0, PALETTES.ice.darkPillEdge);
          grad.addColorStop(1, PALETTES.ice.darkPill);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(bx - bw / 2, by - bh / 2, bw, bh, bh / 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.28)";
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(msg, bx, by);
          ctx.restore();
        }

        if (smoothSpread > 0.04) {
          MITOSIS_SPECIALISTS.forEach((spec, idx) => {
            const corner = specialistCorners[idx];
            const driftX = Math.sin(t * 0.9 + idx * 1.3) * 6;
            const driftY = Math.cos(t * 1.05 + idx * 1.1) * 6;
            const sx =
              cx + corner.dx * orbitDistX * smoothSpread + driftX * smoothSpread;
            const sy =
              cy + corner.dy * orbitDistY * smoothSpread + driftY * smoothSpread;
            const sr = coreBaseR * (0.55 + smoothSpread * 0.11);
            const scA = hexToRgb(spec.colorA);
            const scB = hexToRgb(spec.colorB);

            if (smoothSpread < 0.54) {
              const bridgeAlpha = clamp(1 - (smoothSpread - 0.24) / 0.3, 0, 1) * 0.88;
              drawGooBridge(ctx, cx, cy, coreR, sx, sy, sr, scA, bridgeAlpha);
            }
            drawSculptedJelly(ctx, sx, sy, sr, {
              icon: spec.icon,
              colA: scA,
              colB: scB,
              t: t + idx * 1.1,
              showEyes: true,
              isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
              showDroplets: false,
              reducedMotion,
            });

            if (smoothSpread > 0.38) {
              ctx.save();
              ctx.globalAlpha = clamp((smoothSpread - 0.38) / 0.28, 0, 1);
              ctx.font = "800 13.5px Figtree, system-ui, sans-serif";
              ctx.fillStyle = rgbCss(s.currInk);
              ctx.textAlign = "center";
              ctx.fillText(spec.label, sx, sy + sr + 22);
              ctx.font = "600 11.5px Figtree, system-ui, sans-serif";
              ctx.globalAlpha *= 0.84;
              ctx.fillText(spec.role, sx, sy + sr + 38);
              ctx.restore();
            }
          });
        }

        const isDoneMerged = sp > 0.82;
        drawSculptedJelly(ctx, cx, cy, coreR, {
          icon: "crown",
          colA: s.currColA,
          colB: s.currColB,
          t,
          wobbleDisp: s.wobbleDisp,
          eyesSleepy: false,
          eyesHappy: isDoneMerged,
          isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
          reducedMotion,
        });

        // Happy merged thought bubble
        if (isDoneMerged && isDesktop) {
          const popAlpha = clamp((sp - 0.82) / 0.14, 0, 1);
          const bx = cx;
          const by = cy - coreR * 1.65;
          const msg = "Done! Your omnichannel campaign is live.";

          ctx.save();
          ctx.globalAlpha = popAlpha;
          ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
          ctx.beginPath();
          ctx.arc(bx + 12, cy - coreR * 1.15, 5, 0, Math.PI * 2);
          ctx.arc(bx + 20, cy - coreR * 1.32, 8, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = "800 14px Figtree, system-ui, sans-serif";
          const tw = ctx.measureText(msg).width;
          const bw = tw + 42;
          const bh = 44;

          ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
          ctx.strokeStyle = "rgba(14, 165, 233, 0.32)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(bx - bw / 2, by - bh / 2, bw, bh, bh / 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = rgbCss(s.currInk);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(msg, bx, by);
          ctx.restore();
        }
      } else if (s.currOpacity > 0.02) {
        if (currentSec === "be" || s.droplets.some((d) => d.merging)) {
          let mergedAny = false;
          const surviving: Droplet[] = [];
          s.droplets.forEach((d, idx) => {
            const isBeingDragged = s.draggingDropletId === d.id;
            const isSelected = p.selectedDropletId === d.id;

            if (d.merging) {
              drawGooBridge(ctx, cx, cy, baseR, d.x, d.y, d.r, d.colorA, 0.72);
              d.x = lerp(d.x, cx, 0.19);
              d.y = lerp(d.y, cy, 0.19);
              d.r = lerp(d.r, 6, 0.17);
              if (Math.hypot(d.x - cx, d.y - cy) < 20) {
                mergedAny = true;
                return;
              }
            } else if (!isBeingDragged) {
              const slot = getClusterSlotOffset(d.slotIdx, width, height);
              const goalX = clamp(cx + slot.dx, d.r + 48, width - d.r - 48);
              const goalY = clamp(cy + slot.dy, 235 + d.r, height - 165);

              d.vx += (goalX - d.x) * 0.045;
              d.vy += (goalY - d.y) * 0.045;

              // Repel pulled child jelly if too close to center Hero jelly
              const hdx = d.x - cx;
              const hdy = d.y - cy;
              const hDist = Math.hypot(hdx, hdy);
              const minCenterDist = baseR + d.r + 44;
              if (hDist < minCenterDist && hDist > 1) {
                const push = (minCenterDist - hDist) * 0.06;
                d.vx += (hdx / hDist) * push;
                d.vy += (hdy / hDist) * push;
              }

              // 2D separation accounting for child jelly + its bottom pill label so zero labels touch!
              s.droplets.forEach((other) => {
                if (other.id === d.id || other.merging) return;
                const sdx = d.x - other.x;
                const sdy = d.y - other.y;
                const minGapX = 185;
                const minGapY = d.r + other.r + 62;
                if (Math.abs(sdx) < minGapX && Math.abs(sdy) < minGapY) {
                  const sDist = Math.hypot(sdx, sdy) || 1;
                  d.vx += (sdx / sDist) * 2.2;
                  d.vy += (sdy >= 0 ? 1 : -1) * 2.6;
                }
              });

              if (s.pointerActive) {
                const mdx = d.x - s.pointerX;
                const mdy = d.y - s.pointerY;
                const md = Math.hypot(mdx, mdy);
                if (md < d.r + 36 && md > 1) {
                  d.vx += (mdx / md) * 0.45;
                  d.vy += (mdy / md) * 0.45;
                }
              }

              d.vx *= 0.84;
              d.vy *= 0.84;
              d.x += d.vx + Math.cos(t * 1.4 + d.phase) * 0.22;
              d.y += d.vy + Math.sin(t * 1.9 + d.phase) * 0.32;
            } else if (Math.hypot(d.x - cx, d.y - cy) < baseR * 1.65) {
              drawGooBridge(ctx, cx, cy, baseR, d.x, d.y, d.r, d.colorA, 0.65);
            }

            if (isSelected && !d.merging) {
              ctx.save();
              ctx.globalAlpha = s.currOpacity * 0.8;
              ctx.strokeStyle = "#FFFFFF";
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(d.x, d.y, d.r + 7, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            drawSculptedJelly(ctx, d.x, d.y, isSelected ? d.r * 1.08 : d.r, {
              icon: d.role.icon,
              colA: d.colorA,
              colB: d.colorB,
              t: t + idx,
              showEyes: true,
              opacity: s.currOpacity,
              showDroplets: false,
              reducedMotion,
            });

            if (!d.merging) {
              // 3D Wet-Glass Jelly Pill with Bagel Fat One typography matching child jelly colors!
              ctx.save();
              ctx.globalAlpha = s.currOpacity;
              ctx.font = `400 13.5px "Bagel Fat One", ui-rounded, Figtree, system-ui, sans-serif`;
              const labelText = d.role.name;
              const tw = ctx.measureText(labelText).width;
              const pw = tw + 28;
              const ph = 28;
              const px = d.x - pw / 2;
              const py = d.y + d.r + 12;

              // Subtle ground shadow under pill
              ctx.fillStyle = `rgba(${d.colorB[0]}, ${d.colorB[1]}, ${d.colorB[2]}, 0.28)`;
              ctx.beginPath();
              ctx.roundRect(px, py + 3, pw, ph, ph / 2);
              ctx.fill();

              // Vertical wet-glass gradient pill body
              const pGrad = ctx.createLinearGradient(0, py, 0, py + ph);
              pGrad.addColorStop(
                0,
                `rgba(${Math.min(255, d.colorA[0] + 35)}, ${Math.min(255, d.colorA[1] + 35)}, ${Math.min(255, d.colorA[2] + 35)}, 0.92)`
              );
              pGrad.addColorStop(
                1,
                `rgba(${d.colorB[0]}, ${d.colorB[1]}, ${d.colorB[2]}, 0.96)`
              );
              ctx.fillStyle = pGrad;
              ctx.beginPath();
              ctx.roundRect(px, py, pw, ph, ph / 2);
              ctx.fill();

              // Outer white rim
              ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
              ctx.lineWidth = 1.6;
              ctx.stroke();

              // Top glossy wet highlight dash inside pill
              ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
              ctx.lineWidth = 2.2;
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(px + 10, py + 5.5);
              ctx.lineTo(px + Math.min(pw - 14, pw * 0.48), py + 5.5);
              ctx.stroke();

              ctx.fillStyle = "#FFFFFF";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(labelText, d.x, py + ph / 2 + 1);
              ctx.restore();
            }

            surviving.push(d);
          });

          if (mergedAny || surviving.length !== s.droplets.length) {
            s.droplets = surviving;
            if (mergedAny) {
              s.heroSquash = 0.9;
              for (let i = 0; i < s.wobbleVel.length; i++) {
                s.wobbleVel[i] += (i % 2 === 0 ? 1 : -1) * 14;
              }
            }
            emitDroplets();
          }
        }

        let dragPull: { dx: number; dy: number; strength: number } | undefined;
        if (s.draggingCenter && currentSec === "be") {
          const dx = s.dragX - cx;
          const dy = s.dragY - cy;
          const dist = Math.hypot(dx, dy);
          dragPull = {
            dx,
            dy,
            strength: Math.min(86, Math.max(0, dist - baseR * 0.35) * 0.68),
          };
          drawGooBridge(ctx, cx, cy, baseR, s.dragX, s.dragY, 20, s.currColA, 0.88);
        }

        let lookX = 0;
        let lookY = -baseR * 0.16;
        if (lookDirection === "up") {
          lookY = -baseR * 0.36;
        } else if (lookDirection === "curious") {
          lookX = baseR * 0.12 + (p.openFaqIdx % 2 === 0 ? 0.02 : -0.02) * baseR;
          lookY = -baseR * 0.22;
        } else if (s.pointerActive) {
          lookX = (s.pointerX - cx) * 0.04;
          lookY = -baseR * 0.16 + (s.pointerY - cy) * 0.025;
        }

        const squashX = 1 + Math.sin(s.heroSquash * Math.PI) * 0.14;
        const squashY = 1 - Math.sin(s.heroSquash * Math.PI) * 0.11;

        drawSculptedJelly(ctx, cx, cy, baseR, {
          icon: activeIcon,
          morphToIcon,
          morphBlend,
          colA: s.currColA,
          colB: s.currColB,
          t,
          wobbleDisp: s.wobbleDisp,
          dragPull,
          refractedWord: bgWord,
          wordCenterX: cx,
          wordCenterY: cy,
          wordFontSize: fontSize,
          showEyes: true,
          lookX,
          lookY,
          isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
          eyesSleepy,
          eyesHappy,
          tiltAngle: tiltAngle + flowTilt,
          scaleX: (currentSec === "be" ? squashX : 1) * flowScaleX,
          scaleY: (currentSec === "be" ? squashY : 1) * flowScaleY,
          opacity: s.currOpacity,
          morphSpin: currentSec === "be",
          reducedMotion,
        });
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onGlobalPointerMove);
    };
  }, [
    onActiveDayChange,
    onActiveNavChange,
    onDropletsChange,
    onMitosisStepChange,
    onSelectDroplet,
    sectionsRef,
  ]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] h-screen w-screen"
    />
  );
});
