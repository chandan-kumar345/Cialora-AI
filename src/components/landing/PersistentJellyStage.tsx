"use client";

import React, { useEffect, useImperativeHandle, useRef } from "react";
import {
  CIALORA_ROLES,
  CialoraRole,
  DAY_CHAPTERS,
  MITOSIS_SPECIALISTS,
  PALETTES,
  RoleIconKey,
  RolePalette,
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
import {
  drawJellyEyes2D,
  getShapeEyeAnchor,
  JellyShapeId,
  lerpEyeAnchor,
  roleIconToShapeId,
  WebGLJellyEngine,
} from "./jellyWebGLRenderer";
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
  mergeAll: () => void;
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
  onWavePaletteArrive?: (palette: RolePalette) => void;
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

function easeOutCubic(x: number): number {
  const c = clamp(x, 0, 1);
  const inv = 1 - c;
  return 1 - inv * inv * inv;
}

function easeInOutCubic(x: number): number {
  const c = clamp(x, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function drawSplashBubble2D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  col: RgbTuple,
  alpha: number
) {
  if (r <= 0.6 || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  const g = ctx.createRadialGradient(
    x - r * 0.3,
    y - r * 0.32,
    r * 0.08,
    x,
    y,
    r
  );
  g.addColorStop(0, "rgba(255, 255, 255, 0.92)");
  g.addColorStop(0.45, `rgb(${col[0]}, ${col[1]}, ${col[2]})`);
  g.addColorStop(
    1,
    `rgb(${Math.max(0, col[0] - 48)}, ${Math.max(0, col[1] - 48)}, ${Math.max(0, col[2] - 48)})`
  );
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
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
    onWavePaletteArrive,
  },
  ref
) {
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);

  const liveProps = useRef({
    heroRole,
    carouselRole,
    carouselIdx,
    manualSplitOverride,
    morphSignal,
    bossApproved,
    openFaqIdx,
    selectedDropletId,
  });
  liveProps.current = {
    heroRole,
    carouselRole,
    carouselIdx,
    manualSplitOverride,
    morphSignal,
    bossApproved,
    openFaqIdx,
    selectedDropletId,
  };

  const onWavePaletteArriveRef = useRef(onWavePaletteArrive);
  onWavePaletteArriveRef.current = onWavePaletteArrive;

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
    carouselVel: 0,
    prevCarouselTarget: carouselIdx,
    lastWhoCarouselIdx: carouselIdx,
    currDayFloat: 0,
    currSplit: 0,
    lastScrollY: 0,
    scrollSpeed: 0,
    prevCurrX: 0.5,
    prevCurrY: 0.5,
    smoothVelX: 0,
    smoothVelY: 0,
    colorWaveProgress: 1,
    colorWaveFrom: hexToRgb(heroRole.palette.bg),
    colorWaveTo: hexToRgb(heroRole.palette.bg),
    colorWaveSpot: hexToRgb(heroRole.palette.spot),
    colorWaveX: 0.5,
    colorWaveY: 0.56,
    pendingHeaderPal: null as RolePalette | null,
    headerWaveFired: true,
    prevHeroWord: heroRole.shortWord,
    targetHeroWord: heroRole.shortWord,
    lastRenderedHeroWord: heroRole.shortWord,
    heroWordRevealProgress: 1,
    secBgWord: heroRole.shortWord,
    secBgWordAlpha: 1,
    activeHeroPalette: heroRole.palette,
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
    heroMorphSpeed: 2.15,
    squashDisp: 0,
    squashVel: 0,
    secMorphFrom: roleIconToShapeId(heroRole.icon),
    secMorphTo: roleIconToShapeId(heroRole.icon),
    secMorphProgress: 1,
    lastNonHeroShape: roleIconToShapeId(heroRole.icon),
    bossCheckMorph: bossApproved ? 1 : 0,
    heroRecoilX: 0,
    heroRecoilY: 0,
    heroRecoilVx: 0,
    heroRecoilVy: 0,
    blinkTimer: 0,
    lastNavId: "be",
    lastDayIdx: 0,
    lastMitosisStep: 0,
    lastMorphSignal: morphSignal,
    lastCarouselIdx: carouselIdx,
    lastMergeSignal: mergeSignal,
    lastRootBg: "",
    lastRootInk: "",
    whoItemsHidden: false,
    lastWhoCopyAlpha: -1,
    heroCenterX: 400,
    heroCenterY: 340,
    heroBaseR: 120,
    nextDropletSeq: 1,
  });

  // Smooth shortest-path circular tracking for carousel animation (wave trigger runs atomically in frame())
  useEffect(() => {
    const s = simRef.current;
    const len = CIALORA_ROLES.length;
    const targetContinuous =
      Math.round((s.currCarouselFloat - carouselIdx) / len) * len + carouselIdx;
    s.prevCarouselTarget = targetContinuous;
  }, [carouselIdx]);

  const emitDroplets = () => {
    const active = simRef.current.droplets
      .filter((d) => !d.merging)
      .map((d) => ({ id: d.id, role: d.role }));
    onDropletsChange(active);
  };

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
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2 + Math.random() * 0.6;
        simRef.current.splashes.push({
          x: target.x,
          y: target.y,
          vx: Math.cos(ang) * (2.6 + Math.random() * 1.4),
          vy: Math.sin(ang) * (2.6 + Math.random() * 1.4),
          r: 3.5 + Math.random() * 3,
          life: 0,
          maxLife: 0.42,
          col,
        });
      }
      emitDroplets();
    },

    selectDroplet(dropletId: string | null) {
      onSelectDroplet(dropletId);
    },

    mergeAll() {
      const s = simRef.current;
      let anyActive = false;
      s.droplets.forEach((d) => {
        if (!d.merging) {
          d.merging = true;
          anyActive = true;
        }
      });
      onSelectDroplet(null);
      if (anyActive) {
        jellyAudio.playSwapChord();
      }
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
        s.squashVel += 2.6;
        for (let i = 0; i < s.wobbleVel.length; i++) {
          const theta = (i / s.wobbleVel.length) * Math.PI * 2;
          s.wobbleVel[i] += Math.cos(theta - hitAngle) * 22;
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

        if (dist > s.heroBaseR * 0.7 && Math.random() < 0.34) {
          s.splashes.push({
            x: clientX + (Math.random() - 0.5) * 20,
            y: clientY + (Math.random() - 0.5) * 20,
            vx: (Math.random() - 0.5) * 1.9,
            vy: (Math.random() - 0.5) * 1.9 - 0.6,
            r: 3 + Math.random() * 4,
            life: 0,
            maxLife: 0.42,
            col: hexToRgb(liveProps.current.heroRole.palette.jellyA),
          });
        }

        const activeCount = s.droplets.filter((d) => !d.merging).length;
        if (dist > s.heroBaseR + 62 && activeCount < 4) {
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

          s.heroRecoilVx = -Math.cos(angle) * 340;
          s.heroRecoilVy = -Math.sin(angle) * 240;
          s.squashVel += 4.2;

          for (let i = 0; i < s.wobbleVel.length; i++) {
            const theta = (i / s.wobbleVel.length) * Math.PI * 2;
            s.wobbleVel[i] -= Math.cos(theta - angle) * 32;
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
        s.heroRecoilVx = -Math.cos(releaseAngle) * 180;
        s.heroRecoilVy = -Math.sin(releaseAngle) * 135;
        s.squashVel -= 2.2;
        for (let i = 0; i < s.wobbleVel.length; i++) {
          const theta = (i / s.wobbleVel.length) * Math.PI * 2;
          s.wobbleVel[i] -= Math.cos(theta - releaseAngle) * 24;
        }
      }
    },
  }));

  useEffect(() => {
    const bgCanvas = bgCanvasRef.current;
    const glCanvas = glCanvasRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!bgCanvas || !glCanvas || !hudCanvas) return;
    const ctx = bgCanvas.getContext("2d");
    const hud = hudCanvas.getContext("2d");
    if (!ctx || !hud) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let glDpr = 1;

    // Resize all 3 canvases & set initial page color BEFORE touching WebGL 2
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // Bounding-sphere raymarch early-exit lets us render crisp Retina/HiDPI WebGL jellies effortlessly
      glDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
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
    window.addEventListener("resize", resize);

    if (sectionsRef.current.root) {
      sectionsRef.current.root.style.backgroundColor = rgbCss(simRef.current.currBg);
      sectionsRef.current.root.style.color = rgbCss(simRef.current.currInk);
    }

    // Initialize true WebGL 2 Raymarched 3D SDF Gelatin Engine (falls back seamlessly to 2D if unavailable)
    let webgl: WebGLJellyEngine | null = null;
    try {
      webgl = new WebGLJellyEngine(glCanvas);
      glCanvas.dataset.glStatus = "ok";
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      glCanvas.dataset.glStatus = `init-err: ${msg}`;
      console.warn("Falling back to 2D Canvas jelly renderer:", err);
      webgl = null;
    }

    // Progressively pre-compile shaders during idle slices so first morphs never hitch
    let prewarmCancelled = false;
    let prewarmTimer: number | null = null;
    let prewarmIdleId: number | null = null;
    if (webgl && !reducedMotion) {
      const queue: Array<[JellyShapeId, JellyShapeId?, boolean?]> = [];
      const seen = new Set<string>();
      const enqueue = (a: JellyShapeId, b?: JellyShapeId, buds = false) => {
        const key = `${a}|${b ?? a}|${buds ? 1 : 0}`;
        if (seen.has(key)) return;
        seen.add(key);
        queue.push([a, b, buds]);
      };
      // Hero role single shapes + forward & reverse cyclic morph pairs so Next/Prev swaps never stutter
      for (let i = 0; i < CIALORA_ROLES.length; i++) {
        const a = roleIconToShapeId(CIALORA_ROLES[i].icon);
        const b = roleIconToShapeId(
          CIALORA_ROLES[(i + 1) % CIALORA_ROLES.length].icon
        );
        const prevB = roleIconToShapeId(
          CIALORA_ROLES[(i - 1 + CIALORA_ROLES.length) % CIALORA_ROLES.length].icon
        );
        enqueue(a);
        if (a !== b) enqueue(a, b);
        if (a !== prevB) enqueue(a, prevB);
      }
      // Day chapters + adjacent morphs
      for (let i = 0; i < DAY_CHAPTERS.length; i++) {
        const a = roleIconToShapeId(DAY_CHAPTERS[i].icon);
        enqueue(a);
        if (i < DAY_CHAPTERS.length - 1) {
          const b = roleIconToShapeId(DAY_CHAPTERS[i + 1].icon);
          if (a !== b) enqueue(a, b);
        }
      }
      // Team mitosis buds & specialist morphs
      enqueue("sphere", undefined, false);
      enqueue("sphere", undefined, true);
      for (const spec of MITOSIS_SPECIALISTS) {
        enqueue("sphere", roleIconToShapeId(spec.icon), false);
      }
      // Boss, Questions & cross-section transitions
      enqueue("sphere", "check", false);
      enqueue("question", undefined, false);
      enqueue("check", "question", false);
      enqueue("sphere", "question", false);
      enqueue("question", "sphere", false);
      enqueue(
        roleIconToShapeId(DAY_CHAPTERS[DAY_CHAPTERS.length - 1].icon),
        "sphere",
        false
      );

      const win = window as Window & {
        requestIdleCallback?: (
          cb: (deadline: { timeRemaining: () => number }) => void,
          opts?: { timeout: number }
        ) => number;
        cancelIdleCallback?: (id: number) => void;
      };

      const stepPrewarm = () => {
        if (prewarmCancelled || !webgl || webgl.isLost() || queue.length === 0) {
          return;
        }
        const batch = 2;
        for (let i = 0; i < batch && queue.length > 0; i++) {
          const [a, b, buds] = queue.shift()!;
          webgl.prewarmProgram(a, b, Boolean(buds));
        }
        if (queue.length > 0) {
          if (win.requestIdleCallback) {
            prewarmIdleId = win.requestIdleCallback(stepPrewarm, { timeout: 250 });
          } else {
            prewarmTimer = window.setTimeout(stepPrewarm, 40);
          }
        }
      };

      if (win.requestIdleCallback) {
        prewarmIdleId = win.requestIdleCallback(stepPrewarm, { timeout: 300 });
      } else {
        prewarmTimer = window.setTimeout(stepPrewarm, 120);
      }
    }

    const toNormRgb = (c: RgbTuple): [number, number, number] => [
      c[0] / 255,
      c[1] / 255,
      c[2] / 255,
    ];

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
        if (s.colorWaveProgress >= 1) {
          if (currentSec === "who") onWavePaletteArriveRef.current?.(p.carouselRole.palette);
          else if (currentSec === "be") onWavePaletteArriveRef.current?.(s.activeHeroPalette);
        }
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
      const mStep = targetSplit < 0.3 ? 0 : targetSplit < 0.68 ? 1 : 2;
      if (mStep !== s.lastMitosisStep) {
        s.lastMitosisStep = mStep;
        onMitosisStepChange(mStep);
      }

      // Atomically trigger Hero morph, word latch, and fast liquid color wave inside frame()
      // so rAF can never read new heroRole text before morphProgress resets to 0.
      let morphStartedThisFrame = false;
      if (p.morphSignal !== s.lastMorphSignal) {
        s.lastMorphSignal = p.morphSignal;
        morphStartedThisFrame = true;
        const wasMidMorph = s.heroMorphProgress < 1;
        // Seamless interruption: never snap backwards if user swaps rapidly mid-morph
        if (wasMidMorph && s.heroMorphProgress < 0.42) {
          s.heroMorphProgress = reducedMotion ? 1 : 0.08;
          s.heroMorphSpeed = 2.0;
        } else {
          s.prevHeroIcon = s.currHeroIcon;
          s.heroMorphProgress = reducedMotion ? 1 : 0;
          s.heroMorphSpeed = wasMidMorph ? 1.95 : 1.62;
        }
        s.currHeroIcon = p.heroRole.icon;
        s.prevHeroWord = s.lastRenderedHeroWord;
        s.targetHeroWord = p.heroRole.shortWord;
        s.activeHeroPalette = p.heroRole.palette;
        s.heroWordRevealProgress = reducedMotion ? 1 : 0;
        s.colorWaveFrom = s.currBg;
        s.colorWaveTo = hexToRgb(p.heroRole.palette.bg);
        s.colorWaveSpot = hexToRgb(p.heroRole.palette.spot);
        s.colorWaveX = s.heroCenterX / Math.max(width, 1);
        s.colorWaveY = s.heroCenterY / Math.max(height, 1);
        s.colorWaveProgress = reducedMotion ? 1 : 0;
        s.pendingHeaderPal = p.heroRole.palette;
        s.headerWaveFired = reducedMotion;
        if (reducedMotion) {
          s.lastRenderedHeroWord = p.heroRole.shortWord;
          onWavePaletteArriveRef.current?.(p.heroRole.palette);
        } else {
          s.squashVel += 3.6;
          for (let i = 0; i < s.wobbleVel.length; i++) {
            s.wobbleVel[i] += Math.sin(i * 1.6) * 20 + (i % 2 === 0 ? 12 : -12);
          }
          const col = hexToRgb(p.heroRole.palette.jellyA);
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2 + Math.random() * 0.5;
            s.splashes.push({
              x: s.heroCenterX + Math.cos(ang) * s.heroBaseR * 0.72,
              y: s.heroCenterY + Math.sin(ang) * s.heroBaseR * 0.72,
              vx: Math.cos(ang) * (2.6 + Math.random() * 1.9),
              vy: Math.sin(ang) * (2.6 + Math.random() * 1.9) - 0.8,
              r: 4 + Math.random() * 4,
              life: 0,
              maxLife: 0.44 + Math.random() * 0.18,
              col,
            });
          }
        }
      }

      // Atomically trigger #who carousel color wave & micro-bounce inside frame()
      if (p.carouselIdx !== s.lastCarouselIdx) {
        s.lastCarouselIdx = p.carouselIdx;
        if (currentSec === "who") {
          s.lastWhoCarouselIdx = p.carouselIdx;
          const targetPal = CIALORA_ROLES[p.carouselIdx]?.palette;
          if (targetPal) {
            s.colorWaveFrom = s.currBg;
            s.colorWaveTo = hexToRgb(targetPal.bg);
            s.colorWaveSpot = hexToRgb(targetPal.spot);
            s.colorWaveX = 0.5;
            s.colorWaveY = 0.46;
            s.colorWaveProgress = reducedMotion ? 1 : 0;
            s.pendingHeaderPal = targetPal;
            s.headerWaveFired = reducedMotion;
            if (!reducedMotion) {
              s.squashVel += 1.6;
            } else {
              onWavePaletteArriveRef.current?.(targetPal);
            }
          }
        }
      } else if (currentSec === "who" && s.lastWhoCarouselIdx !== p.carouselIdx) {
        s.lastWhoCarouselIdx = p.carouselIdx;
        const targetPal = CIALORA_ROLES[p.carouselIdx]?.palette;
        if (targetPal) {
          s.colorWaveFrom = s.currBg;
          s.colorWaveTo = hexToRgb(targetPal.bg);
          s.colorWaveSpot = hexToRgb(targetPal.spot);
          s.colorWaveX = 0.5;
          s.colorWaveY = 0.46;
          s.colorWaveProgress = reducedMotion ? 1 : 0;
          s.pendingHeaderPal = targetPal;
          s.headerWaveFired = reducedMotion;
          if (reducedMotion) {
            onWavePaletteArriveRef.current?.(targetPal);
          }
        }
      }

      // Silky Hero morph timeline (~0.62s, ~0.50s on rapid interrupt)
      if (!morphStartedThisFrame && s.heroMorphProgress < 1) {
        s.heroMorphProgress = reducedMotion
          ? 1
          : clamp(s.heroMorphProgress + dt * s.heroMorphSpeed, 0, 1);
      }
      if (s.heroMorphProgress >= 1) {
        s.heroWordRevealProgress = 1;
        s.heroMorphSpeed = 1.62;
      }

      // Volume-preserving damped harmonic oscillator for real gelatin squash & stretch
      const squashForce = -340 * s.squashDisp - 16 * s.squashVel;
      s.squashVel += squashForce * dt;
      s.squashDisp = reducedMotion
        ? 0
        : clamp(s.squashDisp + s.squashVel * dt, -0.26, 0.32);

      // Fast elastic recoil spring
      const recoilSpringX = -300 * s.heroRecoilX - 19 * s.heroRecoilVx;
      const recoilSpringY = -300 * s.heroRecoilY - 19 * s.heroRecoilVy;
      s.heroRecoilVx += recoilSpringX * dt;
      s.heroRecoilVy += recoilSpringY * dt;
      s.heroRecoilX += s.heroRecoilVx * dt;
      s.heroRecoilY += s.heroRecoilVy * dt;

      // Scroll targets (locked to atomic hero palette so render races never leak into frame())
      let targetBg = hexToRgb(s.activeHeroPalette.bg);
      let targetInk = hexToRgb(s.activeHeroPalette.ink);
      let targetColA = hexToRgb(s.activeHeroPalette.jellyA);
      let targetColB = hexToRgb(s.activeHeroPalette.jellyB);
      let targetFluid = hexToRgb(s.activeHeroPalette.spot);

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
      let bgWord = s.lastRenderedHeroWord;
      let bgWordAlpha = 1;
      let lookDirection: "cursor" | "up" | "curious" = "cursor";
      let renderMitosis = false;
      let eyesSleepy = false;
      let eyesHappy = false;
      let tiltAngle = reducedMotion ? 0 : Math.sin(t * 1.1) * 0.03;

      // Responsive exponential scroll easing (tracks wheel & trackpad briskly while staying silky)
      const curScrollY = window.scrollY;
      const dyScroll = Math.abs(curScrollY - s.lastScrollY);
      s.lastScrollY = curScrollY;
      const instScrollSpeed = dyScroll / Math.max(dt, 0.008);
      s.scrollSpeed = lerp(s.scrollSpeed, instScrollSpeed, clamp(dt * 12.0, 0, 1));
      const fastScrollRatio = clamp((s.scrollSpeed - 280) / 1100, 0, 1);
      const dynamicPosRate = lerp(11.5, 20.0, fastScrollRatio);
      const posDamp = reducedMotion ? 1 : 1 - Math.exp(-dynamicPosRate * dt);
      const dayDamp = reducedMotion ? 1 : 1 - Math.exp(-12.5 * dt);
      s.currDayFloat = lerp(s.currDayFloat, dayFloat, dayDamp);

      if (currentSec === "be") {
        const leaveHero = smoothstep(
          rBe ? clamp((-rBe.top - height * 0.14) / (height * 0.62), 0, 1) : 0
        );
        const whoReveal = clamp(
          rWho ? (height * 0.92 - rWho.top) / (height * 0.52) : 0,
          0,
          1
        );
        const heroPal = s.activeHeroPalette;
        const whoPal = p.carouselRole.palette;
        const blendPal = leaveHero > 0.12 ? smoothstep(clamp((whoReveal - 0.05) / 0.35, 0, 1)) : 0;
        targetBg = lerpRgb(hexToRgb(heroPal.bg), hexToRgb(whoPal.bg), blendPal);
        targetInk = lerpRgb(hexToRgb(heroPal.ink), hexToRgb(whoPal.ink), blendPal);
        targetColA = lerpRgb(
          hexToRgb(heroPal.jellyA),
          hexToRgb(whoPal.jellyA),
          blendPal
        );
        targetColB = lerpRgb(
          hexToRgb(heroPal.jellyB),
          hexToRgb(whoPal.jellyB),
          blendPal
        );
        targetFluid = lerpRgb(
          hexToRgb(heroPal.spot),
          hexToRgb(whoPal.spot),
          blendPal
        );
        targetX = 0.5;
        targetY = lerp(
          isDesktop ? (height < 760 ? 0.64 : 0.595) : 0.585,
          0.48,
          smoothstep(whoReveal)
        );
        targetScale = lerp(
          isDesktop ? (height < 760 ? 1.06 : 1.12) : 1.02,
          1.12,
          smoothstep(whoReveal)
        );
        targetOpacity = 1 - smoothstep(clamp((whoReveal - 0.01) / 0.14, 0, 1));
        targetWhoOpacity = smoothstep(clamp((whoReveal - 0.09) / 0.2, 0, 1));
        targetWhoSpread = whoReveal;
        targetFluidAlpha = 0;
        targetFluidRx = 0.28;
        targetFluidRy = 0.3;
        // Change background word smoothly in sync with the jelly morph
        if (s.heroMorphProgress < 0.06) {
          bgWord = s.prevHeroWord;
          bgWordAlpha = 1;
          s.lastRenderedHeroWord = s.prevHeroWord;
        } else if (s.heroMorphProgress < 0.46) {
          bgWord = s.prevHeroWord;
          bgWordAlpha = 1 - smoothstep(clamp((s.heroMorphProgress - 0.06) / 0.4, 0, 1));
          s.lastRenderedHeroWord = s.prevHeroWord;
        } else {
          bgWord = s.targetHeroWord;
          bgWordAlpha = smoothstep(clamp((s.heroMorphProgress - 0.46) / 0.48, 0, 1));
          s.lastRenderedHeroWord = s.targetHeroWord;
        }
      } else if (currentSec === "who") {
        const whoPal = p.carouselRole.palette;
        const whoReveal = clamp(
          rWho ? (height * 0.92 - rWho.top) / (height * 0.52) : 1,
          0,
          1
        );
        const gatherOut =
          1 -
          clamp(
            rWho ? (-rWho.top - height * 0.1) / (height * 0.34) : 0,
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
        targetWhoSpread = whoReveal * gatherOut;
        targetWhoOpacity = 1 - smoothstep(clamp((enterDay - 0.08) / 0.25, 0, 1));
        targetOpacity = smoothstep(clamp((enterDay - 0.06) / 0.25, 0, 1));
        targetX = lerp(0.5, isDesktop ? 0.71 : 0.5, enterDay);
        targetY = lerp(0.48, isDesktop ? 0.54 : 0.78, enterDay);
        targetScale = lerp(1.08, isDesktop ? 1.18 : 0.82, enterDay);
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
        targetScale = isDesktop ? 1.18 - Math.sin(frac * Math.PI) * 0.08 : 0.78;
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
        targetFluidAlpha = 0;
        bgWord = "";
      } else if (currentSec === "boss") {
        targetBg = hexToRgb(PALETTES.lavender.bg);
        targetInk = hexToRgb(PALETTES.lavender.ink);
        targetColA = hexToRgb("#5A00CC");
        targetColB = hexToRgb("#2E0075");
        targetFluid = hexToRgb("#DEC8FF");
        if (refs.bossCard && isDesktop) {
          const cr = refs.bossCard.getBoundingClientRect();
          targetX = (cr.left + cr.width * 0.5) / Math.max(width, 1);
          targetY = clamp((cr.bottom + 132) / Math.max(height, 1), 0.56, 0.78);
        } else {
          targetX = isDesktop ? 0.28 : 0.5;
          targetY = isDesktop ? 0.7 : 0.76;
        }
        targetScale = isDesktop ? 1.06 : 0.74;
        targetOpacity = isDesktop ? 1 : 0.4;
        targetFluidX = targetX;
        targetFluidY = targetY;
        targetFluidRx = isDesktop ? 0.34 : 0.48;
        targetFluidRy = 0.46;
        targetFluidAlpha = 0.72;
        activeIcon = "crown";
        morphToIcon = undefined;
        morphBlend = 0;
        bgWord = "";
        lookDirection = "up";
        eyesHappy = p.bossApproved;
      } else if (currentSec === "questions") {
        targetBg = hexToRgb(PALETTES.apricot.bg);
        targetInk = hexToRgb(PALETTES.apricot.ink);
        targetColA = hexToRgb("#D94400");
        targetColB = hexToRgb("#8A2400");
        targetFluid = hexToRgb("#FFC799");
        targetX = isDesktop ? 0.29 : 0.5;
        targetY = isDesktop ? 0.56 : 0.82;
        targetScale = isDesktop ? 1.14 : 0.68;
        targetOpacity = isDesktop ? 1 : 0.26;
        targetFluidX = isDesktop ? 0.26 : 0.5;
        targetFluidY = 0.56;
        targetFluidRx = 0.3;
        targetFluidRy = 0.4;
        targetFluidAlpha = 0.58;
        activeIcon = "question";
        morphToIcon = undefined;
        morphBlend = 0;
        bgWord = isDesktop ? "Hmm" : "";
        lookDirection = "curious";
      } else if (currentSec === "get") {
        // Unified rose-pink closing screen matching the crimson jelly & launch pill
        targetBg = hexToRgb(PALETTES.rose.bg);
        targetInk = hexToRgb(PALETTES.rose.ink);
        targetColA = hexToRgb(PALETTES.rose.jellyA);
        targetColB = hexToRgb(PALETTES.rose.jellyB);
        targetFluid = hexToRgb(PALETTES.rose.spot);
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
        targetScale = isDesktop ? 0.94 : 0.68;
        targetFluidX = targetX;
        targetFluidY = targetY;
        targetFluidRx = 0.28;
        targetFluidRy = 0.34;
        targetFluidAlpha = 0;
        activeIcon = "crown";
        morphToIcon = undefined;
        morphBlend = 0;
        bgWord = "Cielora";
        eyesHappy = false;
      }

      const damp = reducedMotion ? 1 : posDamp;
      // Fast color glide synced cleanly with the rapid expanding liquid wave
      const colorDamp = reducedMotion
        ? 1
        : 1 - Math.exp(-(currentSec === "be" || currentSec === "who" ? 10.5 : 10.0) * dt);

      // Hold outer page background while wave surges outward, then smoothly glide into target
      const waveIsActive =
        s.colorWaveProgress < 1 &&
        (currentSec === "be" || currentSec === "who");
      const effectiveTargetBg = waveIsActive
        ? lerpRgb(
            s.colorWaveFrom,
            targetBg,
            smoothstep(clamp((s.colorWaveProgress - 0.55) / 0.45, 0, 1))
          )
        : targetBg;

      s.currBg = lerpRgb(
        s.currBg,
        effectiveTargetBg,
        waveIsActive ? (reducedMotion ? 1 : 1 - Math.exp(-12.0 * dt)) : colorDamp
      );
      s.currInk = lerpRgb(s.currInk, targetInk, colorDamp);
      s.currColA = lerpRgb(s.currColA, targetColA, colorDamp);
      s.currColB = lerpRgb(s.currColB, targetColB, colorDamp);
      s.currFluid = lerpRgb(s.currFluid, targetFluid, colorDamp);

      s.currX = lerp(s.currX, targetX, damp);
      s.currY = lerp(s.currY, targetY, damp);

      // Compute smoothed actual motion velocity for organic gelatin flow stretch & banking tilt
      const instVelX = ((s.currX - s.prevCurrX) * width) / Math.max(dt, 0.008);
      const instVelY = ((s.currY - s.prevCurrY) * height) / Math.max(dt, 0.008);
      s.prevCurrX = s.currX;
      s.prevCurrY = s.currY;
      const velDamp = reducedMotion ? 1 : 1 - Math.exp(-14.0 * dt);
      s.smoothVelX = lerp(s.smoothVelX, instVelX, velDamp);
      s.smoothVelY = lerp(s.smoothVelY, instVelY, velDamp);

      const applyFlow = currentSec !== "get";
      const flowStretchAmt =
        reducedMotion || !applyFlow
          ? 0
          : clamp(Math.hypot(s.smoothVelX, s.smoothVelY) * 0.00014, 0, 0.16);
      const flowScaleY =
        1 +
        flowStretchAmt *
          (Math.abs(s.smoothVelY) >= Math.abs(s.smoothVelX) ? 1 : -0.45);
      const flowScaleX = 1 / Math.sqrt(Math.max(0.65, flowScaleY));
      const flowTilt =
        reducedMotion || !applyFlow
          ? 0
          : clamp(s.smoothVelX * 0.00016, -0.22, 0.22);

      const spreadDamp = reducedMotion ? 1 : 1 - Math.exp(-13.5 * dt);
      const splitDamp = reducedMotion ? 1 : 1 - Math.exp(-13.5 * dt);
      s.currScale = lerp(s.currScale, targetScale, damp);
      s.currOpacity = lerp(s.currOpacity, targetOpacity, damp);
      s.currWhoOpacity = lerp(s.currWhoOpacity, targetWhoOpacity, damp);
      s.currWhoSpread = lerp(s.currWhoSpread, targetWhoSpread, spreadDamp);

      // Underdamped spring for crisp #who carousel arrow/swipe snap with subtle jelly settle
      if (reducedMotion) {
        s.currCarouselFloat = s.prevCarouselTarget;
        s.carouselVel = 0;
      } else {
        const cErr = s.prevCarouselTarget - s.currCarouselFloat;
        const cAcc = 270 * cErr - 24 * s.carouselVel;
        s.carouselVel += cAcc * dt;
        s.currCarouselFloat += s.carouselVel * dt;
        if (Math.abs(cErr) < 0.0008 && Math.abs(s.carouselVel) < 0.008) {
          s.currCarouselFloat = s.prevCarouselTarget;
          s.carouselVel = 0;
        }
      }

      s.currSplit = lerp(s.currSplit, targetSplit, splitDamp);
      s.currFluidAlpha = lerp(s.currFluidAlpha, targetFluidAlpha, colorDamp);
      s.currFluidX = lerp(s.currFluidX, targetFluidX, damp);
      s.currFluidY = lerp(s.currFluidY, targetFluidY, damp);
      s.currFluidRx = lerp(s.currFluidRx, targetFluidRx, damp);
      s.currFluidRy = lerp(s.currFluidRy, targetFluidRy, damp);
      s.bossCheckMorph = lerp(
        s.bossCheckMorph,
        currentSec === "boss" && p.bossApproved ? 1 : 0,
        reducedMotion ? 1 : 1 - Math.exp(-14.5 * dt)
      );
      s.blinkTimer = (s.blinkTimer + dt) % 4.0;

      // Skip redundant DOM style writes when RGB color is unchanged
      if (refs.root) {
        const nextBgCss = rgbCss(s.currBg);
        const nextInkCss = rgbCss(s.currInk);
        if (nextBgCss !== s.lastRootBg) {
          s.lastRootBg = nextBgCss;
          refs.root.style.backgroundColor = nextBgCss;
        }
        if (nextInkCss !== s.lastRootInk) {
          s.lastRootInk = nextInkCss;
          refs.root.style.color = nextInkCss;
        }
      }

      // Livelier, faster wobble ring oscillator (firm glossy gelatin instead of sluggish pudding)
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
        } catch (err) {
          console.warn("WebGL frame failed, switching to 2D fallback:", err);
          webgl = null;
          useGL = false;
        }
      }

      const draw3DJelly = (
        jcx: number,
        jcy: number,
        jr: number,
        opts: {
          icon: RoleIconKey;
          morphToIcon?: RoleIconKey;
          morphBlend?: number;
          forceShapeA?: JellyShapeId;
          forceShapeB?: JellyShapeId;
          colA: RgbTuple;
          colB: RgbTuple;
          t: number;
          showEyes?: boolean;
          lookX?: number;
          lookY?: number;
          isBlink?: boolean;
          eyesSleepy?: boolean;
          eyesHappy?: boolean;
          tiltAngle?: number;
          rotY?: number;
          rotX?: number;
          scaleX?: number;
          scaleY?: number;
          opacity?: number;
          auraOpacity?: number;
          showDroplets?: boolean;
          pullX?: number;
          pullY?: number;
          pullStrength?: number;
          buds?: Array<{ x: number; y: number; r: number }>;
          budBlend?: number;
          wobbleAmp?: number;
          morphSpin?: boolean;
          dragPull?: { dx: number; dy: number; strength: number };
        }
      ) => {
        const op = opts.opacity ?? 1;
        if (op <= 0.015 || jr < 2) return;
        const shapeA = opts.forceShapeA ?? roleIconToShapeId(opts.icon);
        const shapeB =
          opts.forceShapeB ??
          (opts.morphToIcon ? roleIconToShapeId(opts.morphToIcon) : shapeA);
        const rawMorph = opts.morphBlend ?? 0;
        const morph = easeInOutCubic(clamp(rawMorph, 0, 1));

        // Silky symmetric 3D Y-turn & gentle volume swell on morph transitions
        const turnWave =
          opts.morphSpin && rawMorph > 0.005 && rawMorph < 0.995
            ? Math.sin(morph * Math.PI)
            : 0;
        const turnSpinY = turnWave * 0.52;
        const morphSwell = 1 + turnWave * 0.055;
        const effScaleX = (opts.scaleX ?? 1) * morphSwell;
        const effScaleY = (opts.scaleY ?? 1) * (1 / Math.sqrt(Math.max(0.85, morphSwell)));
        const rotY = (opts.rotY ?? 0) + turnSpinY;

        if (useGL && webgl) {
          let drawnGL = false;
          try {
            drawnGL = webgl.drawJelly(
              {
                cx: jcx,
                cy: jcy,
                radius: jr,
                shapeA,
                shapeB,
                morph,
                colA: toNormRgb(opts.colA),
                colB: toNormRgb(opts.colB),
                opacity: op,
                rotX: opts.rotX ?? 0,
                rotY,
                rotZ: opts.tiltAngle ?? 0,
                scaleX: effScaleX,
                scaleY: effScaleY,
                pullX: opts.pullX ?? 0,
                pullY: opts.pullY ?? 0,
                pullStrength: opts.pullStrength ?? 0,
                auraOpacity: 0,
                time: opts.t,
                wobbleAmp: reducedMotion ? 0 : (opts.wobbleAmp ?? 0.42),
                showDroplets: opts.showDroplets ?? true,
                buds: opts.buds,
                budBlend: opts.budBlend,
                gloss: 1.0,
              },
              width,
              height
            );
            if (!drawnGL) {
              glCanvas.dataset.glStatus = `draw-err: ${webgl.getLastError() || "program-null"}`;
            }
          } catch (err) {
            console.warn("WebGL draw failed, falling back to 2D:", err);
            webgl = null;
            useGL = false;
          }

          if (drawnGL && opts.showEyes !== false) {
            // Smoothly interpolate eye anchor between shapeA and shapeB so eyes glide during morphs
            const anchor =
              shapeA === shapeB || morph <= 0.005
                ? getShapeEyeAnchor(shapeA)
                : morph >= 0.995
                  ? getShapeEyeAnchor(shapeB)
                  : lerpEyeAnchor(
                      getShapeEyeAnchor(shapeA),
                      getShapeEyeAnchor(shapeB),
                      morph
                    );
            drawJellyEyes2D(hud, jcx, jcy, jr, {
              anchor,
              lookX: opts.lookX,
              lookY: opts.lookY,
              blink: opts.isBlink,
              happy: opts.eyesHappy,
              sleepy: opts.eyesSleepy,
              opacity: op,
              rotZ: opts.tiltAngle ?? 0,
              rotY,
              scaleX: effScaleX,
              scaleY: effScaleY,
            });
          }
          if (drawnGL) return;
        }
        drawSculptedJelly(ctx, jcx, jcy, jr, {
          icon: opts.icon,
          morphToIcon: opts.morphToIcon,
          morphBlend: opts.morphBlend,
          colA: opts.colA,
          colB: opts.colB,
          t: opts.t,
          wobbleDisp: s.wobbleDisp,
          dragPull: opts.dragPull,
          showEyes: opts.showEyes,
          lookX: opts.lookX,
          lookY: opts.lookY,
          isBlink: opts.isBlink,
          eyesSleepy: opts.eyesSleepy,
          eyesHappy: opts.eyesHappy,
          tiltAngle: opts.tiltAngle,
          scaleX: opts.scaleX,
          scaleY: opts.scaleY,
          opacity: op,
          auraOpacity: opts.auraOpacity,
          showDroplets: opts.showDroplets,
          morphSpin: opts.morphSpin,
          reducedMotion,
        });
      };

      // Fast liquid color wave radiating outward from the jelly (~0.65s ease-out sweep)
      if (
        s.colorWaveProgress < 1 &&
        (currentSec === "be" || currentSec === "who")
      ) {
        s.colorWaveProgress = clamp(s.colorWaveProgress + dt * 1.55, 0, 1);
        const wEase = easeOutCubic(s.colorWaveProgress);
        const wx = s.colorWaveX * width;
        const wy = s.colorWaveY * height;
        const maxRad = Math.hypot(width, height) * 1.24;
        const baseRad = Math.max(64, 82 + wEase * maxRad);
        const waveAmp = Math.sin(wEase * Math.PI) * Math.min(58, width * 0.05);

        const count = 48;
        const wavePts: { x: number; y: number }[] = [];
        for (let i = 0; i < count; i++) {
          const theta = (i / count) * Math.PI * 2;
          // Long-wavelength undulating fluid crest
          const ripple =
            Math.sin(theta * 3 + t * 1.8 - wEase * 3.0) * waveAmp +
            Math.cos(theta * 2 - t * 1.2) * (waveAmp * 0.52);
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

        // Trailing luminous translucent wave crest matching the incoming bold color
        ctx.strokeStyle = `rgba(${s.colorWaveSpot[0]}, ${s.colorWaveSpot[1]}, ${s.colorWaveSpot[2]}, ${
          0.26 * (1 - wEase * 0.55)
        })`;
        ctx.lineWidth = 38;
        ctx.stroke();

        ctx.fillStyle = rgbCss(s.colorWaveTo);
        ctx.fill();
        ctx.restore();

        // Trigger header palette change when the visible top wave crest kisses the header bottom edge
        const headerBottomY = width >= 640 ? 78 : 68;
        const topTheta = -Math.PI * 0.5;
        const topRipple =
          Math.sin(topTheta * 3 + t * 1.8 - wEase * 3.0) * waveAmp +
          Math.cos(topTheta * 2 - t * 1.2) * (waveAmp * 0.52);
        if (
          !s.headerWaveFired &&
          s.pendingHeaderPal &&
          baseRad + topRipple >= Math.max(0, wy - headerBottomY)
        ) {
          s.headerWaveFired = true;
          onWavePaletteArriveRef.current?.(s.pendingHeaderPal);
        }
      } else {
        if (!s.headerWaveFired && s.pendingHeaderPal) {
          s.headerWaveFired = true;
          onWavePaletteArriveRef.current?.(s.pendingHeaderPal);
        }
        s.colorWaveProgress = 1;
      }

      // Background spotlight/aura blob intentionally removed for a clean solid pastel canvas behind every jelly

      const cx = width * s.currX + (currentSec === "be" ? s.heroRecoilX : 0);
      const cy = height * s.currY + (currentSec === "be" ? s.heroRecoilY : 0);
      const baseR =
        Math.min(width * 0.24, height * 0.245, 224) * s.currScale;

      if (currentSec === "be") {
        s.heroCenterX = cx;
        s.heroCenterY = cy;
        s.heroBaseR = baseR;
      }

      // Single-jelly invariant on scroll: any pulled hero droplets stretch back & merge into ONE jelly
      if ((currentSec !== "be" || targetWhoSpread > 0.08) && s.droplets.length > 0) {
        let changed = false;
        s.droplets.forEach((d) => {
          if (!d.merging) {
            d.merging = true;
            changed = true;
          }
        });
        if (renderMitosis || s.currWhoOpacity >= 0.35 || (currentSec !== "be" && currentSec !== "who")) {
          // Instant single-jelly convergence once the viewport has entered another section
          s.droplets = [];
          s.draggingDropletId = null;
          changed = true;
        }
        if (p.selectedDropletId !== null) {
          onSelectDroplet(null);
        }
        if (changed) {
          emitDroplets();
        }
      }

      // Render splash particles as ultra-fast glossy 2D wet-candy bubbles (avoids N WebGL raymarch calls/frame)
      const nextSplashes: MicroSplash[] = [];
      const splashDrag = Math.exp(-4.2 * dt);
      const dt60 = dt * 60;
      for (const sp of s.splashes) {
        sp.life += dt;
        if (sp.life < sp.maxLife) {
          sp.x += sp.vx * dt60;
          sp.y += sp.vy * dt60;
          sp.vx *= splashDrag;
          sp.vy *= splashDrag;
          const lifeFrac = sp.life / sp.maxLife;
          const a = (1 - lifeFrac) * Math.max(s.currOpacity, 0.25);
          drawSplashBubble2D(
            hud,
            sp.x,
            sp.y,
            sp.r * (1 - lifeFrac * 0.45),
            sp.col,
            a
          );
          nextSplashes.push(sp);
        }
      }
      s.splashes = nextSplashes;

      // Render 5-Slot 3D Sculpted Wet-Glass Carousel Arc directly in Canvas (#who)
      // On scroll into #who, side jellies distribute out of ONE central jelly along stretchy goo bridges,
      // and gather back into ONE central jelly when scrolling out toward #day.
      if (s.currWhoOpacity > 0.03) {
        s.whoItemsHidden = false;
        const len = CIALORA_ROLES.length;
        const arcCenterX = width * 0.5;
        const arcCenterY = height * 0.48;
        const slotSpacing = clamp(width * 0.24, 178, 348);
        const centerR = clamp(
          Math.min(width * 0.16, height * 0.24, slotSpacing * 0.5),
          96,
          182
        );
        const fan = clamp(s.currWhoSpread, 0, 1);

        // Giant refracted white wordmark synced to the jelly currently centered in the carousel arc
        if (fan > 0.12 && s.currWhoOpacity > 0.06) {
          const roundedFloat = Math.round(s.currCarouselFloat);
          const centerRoleIdx = ((roundedFloat % len) + len) % len;
          const distFromCenter = Math.abs(s.currCarouselFloat - roundedFloat);
          const carouselWordFade = smoothstep(clamp(1 - distFromCenter * 1.9, 0, 1));
          const wordAlpha =
            s.currWhoOpacity *
            smoothstep(clamp((fan - 0.12) / 0.34, 0, 1)) *
            carouselWordFade;
          const whoWord = CIALORA_ROLES[centerRoleIdx].shortWord;
          const whoWordLen = Math.max(whoWord.length, 3);
          const whoMaxByW = (width * 0.78) / (whoWordLen * 0.62);
          let whoFontSize =
            width < 768
              ? clamp(Math.min(whoMaxByW, height * 0.24), 24, 180)
              : clamp(Math.min(whoMaxByW, height * 0.24), 54, 180);
          const whoWordY = arcCenterY - centerR * 0.4;

          ctx.save();
          ctx.globalAlpha = wordAlpha;
          ctx.font = `900 ${whoFontSize}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
          if (width < 768) {
            const whoStrokePad = Math.max(4, whoFontSize * 0.065);
            const whoMeasuredW = ctx.measureText(whoWord).width + whoStrokePad;
            const whoAllowedW = width * 0.86;
            if (whoMeasuredW > whoAllowedW) {
              whoFontSize = Math.max(22, whoFontSize * (whoAllowedW / whoMeasuredW));
              ctx.font = `900 ${whoFontSize}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
            }
          }
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
          ctx.lineWidth = Math.max(width < 768 ? 3.5 : 5, whoFontSize * 0.065);
          ctx.lineJoin = "round";
          ctx.strokeText(whoWord, arcCenterX, whoWordY);
          ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
          ctx.fillText(whoWord, arcCenterX, whoWordY);
          ctx.restore();
        }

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
            const targetSy = arcCenterY + abs * abs * 16;
            const slotStart = abs > 1.2 ? 0.14 : 0.0;
            const localFan = smoothstep(
              clamp((fan - slotStart) / (1 - slotStart), 0, 1)
            );
            const sx = lerp(arcCenterX, targetSx, localFan);
            const sy = lerp(arcCenterY, targetSy, localFan);
            const arcScale = lerp(1.08, 0.58, clamp(abs / 2, 0, 1));
            const radius =
              centerR * (abs < 0.25 ? arcScale : lerp(0.45, arcScale, localFan));
            const fadeOutside = clamp(
              1 - Math.max(0, abs - 1) * 0.44,
              0.38,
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

        // Synchronize transparent click hit targets directly over the enlarged canvas jellies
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
              meta.abs < 0.35 ? 1 : lerp(0.58, 1, meta.localFan);
            const labelAlpha =
              meta.abs < 0.35
                ? s.currWhoOpacity
                : s.currWhoOpacity *
                  smoothstep(clamp((fan - 0.14) / 0.48, 0, 1));
            el.style.transform = `translate3d(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px), 0) scale(${labelScale.toFixed(3)})`;
            el.style.opacity = clamp(labelAlpha, 0, 1).toFixed(3);
            el.style.pointerEvents =
              labelAlpha > 0.25 && fan > 0.45 ? "auto" : "none";
          }
        }
        if (refs.whoCopy) {
          const copyAlpha =
            s.currWhoOpacity * smoothstep(clamp((fan - 0.14) / 0.32, 0, 1));
          refs.whoCopy.style.opacity = clamp(copyAlpha, 0, 1).toFixed(3);
          refs.whoCopy.style.transform = `translate3d(0, ${((1 - fan) * 10).toFixed(1)}px, 0)`;
        }

        if (fan > 0.22 && fan < 0.88) {
          const fanIn = smoothstep(clamp((fan - 0.22) / 0.22, 0, 1));
          const fanOut = 1 - smoothstep(clamp((fan - 0.64) / 0.24, 0, 1));
          const bridgeAlpha = fanIn * fanOut * 0.52 * s.currWhoOpacity;
          if (bridgeAlpha > 0.01) {
            for (const item of slotsToDraw) {
              if (item.abs >= 0.45 && item.abs <= 1.35) {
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
        }

        // Draw back-to-front so center item sits cleanly in front
        slotsToDraw.sort((a, b) => b.abs - a.abs);

        for (const item of slotsToDraw) {
          const fadeOutside = clamp(
            1 - Math.max(0, item.abs - 1) * 0.44,
            0.38,
            1
          );
          const alpha =
            s.currWhoOpacity *
            (item.abs < 0.45
              ? 1
              : lerp(0, fadeOutside, smoothstep(clamp(fan / 0.28, 0, 1))));

          if (alpha <= 0.02) continue;

          draw3DJelly(item.sx, item.sy, item.radius, {
            icon: item.role.icon,
            colA: hexToRgb(item.role.palette.jellyA),
            colB: hexToRgb(item.role.palette.jellyB),
            t: t + item.delta * 0.7,
            showEyes: item.abs < 1.35,
            lookX: s.pointerActive ? (s.pointerX - item.sx) * 0.04 : 0,
            lookY: s.pointerActive ? (s.pointerY - item.sy) * 0.025 : 0,
            isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
            tiltAngle: item.delta * 0.06 * fan,
            rotY: item.delta * -0.18 * fan,
            opacity: alpha,
            auraOpacity: 0,
            showDroplets: item.abs < 0.5 && fan > 0.45,
          });
        }
      } else if (!s.whoItemsHidden) {
        s.whoItemsHidden = true;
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

      // Smooth cross-section background word transitions so words never pop when scrolling across sections
      let drawWord = bgWord;
      let drawWordAlpha = bgWordAlpha;
      if (currentSec === "be") {
        s.secBgWord = bgWord;
        s.secBgWordAlpha = bgWordAlpha;
      } else if (reducedMotion) {
        s.secBgWord = bgWord;
        s.secBgWordAlpha = bgWord ? 1 : 0;
        drawWord = s.secBgWord;
        drawWordAlpha = s.secBgWordAlpha;
      } else {
        if (bgWord !== s.secBgWord) {
          s.secBgWordAlpha = Math.max(0, s.secBgWordAlpha - dt * 9.5);
          if (s.secBgWordAlpha <= 0.02) {
            s.secBgWord = bgWord;
          }
        } else if (bgWord) {
          s.secBgWordAlpha = Math.min(1, s.secBgWordAlpha + dt * 8.5);
        } else {
          s.secBgWordAlpha = 0;
        }
        drawWord = s.secBgWord;
        drawWordAlpha = s.secBgWordAlpha;
      }

      // Draw giant display text BEHIND single jelly
      const wordLen = Math.max(drawWord.length, 2);
      const maxFitByWidth = (width * 0.9) / (wordLen * 0.62);
      let fontSize =
        width < 768
          ? clamp(Math.min(maxFitByWidth, height * 0.34), 28, 232)
          : clamp(Math.min(maxFitByWidth, height * 0.34), 68, 232);
      if (drawWord && s.currOpacity > 0.08 && drawWordAlpha > 0.01 && !renderMitosis) {
        ctx.save();
        ctx.globalAlpha = s.currOpacity * drawWordAlpha;
        ctx.font = `900 ${fontSize}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
        if (width < 768) {
          const strokePad = Math.max(4, fontSize * 0.075);
          const measuredW = ctx.measureText(drawWord).width + strokePad;
          const maxAllowedW = width * 0.88;
          if (measuredW > maxAllowedW) {
            fontSize = Math.max(24, fontSize * (maxAllowedW / measuredW));
            ctx.font = `900 ${fontSize}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
          }
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
        ctx.lineWidth = Math.max(width < 768 ? 4 : 6, fontSize * 0.075);
        ctx.lineJoin = "round";
        ctx.strokeText(drawWord, cx, cy);
        ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
        ctx.fillText(drawWord, cx, cy);
        ctx.restore();
      }

      // Render Continuous Single-Jelly Splitting Sequence (#team):
      // 1) Whole cobalt sphere -> 2) Staggered eyed blue droplets bud via smooth metaball necks ->
      // 3) Buds stretch & morph into 4 glossy colored specialist roles -> 4) Melt back along necks into 1 happy jelly
      if (renderMitosis) {
        const sp = clamp(s.currSplit, 0, 1);
        const meltPhase = sp > 0.68;
        const splitIn = smoothstep(clamp((sp - 0.18) / 0.36, 0, 1));
        const meltBack = smoothstep(clamp((sp - 0.68) / 0.16, 0, 1));
        const activeSplit = splitIn * (1 - meltBack);

        // Role sculpt morphing happens AFTER buds emerge cleanly out of the single mother jelly
        const morphIn = smoothstep(clamp((sp - 0.34) / 0.18, 0, 1));
        const morphOut = smoothstep(clamp((sp - 0.68) / 0.1, 0, 1));
        const specMorph = morphIn * (1 - morphOut);

        const coreBaseR = Math.min(width * 0.175, height * 0.24, 158);
        const isDoneMerged = sp > 0.845;
        const finalGrowth = isDoneMerged
          ? lerp(0.84, 1.07, smoothstep(clamp((sp - 0.845) / 0.13, 0, 1)))
          : lerp(1.04, 0.82, activeSplit);
        const coreR = coreBaseR * finalGrowth;

        const orbitDistX = isDesktop
          ? clamp(width * 0.225, 210, 290)
          : clamp(width * 0.32, 118, 178);
        const orbitDistY = isDesktop
          ? clamp(height * 0.26, 164, 220)
          : clamp(height * 0.22, 108, 158);

        const specialistCorners = [
          { dx: -0.92, dy: -0.84 }, // Top-left: Creative nib
          { dx: 0.92, dy: -0.84 },  // Top-right: Copywriter pencil
          { dx: -0.92, dy: 0.84 },  // Bottom-left: Automation <>
          { dx: 0.92, dy: 0.84 },   // Bottom-right: Marketer megaphone
        ];

        // Thought bubble: Step 1 prompt above single sphere before splitting
        if (sp < 0.3 && isDesktop) {
          const promptAlpha = 1 - smoothstep(clamp((sp - 0.18) / 0.12, 0, 1));
          const bx = cx;
          const by = cy - coreR * 1.62;
          const msg = "Launch our promo across viral reels, ads & WhatsApp.";

          ctx.save();
          ctx.globalAlpha = promptAlpha;
          ctx.fillStyle = rgbCss(hexToRgb(PALETTES.ice.darkPill));
          ctx.beginPath();
          ctx.arc(bx + 10, cy - coreR * 1.15, 4.5, 0, Math.PI * 2);
          ctx.arc(bx + 18, cy - coreR * 1.31, 7.5, 0, Math.PI * 2);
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
          ctx.strokeStyle = "rgba(255,255,255,0.32)";
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(msg, bx, by);
          ctx.restore();
        }

        // Render budding droplets & orbiting specialist helpers
        const specialistFrames = MITOSIS_SPECIALISTS.map((spec, idx) => {
          const corner = specialistCorners[idx];
          const childIn = smoothstep(
            clamp((sp - (0.17 + idx * 0.032)) / 0.3, 0, 1)
          );
          const childOut = meltPhase
            ? smoothstep(clamp((sp - (0.68 + idx * 0.012)) / 0.13, 0, 1))
            : 0;
          const distFrac = childIn * (1 - childOut);

          const driftX = Math.sin(t * 0.9 + idx * 1.3) * 6 * specMorph;
          const driftY = Math.cos(t * 1.05 + idx * 1.1) * 6 * specMorph;
          const sx = cx + corner.dx * orbitDistX * distFrac + driftX;
          const sy = cy + corner.dy * orbitDistY * distFrac + driftY;
          const sr = coreBaseR * lerp(0.32, 0.62, clamp(distFrac * 1.2, 0, 1));
          const cA = lerpRgb(s.currColA, hexToRgb(spec.colorA), specMorph);
          const cB = lerpRgb(s.currColB, hexToRgb(spec.colorB), specMorph);

          return { spec, idx, distFrac, sx, sy, sr, cA, cB };
        });

        // Pass 1 & 2: Central Mother Jelly — fuses active budding spheres via TRUE 3D WebGL 2 smin metaballs!
        const activeMetaballBuds: Array<{ x: number; y: number; r: number }> = [];
        const detachedSpecialists: typeof specialistFrames = [];
        for (const f of specialistFrames) {
          if (f.distFrac <= 0.04) continue;
          const dist = Math.hypot(f.sx - cx, f.sy - cy);
          const fused =
            useGL &&
            specMorph < 0.22 &&
            dist < coreR * 2.55;
          if (fused) {
            activeMetaballBuds.push({
              x: (f.sx - cx) / Math.max(coreR, 1),
              y: -(f.sy - cy) / Math.max(coreR, 1), // WebGL +Y up
              r: (f.sr * 0.96) / Math.max(coreR, 1),
            });
          } else {
            detachedSpecialists.push(f);
            // Smooth 2D fallback bridge ONLY when WebGL 2 is unavailable
            if (!useGL) {
              const bridgeLimit = coreR + f.sr + 44;
              if (dist < bridgeLimit && dist > Math.abs(coreR - f.sr) * 0.5) {
                const tetherFade = clamp(
                  1 - (dist - (coreR + f.sr * 0.55)) / Math.max(24, bridgeLimit - (coreR + f.sr * 0.55)),
                  0.12,
                  0.94
                );
                drawGooBridge(
                  ctx,
                  cx,
                  cy,
                  coreR * 0.92,
                  f.sx,
                  f.sy,
                  f.sr * 0.92,
                  s.currColA,
                  tetherFade,
                  f.cB
                );
              }
            }
          }
        }

        const motherStretch =
          sp > 0.14 && sp < 0.28
            ? 1 + Math.sin(((sp - 0.14) / 0.14) * Math.PI) * 0.06
            : isDoneMerged
              ? 1 + Math.sin(clamp((sp - 0.845) / 0.13, 0, 1) * Math.PI) * 0.08
              : 1;

        draw3DJelly(cx, cy, coreR, {
          icon: "crown",
          forceShapeA: "sphere",
          colA: s.currColA,
          colB: s.currColB,
          t,
          eyesSleepy: false,
          eyesHappy: isDoneMerged,
          isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
          scaleX: 1 / Math.sqrt(motherStretch),
          scaleY: motherStretch,
          auraOpacity: 0,
          showDroplets: true,
          buds: activeMetaballBuds,
          budBlend: 0.38,
        });

        // Draw eyes onto fused metaball buds directly on the HUD canvas!
        if (useGL) {
          for (const f of specialistFrames) {
            if (f.distFrac <= 0.2) continue;
            const isDetached = detachedSpecialists.includes(f);
            if (!isDetached) {
              drawJellyEyes2D(hud, f.sx, f.sy, f.sr * 0.92, {
                anchor: getShapeEyeAnchor("sphere"),
                lookX: s.pointerActive ? (s.pointerX - f.sx) * 0.035 : 0,
                lookY: 0,
                blink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
                opacity: smoothstep(clamp((f.distFrac - 0.2) / 0.15, 0, 1)),
              });
            }
          }
        }

        // Pass 3: Detached sculpted specialists + crisp labels on HUD canvas
        for (const f of detachedSpecialists) {
          if (f.distFrac <= 0.1) continue;
          const fadeVis = smoothstep(clamp((f.distFrac - 0.1) / 0.14, 0, 1));
          draw3DJelly(f.sx, f.sy, f.sr, {
            icon: "crown",
            morphToIcon: f.spec.icon,
            forceShapeA: "sphere",
            forceShapeB: roleIconToShapeId(f.spec.icon),
            morphBlend: specMorph,
            colA: f.cA,
            colB: f.cB,
            t: t + f.idx * 1.1,
            showEyes: f.distFrac > 0.24,
            lookX: s.pointerActive ? (s.pointerX - f.sx) * 0.035 : 0,
            lookY: 0,
            isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
            opacity: fadeVis,
            auraOpacity: 0,
            showDroplets: false,
          });

          if (specMorph > 0.35 && f.distFrac > 0.6) {
            hud.save();
            hud.globalAlpha = clamp((specMorph - 0.35) / 0.3, 0, 1) * fadeVis;
            hud.font = `400 16px "Bagel Fat One", Figtree, system-ui, sans-serif`;
            hud.fillStyle = rgbCss(s.currInk);
            hud.textAlign = "center";
            hud.fillText(f.spec.label, f.sx, f.sy + f.sr + 22);
            hud.font = "600 12px Figtree, system-ui, sans-serif";
            hud.globalAlpha *= 0.86;
            hud.fillText(f.spec.role, f.sx, f.sy + f.sr + 40);
            hud.restore();
          }
        }

        // Step 3 happy merged thought bubble
        if (isDoneMerged && isDesktop) {
          const popAlpha = clamp((sp - 0.84) / 0.12, 0, 1);
          const bx = cx;
          const by = cy - coreR * 1.62;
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
      } else if (s.currOpacity > 0.02 && s.currWhoOpacity < 0.35) {
        if (currentSec === "be" || s.droplets.some((d) => d.merging)) {
          let mergedAny = false;
          const surviving: Droplet[] = [];
          s.droplets.forEach((d, idx) => {
            const isBeingDragged = s.draggingDropletId === d.id;
            const isSelected = p.selectedDropletId === d.id;

            const mergeK = reducedMotion ? 1 : 1 - Math.exp(-14.0 * dt);
            if (d.merging) {
              drawGooBridge(ctx, cx, cy, baseR, d.x, d.y, d.r, d.colorA, 0.72);
              d.x = lerp(d.x, cx, mergeK);
              d.y = lerp(d.y, cy, mergeK);
              d.r = lerp(d.r, 6, mergeK * 0.92);
              if (Math.hypot(d.x - cx, d.y - cy) < 20) {
                mergedAny = true;
                return;
              }
            } else if (!isBeingDragged) {
              const slot = getClusterSlotOffset(d.slotIdx, width, height);
              const goalX = clamp(cx + slot.dx, d.r + 48, width - d.r - 48);
              const goalY = clamp(cy + slot.dy, 235 + d.r, height - 165);

              // Framerate-independent spring-damper physics (works identically at 60/120/144Hz)
              d.vx += (goalX - d.x) * 3.8 * dt60 * 0.02;
              d.vy += (goalY - d.y) * 3.8 * dt60 * 0.02;

              // Repel pulled child jelly if too close to center Hero jelly
              const hdx = d.x - cx;
              const hdy = d.y - cy;
              const hDist = Math.hypot(hdx, hdy);
              const minCenterDist = baseR + d.r + 44;
              if (hDist < minCenterDist && hDist > 1) {
                const push = (minCenterDist - hDist) * 0.095 * dt60;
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
                  d.vx += (sdx / sDist) * 2.8 * dt60;
                  d.vy += (sdy >= 0 ? 1 : -1) * 3.2 * dt60;
                }
              });

              if (s.pointerActive) {
                const mdx = d.x - s.pointerX;
                const mdy = d.y - s.pointerY;
                const md = Math.hypot(mdx, mdy);
                if (md < d.r + 36 && md > 1) {
                  d.vx += (mdx / md) * 0.65 * dt60;
                  d.vy += (mdy / md) * 0.65 * dt60;
                }
              }

              const dropDamp = Math.exp(-9.8 * dt);
              d.vx *= dropDamp;
              d.vy *= dropDamp;
              d.x += (d.vx + Math.cos(t * 1.6 + d.phase) * 0.24) * dt60;
              d.y += (d.vy + Math.sin(t * 2.1 + d.phase) * 0.32) * dt60;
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

            draw3DJelly(d.x, d.y, isSelected ? d.r * 1.08 : d.r, {
              icon: d.role.icon,
              colA: d.colorA,
              colB: d.colorB,
              t: t + idx,
              showEyes: true,
              opacity: s.currOpacity,
              auraOpacity: 0,
              showDroplets: false,
            });

            surviving.push(d);
          });

          if (mergedAny || surviving.length !== s.droplets.length) {
            s.droplets = surviving;
            if (mergedAny) {
              s.squashVel += 3.8;
              for (let i = 0; i < s.wobbleVel.length; i++) {
                s.wobbleVel[i] += (i % 2 === 0 ? 1 : -1) * 22;
              }
            }
            emitDroplets();
          }
        }

        let dragPull: { dx: number; dy: number; strength: number } | undefined;
        let glPullX = 0;
        let glPullY = 0;
        let glPullStrength = 0;
        if (s.draggingCenter && currentSec === "be") {
          const dx = s.dragX - cx;
          const dy = s.dragY - cy;
          const dist = Math.hypot(dx, dy);
          dragPull = {
            dx,
            dy,
            strength: Math.min(86, Math.max(0, dist - baseR * 0.35) * 0.68),
          };
          glPullX = clamp(dx / Math.max(baseR, 1), -2.4, 2.4);
          glPullY = clamp(-dy / Math.max(baseR, 1), -2.4, 2.4);
          glPullStrength = clamp(dist / Math.max(baseR * 1.15, 1), 0.15, 1);
          if (!useGL) {
            drawGooBridge(
              ctx,
              cx,
              cy,
              baseR * 0.9,
              s.dragX,
              s.dragY,
              24,
              s.currColA,
              0.9,
              s.currColB
            );
          }
        }

        let lookX = 0;
        let lookY = 0;
        if (lookDirection === "up") {
          lookY = -baseR * 0.05;
        } else if (lookDirection === "curious") {
          lookX = baseR * 0.03 + (p.openFaqIdx % 2 === 0 ? 0.015 : -0.015) * baseR;
          lookY = -baseR * 0.02;
        } else if (s.pointerActive) {
          lookX = (s.pointerX - cx) * 0.03;
          lookY = (s.pointerY - cy) * 0.02;
        }

        const squashX = 1 + s.squashDisp;
        const squashY = 1 / Math.sqrt(Math.max(0.65, squashX));

        const isBoss = currentSec === "boss";
        let mainShapeA = isBoss ? "sphere" : roleIconToShapeId(activeIcon);
        let mainShapeB = isBoss
          ? "check"
          : morphToIcon
            ? roleIconToShapeId(morphToIcon)
            : mainShapeA;
        let mainMorphBlend = isBoss ? s.bossCheckMorph : morphBlend;
        let useMorphSpin = currentSec === "be";

        // Smooth 3D SDF shape transition whenever crossing between non-scroll-morph sections
        // (e.g. #day -> #boss -> #questions -> #get) so the jelly never pops shapes in 1 frame
        if (currentSec !== "be" && currentSec !== "day" && currentSec !== "boss") {
          const desiredShape = mainShapeA;
          if (desiredShape !== s.lastNonHeroShape) {
            s.secMorphFrom =
              s.secMorphProgress < 0.45 ? s.secMorphFrom : s.lastNonHeroShape;
            s.secMorphTo = desiredShape;
            s.secMorphProgress = reducedMotion ? 1 : 0;
            s.lastNonHeroShape = desiredShape;
            if (!reducedMotion) {
              s.squashVel += 2.1;
            }
          }
          if (s.secMorphProgress < 1) {
            s.secMorphProgress = clamp(s.secMorphProgress + dt * 2.5, 0, 1);
            mainShapeA = s.secMorphFrom;
            mainShapeB = s.secMorphTo;
            mainMorphBlend = s.secMorphProgress;
            useMorphSpin = true;
          }
        } else {
          // Track latest active shape so leaving #day or #boss morphs cleanly into the next section
          s.lastNonHeroShape = mainMorphBlend >= 0.5 ? mainShapeB : mainShapeA;
          s.secMorphFrom = s.lastNonHeroShape;
          s.secMorphTo = s.lastNonHeroShape;
          s.secMorphProgress = 1;
        }

        draw3DJelly(cx, cy, baseR, {
          icon: isBoss ? "crown" : activeIcon,
          morphToIcon: isBoss ? "check" : morphToIcon,
          morphBlend: mainMorphBlend,
          forceShapeA: mainShapeA,
          forceShapeB: mainShapeB,
          colA: s.currColA,
          colB: s.currColB,
          t,
          dragPull,
          pullX: glPullX,
          pullY: glPullY,
          pullStrength: glPullStrength,
          wobbleAmp: 0.36 + wobbleEnergy,
          showEyes: true,
          lookX,
          lookY,
          isBlink: s.blinkTimer > 3.7 && s.blinkTimer < 3.86,
          eyesSleepy,
          eyesHappy,
          tiltAngle: tiltAngle + flowTilt,
          scaleX: squashX * flowScaleX,
          scaleY: squashY * flowScaleY,
          opacity: s.currOpacity,
          auraOpacity: 0,
          morphSpin: useMorphSpin,
        });
      }

      rafId = window.requestAnimationFrame(frame);
    };

    // Single rAF loop (previous code called frame() AND requestAnimationFrame(), doubling CPU/GPU work!)
    rafId = window.requestAnimationFrame(frame);

    return () => {
      prewarmCancelled = true;
      const win = window as Window & {
        cancelIdleCallback?: (id: number) => void;
      };
      if (prewarmIdleId !== null && win.cancelIdleCallback) {
        win.cancelIdleCallback(prewarmIdleId);
      }
      if (prewarmTimer !== null) {
        window.clearTimeout(prewarmTimer);
      }
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onGlobalPointerMove);
      if (webgl) {
        webgl.dispose();
      }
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
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] h-screen w-screen"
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
});
