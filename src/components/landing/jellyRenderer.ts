import type { RoleIconKey } from "./cialoraData";

export type RgbTuple = [number, number, number];

export function hexToRgb(hex: string): RgbTuple {
  const clean = hex.replace("#", "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return [124, 58, 237];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function lerpRgb(c1: RgbTuple, c2: RgbTuple, t: number): RgbTuple {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

export function rgbCss(c: RgbTuple): string {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export function rgbaCss(c: RgbTuple, alpha: number): string {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
}

export function traceSmoothClosedPath(
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number }[]
) {
  const n = points.length;
  if (n < 3) return;
  ctx.beginPath();
  const startX = (points[n - 1].x + points[0].x) / 2;
  const startY = (points[n - 1].y + points[0].y) / 2;
  ctx.moveTo(startX, startY);
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const next = points[(i + 1) % n];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
  }
  ctx.closePath();
}

export function drawOrganicFluidBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  col: RgbTuple,
  t: number,
  alpha = 0.72,
  rotation = 0
) {
  if (rx <= 4 || ry <= 4 || alpha <= 0.01) return;
  const pts: { x: number; y: number }[] = [];
  const count = 24;
  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2;
    const wave =
      1 +
      0.11 * Math.sin(theta * 3 + t * 0.75) +
      0.08 * Math.cos(theta * 2 - t * 0.55) +
      0.04 * Math.sin(theta * 5 + t * 1.1);
    const lx = Math.cos(theta) * rx * wave;
    const ly = Math.sin(theta) * ry * wave;
    const cosR = Math.cos(rotation);
    const sinR = Math.sin(rotation);
    pts.push({
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR,
    });
  }

  ctx.save();
  traceSmoothClosedPath(ctx, pts);
  const grad = ctx.createRadialGradient(
    cx - rx * 0.2,
    cy - ry * 0.2,
    Math.min(rx, ry) * 0.1,
    cx,
    cy,
    Math.max(rx, ry) * 1.15
  );
  grad.addColorStop(0, rgbaCss(lerpRgb(col, [255, 255, 255], 0.22), alpha));
  grad.addColorStop(1, rgbaCss(col, alpha * 0.85));
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

export function drawGooBridge(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  col: RgbTuple,
  alpha = 0.84
) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist <= 2 || dist > r1 + r2 + 270) return;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const perp = angle + Math.PI / 2;
  const pinch = clamp(1 - dist / (r1 + r2 + 275), 0.14, 1);
  const neck = Math.min(r1, r2) * 0.44 * pinch;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;

  ctx.save();
  const grad = ctx.createLinearGradient(x1, y1, x2, y2);
  grad.addColorStop(0, rgbaCss(col, alpha));
  grad.addColorStop(0.5, rgbaCss(lerpRgb(col, [255, 255, 255], 0.32), alpha * 0.94));
  grad.addColorStop(1, rgbaCss(col, alpha));
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(x1 + Math.cos(perp) * r1 * 0.38, y1 + Math.sin(perp) * r1 * 0.38);
  ctx.quadraticCurveTo(
    mx + Math.cos(perp) * neck,
    my + Math.sin(perp) * neck,
    x2 + Math.cos(perp) * r2 * 0.38,
    y2 + Math.sin(perp) * r2 * 0.38
  );
  ctx.lineTo(x2 - Math.cos(perp) * r2 * 0.38, y2 - Math.sin(perp) * r2 * 0.38);
  ctx.quadraticCurveTo(
    mx - Math.cos(perp) * neck,
    my - Math.sin(perp) * neck,
    x1 - Math.cos(perp) * r1 * 0.38,
    y1 - Math.sin(perp) * r1 * 0.38
  );
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.58)";
  ctx.lineWidth = Math.max(1.8, neck * 0.24);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x1 + Math.cos(perp) * r1 * 0.14, y1 + Math.sin(perp) * r1 * 0.14);
  ctx.quadraticCurveTo(
    mx + Math.cos(perp) * neck * 0.35,
    my + Math.sin(perp) * neck * 0.35,
    x2 + Math.cos(perp) * r2 * 0.14,
    y2 + Math.sin(perp) * r2 * 0.14
  );
  ctx.stroke();
  ctx.restore();
}

export interface SculptedJellyOptions {
  icon: RoleIconKey;
  morphToIcon?: RoleIconKey;
  morphBlend?: number;
  colA: RgbTuple;
  colB: RgbTuple;
  t: number;
  wobbleDisp?: Float32Array;
  dragPull?: { dx: number; dy: number; strength: number };
  refractedWord?: string;
  wordCenterX?: number;
  wordCenterY?: number;
  wordFontSize?: number;
  showEyes?: boolean;
  lookX?: number;
  lookY?: number;
  isBlink?: boolean;
  eyesSleepy?: boolean;
  eyesHappy?: boolean;
  tiltAngle?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
  reducedMotion?: boolean;
  /** Hide satellite micro-droplets on tiny icons if needed */
  showDroplets?: boolean;
  /** Spin 360 degrees smoothly around center during morph transitions */
  morphSpin?: boolean;
}

/**
 * Reusable Wet-Glass 3D Shading Pipeline for ANY closed path currently traced on ctx.
 * Adds volumetric gradient fill, subsurface lower-right bounce sheen, wide inner
 * bevel rim, crisp white top-left specular crescent, and glassy outer rim.
 */
function shadeWetGlassPath(
  ctx: CanvasRenderingContext2D,
  r: number,
  colA: RgbTuple,
  colB: RgbTuple,
  traceFn: () => void,
  opts: {
    shineX?: number;
    shineY?: number;
    shineRx?: number;
    shineRy?: number;
    shineRot?: number;
    fillAlpha?: number;
    refractedWord?: string;
    wordCenterX?: number;
    wordCenterY?: number;
    wordFontSize?: number;
    cx?: number;
    cy?: number;
    tiltAngle?: number;
    scaleX?: number;
    scaleY?: number;
    lookX?: number;
    lookY?: number;
  } = {}
) {
  const alphaTop = opts.fillAlpha ?? 0.78;
  const alphaBot = Math.min(0.95, alphaTop + 0.14);

  traceFn();
  const bodyGrad = ctx.createRadialGradient(
    -r * 0.3,
    -r * 0.35,
    r * 0.06,
    r * 0.14,
    r * 0.18,
    r * 1.24
  );
  bodyGrad.addColorStop(
    0,
    rgbaCss(lerpRgb(colA, [255, 255, 255], 0.46), alphaTop)
  );
  bodyGrad.addColorStop(0.52, rgbaCss(colA, alphaTop + 0.06));
  bodyGrad.addColorStop(1, rgbaCss(colB, alphaBot));
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  ctx.save();
  traceFn();
  ctx.clip();

  // Optical lens magnification of giant blurred word behind jelly
  if (
    opts.refractedWord &&
    opts.wordCenterX !== undefined &&
    opts.wordCenterY !== undefined &&
    opts.wordFontSize &&
    opts.cx !== undefined &&
    opts.cy !== undefined
  ) {
    ctx.save();
    const sx = opts.scaleX ?? 1;
    const sy = opts.scaleY ?? 1;
    if (sx !== 1 || sy !== 1) ctx.scale(1 / sx, 1 / sy);
    if (opts.tiltAngle) ctx.rotate(-opts.tiltAngle);
    ctx.translate(-opts.cx, -opts.cy);
    ctx.font = `900 ${opts.wordFontSize * 1.07}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lx = (opts.lookX || 0) * -0.45;
    const ly = (opts.lookY || 0) * -0.35;
    ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
    ctx.fillText(
      opts.refractedWord,
      opts.wordCenterX + lx + 2,
      opts.wordCenterY + ly + 2
    );
    ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
    ctx.fillText(
      opts.refractedWord,
      opts.wordCenterX + lx,
      opts.wordCenterY + ly
    );
    ctx.restore();
  }

  // Deep subsurface bottom-right bounce sheen (gives true thick-glass refraction!)
  const caustic = ctx.createRadialGradient(
    r * 0.34,
    r * 0.46,
    r * 0.04,
    r * 0.3,
    r * 0.44,
    r * 0.9
  );
  caustic.addColorStop(0, "rgba(255, 255, 255, 0.44)");
  caustic.addColorStop(0.6, "rgba(255, 255, 255, 0.14)");
  caustic.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = caustic;
  ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 3.2);

  // Soft dark lower bevel shadow for 3D depth
  traceFn();
  ctx.lineWidth = Math.max(4, r * 0.14);
  ctx.strokeStyle = rgbaCss(colB, 0.28);
  ctx.stroke();

  // Bright inner Fresnel rim light
  traceFn();
  ctx.lineWidth = Math.max(2.5, r * 0.075);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.58)";
  ctx.stroke();

  // Razor-sharp curved top-left wet specular glare
  const sxPos = opts.shineX ?? -r * 0.36;
  const syPos = opts.shineY ?? -r * 0.48;
  const srx = opts.shineRx ?? r * 0.36;
  const sry = opts.shineRy ?? r * 0.095;
  const srot = opts.shineRot ?? -0.52;

  ctx.save();
  ctx.translate(sxPos, syPos);
  ctx.rotate(srot);
  const spec = ctx.createLinearGradient(-srx, 0, srx, 0);
  spec.addColorStop(0, "rgba(255,255,255,0.22)");
  spec.addColorStop(0.5, "rgba(255,255,255,1)");
  spec.addColorStop(1, "rgba(255,255,255,0.22)");
  ctx.fillStyle = spec;
  ctx.beginPath();
  ctx.ellipse(0, 0, srx, sry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp narrow inner wet highlight ribbon
  ctx.fillStyle = "rgba(255,255,255,0.96)";
  ctx.beginPath();
  ctx.ellipse(0, -sry * 0.14, srx * 0.68, sry * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp secondary wet droplet gleam
  ctx.fillStyle = "rgba(255,255,255,0.96)";
  ctx.beginPath();
  ctx.ellipse(
    sxPos + srx * 0.96,
    syPos - sry * 0.85,
    Math.max(2.2, r * 0.062),
    Math.max(1.6, r * 0.036),
    -0.3,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Tiny sharp pinpoint sparkle dot next to main shine
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(sxPos - srx * 0.82, syPos + sry * 1.1, Math.max(1.4, r * 0.032), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Outer crystal edge
  traceFn();
  ctx.lineWidth = 1.75;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
  ctx.stroke();
}

function drawEyesOnBody(
  ctx: CanvasRenderingContext2D,
  r: number,
  opts: SculptedJellyOptions,
  baseY = -r * 0.14,
  spanMul = 0.18
) {
  if (opts.showEyes === false) return;
  const lx = clamp(opts.lookX ?? 0, -r * 0.14, r * 0.14);
  const ly = clamp(opts.lookY ?? baseY, -r * 0.44, r * 0.18);
  const eyeSpan = r * spanMul;

  [-1, 1].forEach((dir) => {
    const ex = lx + dir * eyeSpan;
    const ey = ly;
    if (opts.eyesHappy) {
      ctx.strokeStyle = "rgba(22, 7, 38, 0.92)";
      ctx.lineWidth = Math.max(2.4, r * 0.045);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(ex, ey + r * 0.03, r * 0.072, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (opts.eyesSleepy || opts.isBlink) {
      ctx.fillStyle = "rgba(22, 7, 38, 0.9)";
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * 0.072, r * 0.015, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(20, 6, 36, 0.95)";
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * 0.068, r * 0.094, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.98)";
      ctx.beginPath();
      ctx.arc(
        ex - r * 0.02,
        ey - r * 0.03,
        Math.max(1.7, r * 0.028),
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
      ctx.beginPath();
      ctx.arc(
        ex + r * 0.02,
        ey + r * 0.03,
        Math.max(1.1, r * 0.014),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  });
}

/**
 * Draws tiny glossy orbiting satellite jelly droplets around a sculpted object
 * for the signature wet-candy atmosphere from Jellico.
 */
function drawTinySatelliteDrops(
  ctx: CanvasRenderingContext2D,
  r: number,
  colA: RgbTuple,
  colB: RgbTuple,
  t: number
) {
  const drops = [
    { ang: -2.92, dist: 1.24, rad: 0.068 },
    { ang: -0.34, dist: 1.22, rad: 0.056 },
    { ang: 0.72, dist: 1.2, rad: 0.048 },
    { ang: 2.52, dist: 1.18, rad: 0.06 },
  ];
  drops.forEach((d, idx) => {
    const a = d.ang + Math.sin(t * 1.1 + idx) * 0.08;
    const dx = Math.cos(a) * r * d.dist;
    const dy = Math.sin(a) * r * d.dist;
    const dr = Math.max(2.5, r * d.rad);

    ctx.save();
    const g = ctx.createRadialGradient(
      dx - dr * 0.3,
      dy - dr * 0.3,
      dr * 0.1,
      dx,
      dy,
      dr
    );
    g.addColorStop(0, "rgba(255,255,255,0.92)");
    g.addColorStop(0.45, rgbaCss(colA, 0.88));
    g.addColorStop(1, rgbaCss(colB, 0.95));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  });
}

function drawRoleSculpture(
  ctx: CanvasRenderingContext2D,
  icon: RoleIconKey,
  r: number,
  opts: SculptedJellyOptions,
  cx: number,
  cy: number,
  alphaScale = 1
) {
  if (alphaScale <= 0.02) return;
  const { colA, colB, t } = opts;

  ctx.save();
  if (alphaScale < 1) {
    ctx.globalAlpha *= alphaScale;
  }

  // Apply drag-pull stretch vector globally if actively pulling center jelly
  let pullShiftX = 0;
  let pullShiftY = 0;
  if (opts.dragPull && opts.dragPull.strength > 0) {
    const ang = Math.atan2(opts.dragPull.dy, opts.dragPull.dx);
    pullShiftX = Math.cos(ang) * opts.dragPull.strength * 0.22;
    pullShiftY = Math.sin(ang) * opts.dragPull.strength * 0.22;
  }
  ctx.translate(pullShiftX, pullShiftY);

  const sharedShadeOpts = {
    refractedWord: opts.refractedWord,
    wordCenterX: opts.wordCenterX,
    wordCenterY: opts.wordCenterY,
    wordFontSize: opts.wordFontSize,
    cx,
    cy,
    tiltAngle: opts.tiltAngle,
    scaleX: opts.scaleX,
    scaleY: opts.scaleY,
    lookX: opts.lookX,
    lookY: opts.lookY,
  };

  switch (icon) {
    /* ============================================================
       1. CAMPAIGN — Crisp 3D Flared Megaphone (Handle + Cone + Inner Bell)
    ============================================================ */
    case "megaphone": {
      ctx.save();
      ctx.rotate(-0.12);

      // Angled grip handle
      shadeWetGlassPath(
        ctx,
        r * 0.45,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.46, r * 0.16, r * 0.26, r * 0.62, r * 0.13);
        },
        { shineX: -r * 0.37, shineY: r * 0.35, shineRx: r * 0.06, shineRy: r * 0.16 }
      );

      // Main tapered megaphone cone
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.88, -r * 0.2);
          ctx.quadraticCurveTo(-r * 0.94, 0, -r * 0.88, r * 0.2);
          ctx.quadraticCurveTo(0, r * 0.34, r * 0.66, r * 0.66);
          ctx.quadraticCurveTo(r * 0.96, r * 0.54, r * 0.96, 0);
          ctx.quadraticCurveTo(r * 0.96, -r * 0.54, r * 0.66, -r * 0.66);
          ctx.quadraticCurveTo(0, -r * 0.34, -r * 0.88, -r * 0.2);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.05,
          shineY: -r * 0.34,
          shineRx: r * 0.52,
          shineRy: r * 0.08,
          shineRot: -0.22,
        }
      );

      // Dark recessed 3D bell mouth ellipse on the right
      ctx.save();
      const bellGrad = ctx.createRadialGradient(
        r * 0.72,
        0,
        r * 0.05,
        r * 0.72,
        0,
        r * 0.55
      );
      bellGrad.addColorStop(0, rgbaCss(colB, 0.78));
      bellGrad.addColorStop(1, rgbaCss(lerpRgb(colA, [255, 255, 255], 0.3), 0.35));
      ctx.fillStyle = bellGrad;
      ctx.strokeStyle = "rgba(255,255,255,0.88)";
      ctx.lineWidth = Math.max(2.2, r * 0.055);
      ctx.beginPath();
      ctx.ellipse(r * 0.7, 0, r * 0.2, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawEyesOnBody(ctx, r, opts, -r * 0.04, 0.14);
      ctx.restore();
      break;
    }

    /* ============================================================
       2. VIRAL REELS — Crisp Vertical 9:16 Reels Clapper Frame + 3D Play
    ============================================================ */
    case "reels": {
      // Top angled clapper arm
      ctx.save();
      ctx.translate(-r * 0.04, -r * 0.68);
      ctx.rotate(-0.14);
      shadeWetGlassPath(
        ctx,
        r * 0.6,
        lerpRgb(colA, [255, 255, 255], 0.15),
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.72, -r * 0.14, r * 1.44, r * 0.26, r * 0.11);
        },
        { shineX: -r * 0.22, shineY: -r * 0.05, shineRx: r * 0.35, shineRy: r * 0.045, shineRot: 0 }
      );
      // Clapper diagonal glass stripes
      ctx.fillStyle = "rgba(255,255,255,0.62)";
      [-0.44, -0.04, 0.36].forEach((ox) => {
        ctx.beginPath();
        ctx.moveTo(r * ox, -r * 0.12);
        ctx.lineTo(r * (ox + 0.14), -r * 0.12);
        ctx.lineTo(r * (ox + 0.04), r * 0.1);
        ctx.lineTo(r * (ox - 0.1), r * 0.1);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();

      // Main Vertical 9:16 Reels Card Body
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.76, -r * 0.56, r * 1.52, r * 1.42, r * 0.26);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.36,
          shineY: -r * 0.38,
          shineRx: r * 0.32,
          shineRy: r * 0.075,
          shineRot: -0.4,
        }
      );

      // Raised 3D Glossy Play Triangle inside Reels Card (fast layered shadow)
      ctx.save();
      ctx.fillStyle = rgbaCss(colB, 0.28);
      ctx.beginPath();
      ctx.moveTo(-r * 0.18, r * 0.16);
      ctx.lineTo(r * 0.34, r * 0.42);
      ctx.lineTo(-r * 0.18, r * 0.68);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
      ctx.strokeStyle = "rgba(255, 255, 255, 1)";
      ctx.lineWidth = Math.max(2, r * 0.04);
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-r * 0.18, r * 0.12);
      ctx.lineTo(r * 0.34, r * 0.38);
      ctx.lineTo(-r * 0.18, r * 0.64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawEyesOnBody(ctx, r, opts, -r * 0.2, 0.17);
      break;
    }

    /* ============================================================
       3. ADS RUN — Crisp 3D Concentric Bullseye + Physical 3D Boost Arrow
    ============================================================ */
    case "ads": {
      // Outer Ad Bullseye Disc
      shadeWetGlassPath(
        ctx,
        r * 0.92,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(-r * 0.06, r * 0.06, r * 0.88, 0, Math.PI * 2);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.42,
          shineY: -r * 0.42,
          shineRx: r * 0.34,
          shineRy: r * 0.09,
        }
      );

      // Crisp Glossy Concentric Target Rings
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
      ctx.lineWidth = Math.max(3, r * 0.11);
      ctx.beginPath();
      ctx.arc(-r * 0.06, r * 0.06, r * 0.56, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.beginPath();
      ctx.arc(-r * 0.06, r * 0.06, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Physical 3D Glassy Dart / Boost Arrow sticking in from top-right!
      ctx.save();
      ctx.translate(r * 0.34, -r * 0.34);
      ctx.rotate(-Math.PI * 0.25);
      shadeWetGlassPath(
        ctx,
        r * 0.55,
        [255, 255, 255],
        colA,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.46, -r * 0.075, r * 0.92, r * 0.15, r * 0.075);
        },
        { shineX: 0, shineY: -r * 0.03, shineRx: r * 0.28, shineRy: r * 0.03, shineRot: 0 }
      );
      // Arrow fletching fins at outer tail
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.beginPath();
      ctx.moveTo(r * 0.24, 0);
      ctx.lineTo(r * 0.58, -r * 0.22);
      ctx.lineTo(r * 0.46, 0);
      ctx.lineTo(r * 0.58, r * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      drawEyesOnBody(ctx, r, opts, -r * 0.22, 0.16);
      break;
    }

    /* ============================================================
       4. AUTOMATION — Exact 3-Part Jellico-Style < (• •) > Glass Pieces!
    ============================================================ */
    case "automation": {
      // Left `<` bracket piece
      shadeWetGlassPath(
        ctx,
        r * 0.55,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.62, -r * 0.42);
          ctx.lineTo(-r * 1.0, 0);
          ctx.lineTo(-r * 0.62, r * 0.42);
          ctx.lineTo(-r * 0.48, r * 0.28);
          ctx.lineTo(-r * 0.72, 0);
          ctx.lineTo(-r * 0.48, -r * 0.28);
          ctx.closePath();
        },
        { shineX: -r * 0.78, shineY: -r * 0.18, shineRx: r * 0.16, shineRy: r * 0.045, shineRot: -0.7 }
      );

      // Right `>` bracket piece
      shadeWetGlassPath(
        ctx,
        r * 0.55,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(r * 0.62, -r * 0.42);
          ctx.lineTo(r * 1.0, 0);
          ctx.lineTo(r * 0.62, r * 0.42);
          ctx.lineTo(r * 0.48, r * 0.28);
          ctx.lineTo(r * 0.72, 0);
          ctx.lineTo(r * 0.48, -r * 0.28);
          ctx.closePath();
        },
        { shineX: r * 0.74, shineY: -r * 0.18, shineRx: r * 0.16, shineRy: r * 0.045, shineRot: 0.7 }
      );

      // Center plump smiling glass sphere
      shadeWetGlassPath(
        ctx,
        r * 0.58,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.54, 0, Math.PI * 2);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.18,
          shineY: -r * 0.26,
          shineRx: r * 0.22,
          shineRy: r * 0.06,
        }
      );

      drawEyesOnBody(ctx, r, opts, -r * 0.04, 0.14);
      break;
    }

    /* ============================================================
       5. LEADS — True Hollow 3D U-Magnet with Silver Magnetic Pole Tips
    ============================================================ */
    case "leads": {
      const outerR = r * 0.88;
      const innerR = r * 0.4;
      const armTop = -r * 0.66;

      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-outerR, armTop);
          ctx.lineTo(-outerR, r * 0.12);
          ctx.arc(0, r * 0.12, outerR, Math.PI, 0, true);
          ctx.lineTo(outerR, armTop);
          ctx.quadraticCurveTo(outerR, armTop - r * 0.12, outerR - r * 0.14, armTop - r * 0.12);
          ctx.lineTo(innerR + r * 0.14, armTop - r * 0.12);
          ctx.quadraticCurveTo(innerR, armTop - r * 0.12, innerR, armTop);
          ctx.lineTo(innerR, r * 0.12);
          ctx.arc(0, r * 0.12, innerR, 0, Math.PI, false);
          ctx.lineTo(-innerR, armTop);
          ctx.quadraticCurveTo(-innerR, armTop - r * 0.12, -innerR - r * 0.14, armTop - r * 0.12);
          ctx.lineTo(-outerR + r * 0.14, armTop - r * 0.12);
          ctx.quadraticCurveTo(-outerR, armTop - r * 0.12, -outerR, armTop);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.62,
          shineY: -r * 0.25,
          shineRx: r * 0.12,
          shineRy: r * 0.34,
          shineRot: 0,
        }
      );

      // Glossy White-Silver Magnetic Pole Caps at the top of both arms
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.strokeStyle = "rgba(255, 255, 255, 1)";
      ctx.lineWidth = 1.4;
      [-outerR + 2, innerR + 2].forEach((px) => {
        ctx.beginPath();
        ctx.roundRect(px, armTop - r * 0.1, outerR - innerR - 4, r * 0.28, r * 0.08);
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();

      drawEyesOnBody(ctx, r, opts, r * 0.62, 0.16);
      break;
    }

    /* ============================================================
       6. MESSAGING — Plump 3D Speech Bubble with Tail + 3 Glossy Dots
    ============================================================ */
    case "message": {
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.54, -r * 0.72);
          ctx.quadraticCurveTo(0, -r * 0.84, r * 0.56, -r * 0.72);
          ctx.quadraticCurveTo(r * 0.96, -r * 0.6, r * 0.96, -r * 0.04);
          ctx.quadraticCurveTo(r * 0.96, r * 0.56, r * 0.52, r * 0.66);
          ctx.quadraticCurveTo(0, r * 0.74, -r * 0.34, r * 0.68);
          ctx.quadraticCurveTo(-r * 0.68, r * 0.92, -r * 0.84, r * 0.88);
          ctx.quadraticCurveTo(-r * 0.72, r * 0.64, -r * 0.74, r * 0.48);
          ctx.quadraticCurveTo(-r * 0.96, r * 0.32, -r * 0.96, -r * 0.04);
          ctx.quadraticCurveTo(-r * 0.96, -r * 0.6, -r * 0.54, -r * 0.72);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.42,
          shineY: -r * 0.44,
          shineRx: r * 0.36,
          shineRy: r * 0.085,
        }
      );

      // 3 raised glossy chat typing dots
      [-0.32, 0, 0.32].forEach((ox) => {
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
        ctx.beginPath();
        ctx.arc(r * ox, r * 0.28, r * 0.105, 0, Math.PI * 2);
        ctx.fill();
      });

      drawEyesOnBody(ctx, r, opts, -r * 0.22, 0.18);
      break;
    }

    /* ============================================================
       7. PROMOTION — Crisp Tilted 3D Offer Tag with Ring & Bold `%`
    ============================================================ */
    case "promotion": {
      ctx.save();
      ctx.rotate(-0.2);

      // Top glossy hanging loop ring
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = Math.max(2.5, r * 0.09);
      ctx.beginPath();
      ctx.arc(0, -r * 0.86, r * 0.18, 0, Math.PI * 2);
      ctx.stroke();

      // Tag pentagonal shield
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.78);
          ctx.quadraticCurveTo(r * 0.58, -r * 0.74, r * 0.72, -r * 0.34);
          ctx.lineTo(r * 0.74, r * 0.64);
          ctx.quadraticCurveTo(r * 0.74, r * 0.86, r * 0.5, r * 0.86);
          ctx.lineTo(-r * 0.5, r * 0.86);
          ctx.quadraticCurveTo(-r * 0.74, r * 0.86, -r * 0.74, r * 0.64);
          ctx.lineTo(-r * 0.72, -r * 0.34);
          ctx.quadraticCurveTo(-r * 0.58, -r * 0.74, 0, -r * 0.78);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.3,
          shineY: -r * 0.44,
          shineRx: r * 0.28,
          shineRy: r * 0.075,
        }
      );

      // Tag string hole
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(0, -r * 0.52, r * 0.11, 0, Math.PI * 2);
      ctx.fill();

      // Bold `%` relief
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = Math.max(2.5, r * 0.1);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-r * 0.24, r * 0.54);
      ctx.lineTo(r * 0.24, r * 0.1);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.beginPath();
      ctx.arc(-r * 0.22, r * 0.16, r * 0.095, 0, Math.PI * 2);
      ctx.arc(r * 0.22, r * 0.48, r * 0.095, 0, Math.PI * 2);
      ctx.fill();

      drawEyesOnBody(ctx, r, opts, -r * 0.16, 0.16);
      ctx.restore();
      break;
    }

    /* ============================================================
       8. ANALYTICS — Exact Jellico-Style Tilted 3D Calculator / Chart Pad
    ============================================================ */
    case "chart": {
      ctx.save();
      ctx.rotate(-0.08);
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.72, -r * 0.9, r * 1.44, r * 1.8, r * 0.24);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.34,
          shineY: -r * 0.62,
          shineRx: r * 0.3,
          shineRy: r * 0.075,
        }
      );

      // Glassy top readout screen
      ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-r * 0.5, -r * 0.68, r * 1.0, r * 0.28, r * 0.1);
      ctx.fill();
      ctx.stroke();

      // 3 crisp raised 3D chart bars
      [
        { x: -0.44, h: 0.3 },
        { x: -0.11, h: 0.5 },
        { x: 0.22, h: 0.72 },
      ].forEach((b) => {
        ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
        ctx.beginPath();
        ctx.roundRect(r * b.x, r * (0.68 - b.h), r * 0.22, r * b.h, r * 0.08);
        ctx.fill();
      });

      drawEyesOnBody(ctx, r, opts, -r * 0.2, 0.17);
      ctx.restore();
      break;
    }

    /* ============================================================
       9. SOCIAL STUDIO — 3D Studio Camera with Top Flash & Glass Lens
    ============================================================ */
    case "social":
    case "bot": {
      // Top viewfinder bump
      shadeWetGlassPath(
        ctx,
        r * 0.45,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.34, -r * 0.82, r * 0.68, r * 0.28, r * 0.12);
        },
        { shineX: -r * 0.1, shineY: -r * 0.74, shineRx: r * 0.16, shineRy: r * 0.04, shineRot: 0 }
      );

      // Camera body
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.88, -r * 0.62, r * 1.76, r * 1.28, r * 0.28);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.42,
          shineY: -r * 0.44,
          shineRx: r * 0.36,
          shineRy: r * 0.075,
        }
      );

      // Protruding 3D camera lens ring
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = Math.max(3, r * 0.1);
      ctx.beginPath();
      ctx.arc(0, r * 0.14, r * 0.36, 0, Math.PI * 2);
      ctx.stroke();

      drawEyesOnBody(ctx, r, opts, -r * 0.18, 0.18);
      break;
    }

    /* ============================================================
       10. ROCKET (Growth Copilot) — Jellico Founder Capsule + Glass Fins
    ============================================================ */
    case "rocket": {
      // Left & Right translucent tail fins
      [-1, 1].forEach((dir) => {
        shadeWetGlassPath(
          ctx,
          r * 0.5,
          colA,
          colB,
          () => {
            ctx.beginPath();
            ctx.moveTo(dir * r * 0.34, r * 0.18);
            ctx.lineTo(dir * r * 0.86, r * 0.52);
            ctx.lineTo(dir * r * 0.82, r * 0.84);
            ctx.lineTo(dir * r * 0.28, r * 0.68);
            ctx.closePath();
          },
          { fillAlpha: 0.58 }
        );
      });

      // Sleek vertical capsule body
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.04, r * 0.46, r * 0.94, 0, 0, Math.PI * 2);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.16,
          shineY: -r * 0.52,
          shineRx: r * 0.16,
          shineRy: r * 0.1,
          shineRot: -0.45,
        }
      );

      drawEyesOnBody(ctx, r, opts, -r * 0.22, 0.15);
      break;
    }

    /* ============================================================
       11. COPYWRITER — Crisp Jellico Fountain Pen Nib
    ============================================================ */
    case "pen": {
      ctx.save();
      ctx.rotate(0.14);
      // Collar base
      shadeWetGlassPath(
        ctx,
        r * 0.5,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.44, -r * 0.86, r * 0.88, r * 0.24, r * 0.1);
        },
        { shineX: -r * 0.14, shineY: -r * 0.78, shineRx: r * 0.22, shineRy: r * 0.04, shineRot: 0 }
      );
      // Pointed fountain pen nib blade
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.36, -r * 0.64);
          ctx.lineTo(r * 0.36, -r * 0.64);
          ctx.lineTo(r * 0.56, r * 0.14);
          ctx.quadraticCurveTo(r * 0.24, r * 0.68, 0, r * 0.96);
          ctx.quadraticCurveTo(-r * 0.24, r * 0.68, -r * 0.56, r * 0.14);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.22,
          shineY: -r * 0.28,
          shineRx: r * 0.14,
          shineRy: r * 0.22,
        }
      );

      // Ink slit & breather hole
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = Math.max(2, r * 0.055);
      ctx.beginPath();
      ctx.moveTo(0, r * 0.16);
      ctx.lineTo(0, r * 0.92);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(0, r * 0.14, r * 0.11, 0, Math.PI * 2);
      ctx.fill();

      drawEyesOnBody(ctx, r, opts, -r * 0.24, 0.14);
      ctx.restore();
      break;
    }

    /* ============================================================
       12. EMAIL / SMS / DESIGNER / GLOBAL / HEART / SEARCH / CORE
    ============================================================ */
    case "mail": {
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.92, -r * 0.66, r * 1.84, r * 1.32, r * 0.26);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.44,
          shineY: -r * 0.46,
          shineRx: r * 0.36,
          shineRy: r * 0.075,
        }
      );
      ctx.strokeStyle = "rgba(255,255,255,0.88)";
      ctx.lineWidth = Math.max(2.4, r * 0.075);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.4);
      ctx.lineTo(0, r * 0.22);
      ctx.lineTo(r * 0.72, -r * 0.4);
      ctx.stroke();
      drawEyesOnBody(ctx, r, opts, -r * 0.16, 0.18);
      break;
    }

    case "zap": {
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(r * 0.22, -r * 0.94);
          ctx.lineTo(-r * 0.68, r * 0.08);
          ctx.lineTo(-r * 0.04, r * 0.08);
          ctx.lineTo(-r * 0.22, r * 0.94);
          ctx.lineTo(r * 0.68, -r * 0.08);
          ctx.lineTo(r * 0.04, -r * 0.08);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.1,
          shineY: -r * 0.44,
          shineRx: r * 0.22,
          shineRy: r * 0.06,
        }
      );
      drawEyesOnBody(ctx, r, opts, -r * 0.12, 0.14);
      break;
    }

    case "heart": {
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(0, r * 0.88);
          ctx.bezierCurveTo(-r * 1.08, r * 0.26, -r * 1.12, -r * 0.74, -r * 0.44, -r * 0.78);
          ctx.bezierCurveTo(-r * 0.12, -r * 0.8, 0, -r * 0.48, 0, -r * 0.36);
          ctx.bezierCurveTo(0, -r * 0.48, r * 0.12, -r * 0.8, r * 0.44, -r * 0.78);
          ctx.bezierCurveTo(r * 1.12, -r * 0.74, r * 1.08, r * 0.26, 0, r * 0.88);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.42,
          shineY: -r * 0.42,
          shineRx: r * 0.24,
          shineRy: r * 0.08,
        }
      );
      drawEyesOnBody(ctx, r, opts, -r * 0.1, 0.18);
      break;
    }

    case "search": {
      // Diagonal handle
      ctx.save();
      ctx.rotate(Math.PI * 0.25);
      shadeWetGlassPath(
        ctx,
        r * 0.5,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(r * 0.46, -r * 0.14, r * 0.62, r * 0.28, r * 0.14);
        },
        { shineX: r * 0.76, shineY: -r * 0.06, shineRx: r * 0.16, shineRy: r * 0.04, shineRot: 0 }
      );
      ctx.restore();

      shadeWetGlassPath(
        ctx,
        r * 0.86,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(-r * 0.08, -r * 0.08, r * 0.78, 0, Math.PI * 2);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.38,
          shineY: -r * 0.44,
          shineRx: r * 0.28,
          shineRy: r * 0.075,
        }
      );
      drawEyesOnBody(ctx, r, opts, -r * 0.14, 0.17);
      break;
    }

    case "palette": {
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.88, Math.PI * 0.15, Math.PI * 1.92);
          ctx.quadraticCurveTo(r * 0.25, r * 0.18, r * 0.78, r * 0.38);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.38,
          shineY: -r * 0.44,
          shineRx: r * 0.3,
          shineRy: r * 0.08,
        }
      );
      [
        { x: -0.42, y: 0.22, c: "rgba(255,255,255,0.9)" },
        { x: 0, y: 0.48, c: "rgba(254,240,138,0.95)" },
        { x: 0.42, y: 0.22, c: "rgba(196,181,253,0.95)" },
      ].forEach((d) => {
        ctx.fillStyle = d.c;
        ctx.beginPath();
        ctx.arc(r * d.x, r * d.y, r * 0.13, 0, Math.PI * 2);
        ctx.fill();
      });
      drawEyesOnBody(ctx, r, opts, -r * 0.22, 0.16);
      break;
    }

    case "globe": {
      shadeWetGlassPath(
        ctx,
        r * 0.94,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.34,
          shineY: -r * 0.44,
          shineRx: r * 0.32,
          shineRy: r * 0.085,
        }
      );
      ctx.strokeStyle = "rgba(255,255,255,0.68)";
      ctx.lineWidth = Math.max(1.8, r * 0.06);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.42, r * 0.86, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.86, 0);
      ctx.lineTo(r * 0.86, 0);
      ctx.stroke();
      drawEyesOnBody(ctx, r, opts, -r * 0.14, 0.18);
      break;
    }

    case "crown":
    default: {
      // Smooth plump organic jelly sphere (used for core Cielora sphere in #team, #boss, #get)
      const pts: { x: number; y: number }[] = [];
      const count = 32;
      for (let i = 0; i < count; i++) {
        const theta = (i / count) * Math.PI * 2;
        const wob =
          (opts.wobbleDisp ? opts.wobbleDisp[i % opts.wobbleDisp.length] : 0) +
          (opts.reducedMotion ? 0 : Math.sin(theta * 3 + t * 2.1) * r * 0.025);
        let rad = r * 0.9 + wob;
        if (opts.dragPull && opts.dragPull.strength > 0) {
          const pullAngle = Math.atan2(opts.dragPull.dy, opts.dragPull.dx);
          const align = Math.cos(theta - pullAngle);
          if (align > 0.25) {
            rad += Math.pow(align, 2.2) * opts.dragPull.strength;
          }
        }
        pts.push({ x: Math.cos(theta) * rad, y: Math.sin(theta) * rad });
      }
      shadeWetGlassPath(
        ctx,
        r * 0.92,
        colA,
        colB,
        () => traceSmoothClosedPath(ctx, pts),
        {
          ...sharedShadeOpts,
          shineX: -r * 0.34,
          shineY: -r * 0.46,
          shineRx: r * 0.32,
          shineRy: r * 0.088,
        }
      );
      drawEyesOnBody(ctx, r, opts, -r * 0.12, 0.18);
      break;
    }
  }

  // Add subtle floating wet micro-droplets around main sculpted objects
  if (opts.showDroplets !== false && r >= 42) {
    drawTinySatelliteDrops(ctx, r, colA, colB, t);
  }

  ctx.restore();
}

export function drawSculptedJelly(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  opts: SculptedJellyOptions
) {
  if (radius <= 2 || (opts.opacity !== undefined && opts.opacity <= 0.01)) {
    return;
  }

  const sx = opts.scaleX ?? 1;
  const sy = opts.scaleY ?? 1;

  const rawBlend = clamp(opts.morphBlend ?? 0, 0, 1);
  const blend = rawBlend * rawBlend * (3 - 2 * rawBlend);
  const isMorphing =
    Boolean(opts.morphToIcon) &&
    opts.morphToIcon !== opts.icon &&
    blend > 0.01 &&
    blend < 0.99;

  // Stay strictly in the same spot (ek hi jagha per) and perform a 3D vertical-axis turnaround behind its back (piche ghumker)!
  const drawCx = cx;
  const drawCy = cy;

  ctx.save();
  if (opts.opacity !== undefined && opts.opacity < 1) {
    ctx.globalAlpha = opts.opacity;
  }

  // 1. Soft translucent ground shadow
  const shadowGrad = ctx.createRadialGradient(
    drawCx,
    drawCy + radius * 1.12 * sy,
    radius * 0.08,
    drawCx,
    drawCy + radius * 1.12 * sy,
    radius * 0.98
  );
  shadowGrad.addColorStop(0, rgbaCss(opts.colB, 0.25));
  shadowGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(
    drawCx,
    drawCy + radius * 1.1 * sy,
    radius * 0.84 * sx,
    radius * 0.2,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  ctx.translate(drawCx, drawCy);
  if (opts.tiltAngle) ctx.rotate(opts.tiltAngle);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);

  if (isMorphing && opts.morphToIcon) {
    if (opts.morphSpin && !opts.reducedMotion) {
      // True 3D Y-axis turnaround behind its back in one fixed spot!
      const theta = blend * Math.PI * 2;
      const cosT = Math.cos(theta);
      const turnX = Math.max(0.24, Math.abs(cosT));
      const facingBack = blend > 0.24 && blend < 0.76;
      const activeRole = blend < 0.5 ? opts.icon : opts.morphToIcon;
      const turnOpts: SculptedJellyOptions = {
        ...opts,
        showEyes: facingBack ? false : opts.showEyes,
        lookX: (opts.lookX ?? 0) + Math.sin(theta) * radius * 0.16,
      };
      ctx.scale(
        (cosT < 0 ? -1 : 1) * turnX,
        1 + Math.sin(blend * Math.PI) * 0.07
      );
      // Use clean glossy back profile sphere during peak sideways/back pass so asymmetry feels solid
      const roleToRender =
        blend > 0.36 && blend < 0.64 ? "crown" : activeRole;
      drawRoleSculpture(ctx, roleToRender, radius, turnOpts, drawCx, drawCy, 1);
    } else if (blend < 0.42) {
      const u = blend / 0.42;
      const su = u * u * (3 - 2 * u);
      const squishX = 1 + Math.sin(su * Math.PI) * 0.16;
      const squishY = 1 - Math.sin(su * Math.PI) * 0.12;
      const shrink = lerp(1, 0.62, su);
      ctx.scale(squishX * shrink, squishY * shrink);
      drawRoleSculpture(ctx, opts.icon, radius, opts, drawCx, drawCy, 1);
    } else if (blend <= 0.58) {
      const mid = (blend - 0.42) / 0.16;
      const pulse = 0.66 + Math.sin(mid * Math.PI) * 0.1;
      ctx.scale(pulse * 1.08, pulse * 0.94);
      drawRoleSculpture(ctx, "crown", radius, opts, drawCx, drawCy, 1);
    } else {
      const q = (blend - 0.58) / 0.42;
      const sq = q * q * (3 - 2 * q);
      const pop =
        sq < 0.68
          ? lerp(0.64, 1.07, sq / 0.68)
          : lerp(1.07, 1.0, (sq - 0.68) / 0.32);
      const squishX = 1 - Math.sin(sq * Math.PI) * 0.11;
      const squishY = 1 + Math.sin(sq * Math.PI) * 0.12;
      ctx.scale(squishX * pop, squishY * pop);
      drawRoleSculpture(ctx, opts.morphToIcon, radius, opts, drawCx, drawCy, 1);
    }
  } else {
    const finalIcon =
      opts.morphToIcon && blend >= 0.99 ? opts.morphToIcon : opts.icon;
    drawRoleSculpture(ctx, finalIcon, radius, opts, drawCx, drawCy, 1);
  }

  ctx.restore();
}
