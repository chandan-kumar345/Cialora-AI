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

/**
 * Soft luminous subsurface glow puddle behind each translucent jelly (matches Jellico's atmospheric scatter).
 */
export function drawJellyAura(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  colA: RgbTuple,
  alpha = 0.34
) {
  if (r <= 4 || alpha <= 0.01) return;
  ctx.save();
  const auraR = r * 1.95;
  const g = ctx.createRadialGradient(cx, cy + r * 0.08, r * 0.12, cx, cy + r * 0.08, auraR);
  g.addColorStop(0, rgbaCss(lerpRgb(colA, [255, 255, 255], 0.16), alpha));
  g.addColorStop(0.55, rgbaCss(colA, alpha * 0.38));
  g.addColorStop(1, rgbaCss(colA, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.08, auraR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Exact 2D circular-tangent metaball waist trace connecting Circle 1 & Circle 2
 * into a unified liquid bridge or seamless budding bud without overlap seams.
 */
export function traceMetaballBridgePath(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  v = 0.56,
  maxDistMultiplier = 1.65
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  const maxDist = (r1 + r2) * maxDistMultiplier;
  if (d <= Math.abs(r1 - r2) + 1 || d > maxDist) return false;

  let u1 = 0;
  let u2 = 0;
  if (d < r1 + r2) {
    u1 = Math.acos(clamp((r1 * r1 + d * d - r2 * r2) / (2 * r1 * d), -1, 1));
    u2 = Math.acos(clamp((r2 * r2 + d * d - r1 * r1) / (2 * r2 * d), -1, 1));
  }

  const angleBetween = Math.atan2(dy, dx);
  const maxSpread = Math.acos(clamp((r1 - r2) / d, -1, 1));

  const angle1a = angleBetween + u1 + (maxSpread - u1) * v;
  const angle1b = angleBetween - u1 - (maxSpread - u1) * v;
  const angle2a = angleBetween + Math.PI - u2 - (Math.PI - u2 - maxSpread) * v;
  const angle2b = angleBetween - Math.PI + u2 + (Math.PI - u2 - maxSpread) * v;

  const p1a = { x: x1 + Math.cos(angle1a) * r1, y: y1 + Math.sin(angle1a) * r1 };
  const p1b = { x: x1 + Math.cos(angle1b) * r1, y: y1 + Math.sin(angle1b) * r1 };
  const p2a = { x: x2 + Math.cos(angle2a) * r2, y: y2 + Math.sin(angle2a) * r2 };
  const p2b = { x: x2 + Math.cos(angle2b) * r2, y: y2 + Math.sin(angle2b) * r2 };

  const totalR = r1 + r2;
  const chord = Math.hypot(p1a.x - p2a.x, p1a.y - p2a.y);
  const d2Base = Math.min(v * 2.4, chord / Math.max(totalR, 1));
  const d2 = d2Base * Math.min(1, (d * 2) / Math.max(totalR, 1));
  const maxHandle = Math.max(2, chord * 0.44);
  const handle1 = Math.min(r1 * d2 * 0.85, maxHandle);
  const handle2 = Math.min(r2 * d2 * 0.85, maxHandle);

  ctx.beginPath();
  ctx.moveTo(p1a.x, p1a.y);
  ctx.bezierCurveTo(
    p1a.x + Math.cos(angle1a - Math.PI / 2) * handle1,
    p1a.y + Math.sin(angle1a - Math.PI / 2) * handle1,
    p2a.x + Math.cos(angle2a + Math.PI / 2) * handle2,
    p2a.y + Math.sin(angle2a + Math.PI / 2) * handle2,
    p2a.x,
    p2a.y
  );
  ctx.arc(x2, y2, r2, angle2a, angle2b, false);
  ctx.bezierCurveTo(
    p2b.x + Math.cos(angle2b - Math.PI / 2) * handle2,
    p2b.y + Math.sin(angle2b - Math.PI / 2) * handle2,
    p1b.x + Math.cos(angle1b + Math.PI / 2) * handle1,
    p1b.y + Math.sin(angle1b + Math.PI / 2) * handle1,
    p1b.x,
    p1b.y
  );
  ctx.arc(x1, y1, r1, angle1b, angle1a, false);
  ctx.closePath();
  return true;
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
  alpha = 0.84,
  colB?: RgbTuple
) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const maxSpan = (r1 + r2) * 1.9 + 210;
  // Never draw a stretched tether while one jelly is nested inside or overlapping the other
  // (prevents spiky bowtie/triangle shards during early fan-out and merge transitions).
  if (dist <= Math.abs(r1 - r2) + 10 || dist <= Math.max(r1, r2) * 0.48 || dist > maxSpan || alpha <= 0.01) {
    return;
  }

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const targetColB = colB ?? lerpRgb(col, [12, 6, 36], 0.25);

  if (traceMetaballBridgePath(ctx, x1, y1, r1 * 0.9, x2, y2, r2 * 0.9, 0.56, 1.9)) {
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, rgbaCss(lerpRgb(col, [255, 255, 255], 0.14), 0.84));
    grad.addColorStop(0.5, rgbaCss(lerpRgb(col, [255, 255, 255], 0.26), 0.72));
    grad.addColorStop(1, rgbaCss(targetColB, 0.86));
    ctx.fillStyle = grad;
    ctx.fill();

    const rimGrad = ctx.createLinearGradient(
      (x1 + x2) / 2,
      Math.min(y1, y2) - r1,
      (x1 + x2) / 2,
      Math.max(y1, y2) + r1
    );
    rimGrad.addColorStop(0, "rgba(255, 255, 255, 0.55)");
    rimGrad.addColorStop(0.6, "rgba(255, 255, 255, 0.16)");
    rimGrad.addColorStop(1, rgbaCss(lerpRgb(col, [255, 255, 255], 0.45), 0.3));
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = Math.max(1.2, Math.min(r1, r2) * 0.036);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Smooth elastic tether ONLY once the two jellies have actually separated past the metaball zone
  const metaOuter = (r1 + r2) * 0.9 * 1.9;
  if (dist < metaOuter) {
    ctx.restore();
    return;
  }

  const tetherSpan = Math.max(1, maxSpan - metaOuter);
  const stretchT = clamp((dist - metaOuter) / tetherSpan, 0, 1);
  // Smooth bell taper so tether fades smoothly at both boundaries with zero pop
  const tetherFade = Math.sin((1 - stretchT) * Math.PI * 0.5) * Math.sin(clamp(stretchT * 6, 0, 1) * Math.PI * 0.5);
  if (tetherFade <= 0.015) {
    ctx.restore();
    return;
  }

  const angle = Math.atan2(y2 - y1, x2 - x1);
  const perp = angle + Math.PI / 2;
  const pinch = clamp(1 - stretchT, 0.08, 0.72);
  const neck = Math.min(r1, r2) * 0.18 * pinch;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;

  ctx.globalAlpha *= tetherFade;

  const grad = ctx.createLinearGradient(x1, y1, x2, y2);
  grad.addColorStop(0, rgbaCss(col, 0.78));
  grad.addColorStop(0.5, rgbaCss(lerpRgb(col, [255, 255, 255], 0.28), 0.68));
  grad.addColorStop(1, rgbaCss(col, 0.78));
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(x1 + Math.cos(perp) * r1 * 0.22, y1 + Math.sin(perp) * r1 * 0.22);
  ctx.quadraticCurveTo(
    mx + Math.cos(perp) * neck,
    my + Math.sin(perp) * neck,
    x2 + Math.cos(perp) * r2 * 0.22,
    y2 + Math.sin(perp) * r2 * 0.22
  );
  ctx.lineTo(x2 - Math.cos(perp) * r2 * 0.22, y2 - Math.sin(perp) * r2 * 0.22);
  ctx.quadraticCurveTo(
    mx - Math.cos(perp) * neck,
    my - Math.sin(perp) * neck,
    x1 - Math.cos(perp) * r1 * 0.22,
    y1 - Math.sin(perp) * r1 * 0.22
  );
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
  ctx.lineWidth = Math.max(1.2, neck * 0.3);
  ctx.beginPath();
  ctx.moveTo(x1 + Math.cos(perp) * r1 * 0.08, y1 + Math.sin(perp) * r1 * 0.08);
  ctx.quadraticCurveTo(
    mx + Math.cos(perp) * neck * 0.25,
    my + Math.sin(perp) * neck * 0.25,
    x2 + Math.cos(perp) * r2 * 0.08,
    y2 + Math.sin(perp) * r2 * 0.08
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
  /** Contour-hugging curved specular highlight arc */
  curvedSphereArc?: boolean;
  /** Optional custom aura opacity (0 disables aura halo) */
  auraOpacity?: number;
}

/**
 * Volumetric 3D Gelatin Shading Pipeline for ANY closed path currently traced on ctx.
 * Uses multi-layer translucent pigment absorption, lens magnification of background
 * wordmark, transmitted bottom caustic bounce, internal micro-bubbles, and directional
 * Fresnel glass rims (without uniform flat white sticker outlines).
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
    curvedArc?: boolean;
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
  const alphaTop = opts.fillAlpha ?? 0.95;
  const alphaBot = Math.min(1.0, alphaTop + 0.04);

  traceFn();
  const bodyGrad = ctx.createRadialGradient(
    -r * 0.28,
    -r * 0.36,
    r * 0.06,
    r * 0.12,
    r * 0.18,
    r * 1.25
  );
  bodyGrad.addColorStop(
    0,
    rgbaCss(lerpRgb(colA, [255, 255, 255], 0.08), alphaTop)
  );
  bodyGrad.addColorStop(0.42, rgbaCss(colA, 0.98));
  bodyGrad.addColorStop(0.84, rgbaCss(colB, alphaBot));
  bodyGrad.addColorStop(
    1,
    rgbaCss(lerpRgb(colB, [0, 0, 0], 0.18), 0.99)
  );
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  ctx.save();
  traceFn();
  ctx.clip();

  // Optical lens magnification + subtle displacement of giant background word behind jelly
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
    ctx.font = `900 ${opts.wordFontSize * 1.11}px "Bagel Fat One", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lx = (opts.lookX || 0) * -0.5;
    const ly = (opts.lookY || 0) * -0.4;
    ctx.fillStyle = rgbaCss(lerpRgb(colA, [255, 255, 255], 0.72), 0.24);
    ctx.fillText(
      opts.refractedWord,
      opts.wordCenterX + lx + 2.5,
      opts.wordCenterY + ly + 2.5
    );
    ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
    ctx.fillText(
      opts.refractedWord,
      opts.wordCenterX + lx,
      opts.wordCenterY + ly
    );
    ctx.restore();
  }

  // Deep subsurface bottom-right bounce caustic (concentrated refracted light out base)
  const caustic = ctx.createRadialGradient(
    r * 0.26,
    r * 0.56,
    r * 0.04,
    r * 0.24,
    r * 0.5,
    r * 0.85
  );
  caustic.addColorStop(0, rgbaCss(lerpRgb(colA, [255, 255, 255], 0.76), 0.52));
  caustic.addColorStop(0.5, rgbaCss(lerpRgb(colA, [255, 255, 255], 0.45), 0.16));
  caustic.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = caustic;
  ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 3.2);

  // Subtle internal gelatin depth rim (pigment thickness)
  traceFn();
  ctx.lineWidth = Math.max(4, r * 0.13);
  ctx.strokeStyle = rgbaCss(colB, 0.22);
  ctx.stroke();

  // Soft directional inner Fresnel glass rim (top lit, bottom caustics, zero chalky outline)
  const innerFresnel = ctx.createLinearGradient(-r * 0.9, -r * 0.9, r * 0.9, r * 0.9);
  innerFresnel.addColorStop(0, "rgba(255, 255, 255, 0.78)");
  innerFresnel.addColorStop(0.42, "rgba(255, 255, 255, 0.12)");
  innerFresnel.addColorStop(0.85, rgbaCss(lerpRgb(colA, [255, 255, 255], 0.7), 0.36));
  innerFresnel.addColorStop(1, "rgba(255, 255, 255, 0.65)");
  traceFn();
  ctx.lineWidth = Math.max(2.2, r * 0.068);
  ctx.strokeStyle = innerFresnel;
  ctx.stroke();

  // Suspended micro air-bubble inclusions inside larger gelatin sculptures
  if (r >= 44) {
    [
      { x: r * 0.38, y: r * 0.32, rad: Math.max(2.2, r * 0.042) },
      { x: r * 0.48, y: r * 0.18, rad: Math.max(1.5, r * 0.025) },
    ].forEach((b) => {
      ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
      ctx.beginPath();
      ctx.arc(b.x - b.rad * 0.28, b.y - b.rad * 0.28, b.rad * 0.34, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Specular highlights: Jellico signature chunky curved softbox window bar vs tapered lens bar
  if (opts.curvedArc) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.96)";
    ctx.lineWidth = Math.max(4, r * 0.125);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.7, -Math.PI * 0.72, -Math.PI * 0.36);
    ctx.stroke();

    // Small crisp companion softbox glint dot
    ctx.lineWidth = Math.max(2.6, r * 0.068);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.7, -Math.PI * 0.28, -Math.PI * 0.23);
    ctx.stroke();
    ctx.restore();
  } else {
    const sxPos = opts.shineX ?? -r * 0.34;
    const syPos = opts.shineY ?? -r * 0.46;
    const srx = opts.shineRx ?? r * 0.34;
    const sry = opts.shineRy ?? r * 0.088;
    const srot = opts.shineRot ?? -0.5;

    ctx.save();
    ctx.translate(sxPos, syPos);
    ctx.rotate(srot);
    const spec = ctx.createLinearGradient(-srx, 0, srx, 0);
    spec.addColorStop(0, "rgba(255,255,255,0.16)");
    spec.addColorStop(0.5, "rgba(255,255,255,0.98)");
    spec.addColorStop(1, "rgba(255,255,255,0.16)");
    ctx.fillStyle = spec;
    ctx.beginPath();
    ctx.ellipse(0, 0, srx, sry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.96)";
    ctx.beginPath();
    ctx.ellipse(0, -sry * 0.14, srx * 0.62, sry * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.ellipse(
      sxPos + srx * 0.96,
      syPos - sry * 0.85,
      Math.max(2.0, r * 0.056),
      Math.max(1.4, r * 0.032),
      -0.3,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  ctx.restore();

  // Subtle directional crystal edge (strongest at top-left, soft & tinted at base)
  const edgeGrad = ctx.createLinearGradient(-r, -r, r, r);
  edgeGrad.addColorStop(0, "rgba(255, 255, 255, 0.72)");
  edgeGrad.addColorStop(0.55, "rgba(255, 255, 255, 0.18)");
  edgeGrad.addColorStop(1, "rgba(255, 255, 255, 0.42)");
  traceFn();
  ctx.lineWidth = Math.max(1.1, r * 0.018);
  ctx.strokeStyle = edgeGrad;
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
  const lx = clamp(opts.lookX ?? 0, -r * 0.12, r * 0.12);
  const ly = baseY + clamp(opts.lookY ?? 0, -r * 0.1, r * 0.1);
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
       2. VIRAL REELS — Exact Jellico Paintbrush (diagonal handle + teardrop bristles)
    ============================================================ */
    case "reels": {
      ctx.save();
      ctx.rotate(0.46);
      // Tapered glossy handle rising up-right
      shadeWetGlassPath(
        ctx,
        r * 0.65,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.08, -r * 0.88);
          ctx.quadraticCurveTo(0, -r * 0.96, r * 0.08, -r * 0.88);
          ctx.lineTo(r * 0.16, r * 0.04);
          ctx.lineTo(-r * 0.16, r * 0.04);
          ctx.closePath();
        },
        { shineX: -r * 0.06, shineY: -r * 0.42, shineRx: r * 0.055, shineRy: r * 0.34, shineRot: 0 }
      );
      // Ferrule collar
      shadeWetGlassPath(
        ctx,
        r * 0.3,
        lerpRgb(colA, [255, 255, 255], 0.25),
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.18, -r * 0.04, r * 0.36, r * 0.18, r * 0.06);
        },
        { shineX: -r * 0.06, shineY: r * 0.02, shineRx: r * 0.1, shineRy: r * 0.03, shineRot: 0 }
      );
      // Plump teardrop brush head pointing down-left
      shadeWetGlassPath(
        ctx,
        r * 0.72,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.18, r * 0.12);
          ctx.bezierCurveTo(-r * 0.34, r * 0.44, -r * 0.22, r * 0.84, 0, r * 0.94);
          ctx.bezierCurveTo(r * 0.22, r * 0.84, r * 0.34, r * 0.44, r * 0.18, r * 0.12);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.1,
          shineY: r * 0.38,
          shineRx: r * 0.08,
          shineRy: r * 0.22,
          shineRot: 0,
        }
      );
      drawEyesOnBody(ctx, r, opts, -r * 0.28, 0.11);
      ctx.restore();
      break;
    }

    /* ============================================================
       3. ADS RUN — Exact Jellico Tall Calculator with 3×3 Glossy Dimples
    ============================================================ */
    case "ads": {
      ctx.save();
      ctx.rotate(-0.08);
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.6, -r * 0.84, r * 1.2, r * 1.68, r * 0.2);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.18,
          shineY: -r * 0.72,
          shineRx: r * 0.34,
          shineRy: r * 0.055,
          shineRot: 0,
        }
      );
      ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
      ctx.beginPath();
      ctx.roundRect(-r * 0.42, -r * 0.2, r * 0.84, r * 0.075, r * 0.04);
      ctx.fill();
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const bx = (col - 1) * 0.31;
          const by = 0.08 + row * 0.26;
          ctx.fillStyle = "rgba(255,255,255,0.42)";
          ctx.beginPath();
          ctx.ellipse(r * bx, r * by, r * 0.1, r * 0.075, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          ctx.beginPath();
          ctx.ellipse(r * (bx - 0.02), r * (by - 0.02), r * 0.05, r * 0.028, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      drawEyesOnBody(ctx, r, opts, -r * 0.44, 0.15);
      ctx.restore();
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
       5. LEADS — Exact Jellico 3-People Cluster (HR Shape!)
    ============================================================ */
    case "leads": {
      // Back-left & back-right smaller people
      [-0.56, 0.56].forEach((ox) => {
        ctx.save();
        ctx.translate(r * ox, r * 0.06);
        shadeWetGlassPath(
          ctx,
          r * 0.38,
          colA,
          colB,
          () => {
            ctx.beginPath();
            ctx.arc(0, r * 0.42, r * 0.34, Math.PI, 0, false);
            ctx.closePath();
          },
          { shineX: -r * 0.12, shineY: r * 0.24, shineRx: r * 0.12, shineRy: r * 0.045, shineRot: -0.35 }
        );
        ctx.translate(0, -r * 0.16);
        shadeWetGlassPath(
          ctx,
          r * 0.24,
          colA,
          colB,
          () => {
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
          },
          { curvedArc: true }
        );
        ctx.restore();
      });

      // Center large glossy person dome torso + head sphere
      shadeWetGlassPath(
        ctx,
        r * 0.56,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(0, r * 0.58, r * 0.5, Math.PI, 0, false);
          ctx.closePath();
        },
        { shineX: -r * 0.16, shineY: r * 0.28, shineRx: r * 0.18, shineRy: r * 0.065, shineRot: -0.4 }
      );
      ctx.save();
      ctx.translate(0, -r * 0.24);
      shadeWetGlassPath(
        ctx,
        r * 0.36,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        },
        { ...sharedShadeOpts, curvedArc: true }
      );
      drawEyesOnBody(ctx, r, opts, -r * 0.02, 0.12);
      ctx.restore();
      break;
    }

    /* ============================================================
       6. MESSAGING — Exact Jellico Support Headset + Boom Mic
    ============================================================ */
    case "message": {
      // Overhead arched headband
      ctx.save();
      ctx.strokeStyle = rgbaCss(lerpRgb(colA, [255, 255, 255], 0.18), 0.92);
      ctx.lineWidth = Math.max(4, r * 0.18);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.74, Math.PI * 1.04, Math.PI * 1.96);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = Math.max(1.8, r * 0.055);
      ctx.beginPath();
      ctx.arc(0, -r * 0.04, r * 0.76, Math.PI * 1.18, Math.PI * 1.56);
      ctx.stroke();
      ctx.restore();

      // Chunky earcups on left & right
      [-0.72, 0.72].forEach((ox) => {
        shadeWetGlassPath(
          ctx,
          r * 0.36,
          colA,
          colB,
          () => {
            ctx.beginPath();
            ctx.roundRect(r * ox - r * 0.15, -r * 0.24, r * 0.3, r * 0.56, r * 0.14);
          },
          { shineX: r * ox - r * 0.04, shineY: -r * 0.1, shineRx: r * 0.06, shineRy: r * 0.14, shineRot: 0 }
        );
      });

      // Plump glossy center sphere head
      shadeWetGlassPath(
        ctx,
        r * 0.62,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(0, r * 0.02, r * 0.58, 0, Math.PI * 2);
        },
        { ...sharedShadeOpts, curvedArc: true }
      );

      // Curved boom mic arm from left earcup to chin
      ctx.save();
      ctx.strokeStyle = rgbaCss(lerpRgb(colA, [255, 255, 255], 0.1), 0.9);
      ctx.lineWidth = Math.max(3, r * 0.11);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, r * 0.22);
      ctx.quadraticCurveTo(-r * 0.62, r * 0.72, -r * 0.12, r * 0.72);
      ctx.stroke();
      ctx.restore();

      shadeWetGlassPath(
        ctx,
        r * 0.2,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.ellipse(-r * 0.06, r * 0.72, r * 0.18, r * 0.11, 0, 0, Math.PI * 2);
        },
        { shineX: -r * 0.1, shineY: r * 0.68, shineRx: r * 0.08, shineRy: r * 0.035, shineRot: 0 }
      );

      drawEyesOnBody(ctx, r, opts, -r * 0.02, 0.15);
      break;
    }

    /* ============================================================
       7. PROMOTION — Exact Jellico Scales of Justice
    ============================================================ */
    case "promotion": {
      // Base pedestal bar
      shadeWetGlassPath(
        ctx,
        r * 0.5,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.44, r * 0.58, r * 0.88, r * 0.2, r * 0.09);
        },
        { shineX: -r * 0.18, shineY: r * 0.64, shineRx: r * 0.22, shineRy: r * 0.035, shineRot: 0 }
      );
      // Central pillar + horizontal crossbar
      shadeWetGlassPath(
        ctx,
        r * 0.6,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.085, -r * 0.48, r * 0.17, r * 1.12, r * 0.08);
          ctx.roundRect(-r * 0.68, -r * 0.48, r * 1.36, r * 0.14, r * 0.07);
        },
        { shineX: -r * 0.26, shineY: -r * 0.43, shineRx: r * 0.28, shineRy: r * 0.035, shineRot: 0 }
      );
      // Left & Right hanging stems + plump scale bowls
      [-0.64, 0.64].forEach((ox) => {
        ctx.strokeStyle = rgbaCss(lerpRgb(colA, [255, 255, 255], 0.24), 0.88);
        ctx.lineWidth = Math.max(2.2, r * 0.06);
        ctx.beginPath();
        ctx.moveTo(r * ox, -r * 0.42);
        ctx.lineTo(r * ox, r * 0.08);
        ctx.stroke();

        ctx.save();
        ctx.translate(r * ox, r * 0.12);
        shadeWetGlassPath(
          ctx,
          r * 0.34,
          colA,
          colB,
          () => {
            ctx.beginPath();
            ctx.ellipse(0, 0, r * 0.32, r * 0.17, 0, 0, Math.PI * 2);
          },
          { shineX: -r * 0.1, shineY: -r * 0.06, shineRx: r * 0.14, shineRy: r * 0.045, shineRot: 0 }
        );
        ctx.restore();
      });
      // Top sphere head with eyes
      ctx.save();
      ctx.translate(0, -r * 0.56);
      shadeWetGlassPath(
        ctx,
        r * 0.28,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
        },
        { ...sharedShadeOpts, curvedArc: true }
      );
      drawEyesOnBody(ctx, r, opts, -r * 0.02, 0.11);
      ctx.restore();
      break;
    }

    /* ============================================================
       8. ANALYTICS — Exact Jellico Rising 3-Bar Chart (unified base + 3 ascending bars)
    ============================================================ */
    case "chart": {
      ctx.save();
      // Unified silhouette: rounded base platform fused cleanly with 3 ascending rounded bars
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          // Start bottom-left of base platform
          ctx.moveTo(-r * 0.68, r * 0.78);
          ctx.quadraticCurveTo(-r * 0.86, r * 0.78, -r * 0.86, r * 0.58);
          // Up outer left side of Bar 1 (short)
          ctx.lineTo(-r * 0.86, r * 0.14);
          ctx.quadraticCurveTo(-r * 0.86, -r * 0.04, -r * 0.68, -r * 0.04);
          ctx.lineTo(-r * 0.52, -r * 0.04);
          ctx.quadraticCurveTo(-r * 0.36, -r * 0.04, -r * 0.36, r * 0.14);
          ctx.lineTo(-r * 0.36, r * 0.46);
          ctx.lineTo(-r * 0.24, r * 0.46);
          // Up Bar 2 (medium)
          ctx.lineTo(-r * 0.24, -r * 0.26);
          ctx.quadraticCurveTo(-r * 0.24, -r * 0.44, -r * 0.06, -r * 0.44);
          ctx.lineTo(r * 0.06, -r * 0.44);
          ctx.quadraticCurveTo(r * 0.24, -r * 0.44, r * 0.24, -r * 0.26);
          ctx.lineTo(r * 0.24, r * 0.46);
          ctx.lineTo(r * 0.36, r * 0.46);
          // Up Bar 3 (tallest)
          ctx.lineTo(r * 0.36, -r * 0.66);
          ctx.quadraticCurveTo(r * 0.36, -r * 0.84, r * 0.54, -r * 0.84);
          ctx.lineTo(r * 0.68, -r * 0.84);
          ctx.quadraticCurveTo(r * 0.86, -r * 0.84, r * 0.86, -r * 0.66);
          // Down outer right side to base bottom-right
          ctx.lineTo(r * 0.86, r * 0.58);
          ctx.quadraticCurveTo(r * 0.86, r * 0.78, r * 0.68, r * 0.78);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: r * 0.56,
          shineY: -r * 0.66,
          shineRx: r * 0.18,
          shineRy: r * 0.055,
          shineRot: 0,
        }
      );
      // Individual chunky glossy top sheen bars for Bar 1 & Bar 2
      ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
      ctx.beginPath();
      ctx.roundRect(-r * 0.72, r * 0.05, r * 0.24, r * 0.075, r * 0.04);
      ctx.roundRect(-r * 0.12, -r * 0.35, r * 0.24, r * 0.075, r * 0.04);
      ctx.fill();

      // Eyes centered neatly inside the tallest right bar
      ctx.save();
      ctx.translate(r * 0.61, 0);
      drawEyesOnBody(ctx, r, opts, -r * 0.42, 0.11);
      ctx.restore();
      ctx.restore();
      break;
    }

    /* ============================================================
       9. SOCIAL STUDIO — Exact Jellico Calendar Tablet with 2 Rings + 4×2 Pills
    ============================================================ */
    case "social":
    case "bot": {
      // Twin top pill binding loops
      [-0.36, 0.36].forEach((ox) => {
        shadeWetGlassPath(
          ctx,
          r * 0.28,
          colA,
          colB,
          () => {
            ctx.beginPath();
            ctx.roundRect(r * ox - r * 0.09, -r * 0.84, r * 0.18, r * 0.36, r * 0.09);
          },
          { shineX: r * ox - r * 0.02, shineY: -r * 0.72, shineRx: r * 0.04, shineRy: r * 0.08, shineRot: 0 }
        );
      });
      // Main rounded glossy tablet body
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.78, -r * 0.62, r * 1.56, r * 1.38, r * 0.22);
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.34,
          shineY: -r * 0.48,
          shineRx: r * 0.34,
          shineRy: r * 0.055,
          shineRot: 0,
        }
      );
      // Horizontal header groove
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.beginPath();
      ctx.roundRect(-r * 0.62, -r * 0.34, r * 1.24, r * 0.065, r * 0.03);
      ctx.fill();
      // 4×2 raised pill blocks
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          const bx = (col - 1.5) * 0.3;
          const by = 0.28 + row * 0.24;
          ctx.fillStyle = "rgba(255,255,255,0.46)";
          ctx.beginPath();
          ctx.roundRect(r * bx - r * 0.09, r * by - r * 0.045, r * 0.18, r * 0.09, r * 0.045);
          ctx.fill();
        }
      }
      drawEyesOnBody(ctx, r, opts, -r * 0.08, 0.16);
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
       12. EMAIL (Curved Handset) / SMS (Whistle) / DESIGNER (Nib) / GLOBAL (GradCap) / RETENTION (Magnifier) / CHECK
    ============================================================ */
    case "mail": {
      // Exact Jellico curved telephone handset!
      ctx.save();
      ctx.rotate(-0.66);
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.82, -r * 0.32);
          ctx.quadraticCurveTo(-r * 0.82, -r * 0.56, -r * 0.52, -r * 0.56);
          ctx.lineTo(-r * 0.34, -r * 0.56);
          ctx.quadraticCurveTo(-r * 0.22, -r * 0.56, -r * 0.22, -r * 0.34);
          ctx.lineTo(-r * 0.22, -r * 0.08);
          ctx.quadraticCurveTo(0, r * 0.02, r * 0.22, -r * 0.08);
          ctx.lineTo(r * 0.22, -r * 0.34);
          ctx.quadraticCurveTo(r * 0.22, -r * 0.56, r * 0.34, -r * 0.56);
          ctx.lineTo(r * 0.52, -r * 0.56);
          ctx.quadraticCurveTo(r * 0.82, -r * 0.56, r * 0.82, -r * 0.32);
          ctx.lineTo(r * 0.82, r * 0.02);
          ctx.quadraticCurveTo(r * 0.82, r * 0.52, 0, r * 0.52);
          ctx.quadraticCurveTo(-r * 0.82, r * 0.52, -r * 0.82, r * 0.02);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.56,
          shineY: -r * 0.36,
          shineRx: r * 0.16,
          shineRy: r * 0.06,
          shineRot: 0,
        }
      );
      drawEyesOnBody(ctx, r, opts, r * 0.18, 0.13);
      ctx.restore();
      break;
    }

    case "zap": {
      // Exact Jellico Whistle!
      ctx.save();
      // Left hollow lanyard loop
      ctx.strokeStyle = rgbaCss(lerpRgb(colA, [255, 255, 255], 0.25), 0.9);
      ctx.lineWidth = Math.max(3, r * 0.11);
      ctx.beginPath();
      ctx.arc(-r * 0.72, -r * 0.2, r * 0.18, 0, Math.PI * 2);
      ctx.stroke();

      // Whistle mouthpiece + plump drum
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(r * 0.04, -r * 0.42, r * 0.78, r * 0.3, r * 0.1);
          ctx.moveTo(r * 0.34, r * 0.06);
          ctx.arc(-r * 0.16, r * 0.06, r * 0.52, 0, Math.PI * 2);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.34,
          shineY: -r * 0.24,
          shineRx: r * 0.22,
          shineRy: r * 0.065,
        }
      );
      ctx.translate(-r * 0.16, 0);
      drawEyesOnBody(ctx, r, opts, r * 0.06, 0.15);
      ctx.restore();
      break;
    }

    case "heart":
    case "search": {
      // Exact Jellico Magnifying Glass!
      ctx.save();
      ctx.rotate(Math.PI * 0.24);
      shadeWetGlassPath(
        ctx,
        r * 0.5,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(r * 0.44, -r * 0.15, r * 0.66, r * 0.3, r * 0.15);
        },
        { shineX: r * 0.76, shineY: -r * 0.05, shineRx: r * 0.18, shineRy: r * 0.045, shineRot: 0 }
      );
      ctx.restore();

      shadeWetGlassPath(
        ctx,
        r * 0.72,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(-r * 0.1, -r * 0.1, r * 0.66, 0, Math.PI * 2);
        },
        { ...sharedShadeOpts, curvedArc: true }
      );
      ctx.save();
      ctx.translate(-r * 0.1, -r * 0.1);
      drawEyesOnBody(ctx, r, opts, -r * 0.02, 0.17);
      ctx.restore();
      break;
    }

    case "palette": {
      // Fountain pen nib alias matching Designer!
      ctx.save();
      ctx.rotate(0.14);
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

    case "globe": {
      // Exact Jellico Graduation Cap + hanging teardrop tassel!
      // Tapered cap base
      shadeWetGlassPath(
        ctx,
        r * 0.68,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.44, -r * 0.06);
          ctx.lineTo(r * 0.44, -r * 0.06);
          ctx.lineTo(r * 0.52, r * 0.58);
          ctx.quadraticCurveTo(0, r * 0.72, -r * 0.52, r * 0.58);
          ctx.closePath();
        },
        { ...sharedShadeOpts, shineX: -r * 0.26, shineY: r * 0.26, shineRx: r * 0.12, shineRy: r * 0.18, shineRot: 0 }
      );
      // Draped tassel cord + teardrop bead on right
      ctx.strokeStyle = rgbaCss(lerpRgb(colA, [255, 255, 255], 0.2), 0.9);
      ctx.lineWidth = Math.max(2.5, r * 0.065);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.36);
      ctx.lineTo(r * 0.62, -r * 0.22);
      ctx.lineTo(r * 0.62, r * 0.32);
      ctx.stroke();
      shadeWetGlassPath(
        ctx,
        r * 0.22,
        lerpRgb(colA, [255, 255, 255], 0.15),
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(r * 0.62, r * 0.26);
          ctx.quadraticCurveTo(r * 0.78, r * 0.58, r * 0.62, r * 0.72);
          ctx.quadraticCurveTo(r * 0.46, r * 0.58, r * 0.62, r * 0.26);
          ctx.closePath();
        },
        { shineX: r * 0.58, shineY: r * 0.48, shineRx: r * 0.04, shineRy: r * 0.08, shineRot: 0 }
      );
      // Beveled diamond mortarboard top
      shadeWetGlassPath(
        ctx,
        r * 0.9,
        lerpRgb(colA, [255, 255, 255], 0.1),
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.66);
          ctx.lineTo(r * 0.88, -r * 0.32);
          ctx.lineTo(0, r * 0.02);
          ctx.lineTo(-r * 0.88, -r * 0.32);
          ctx.closePath();
        },
        { shineX: -r * 0.28, shineY: -r * 0.42, shineRx: r * 0.3, shineRy: r * 0.06, shineRot: -0.35 }
      );
      drawEyesOnBody(ctx, r, opts, r * 0.26, 0.14);
      break;
    }

    case "check": {
      // Exact Jellico thick rounded glossy 3D checkmark!
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.74, -r * 0.08);
          ctx.quadraticCurveTo(-r * 0.56, -r * 0.26, -r * 0.38, -r * 0.1);
          ctx.lineTo(-r * 0.16, r * 0.16);
          ctx.lineTo(r * 0.44, -r * 0.62);
          ctx.quadraticCurveTo(r * 0.62, -r * 0.8, r * 0.8, -r * 0.62);
          ctx.quadraticCurveTo(r * 0.94, -r * 0.44, r * 0.78, -r * 0.26);
          ctx.lineTo(r * 0.02, r * 0.74);
          ctx.quadraticCurveTo(-r * 0.16, r * 0.9, -r * 0.36, r * 0.72);
          ctx.lineTo(-r * 0.76, r * 0.26);
          ctx.quadraticCurveTo(-r * 0.9, r * 0.08, -r * 0.74, -r * 0.08);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: r * 0.5,
          shineY: -r * 0.48,
          shineRx: r * 0.18,
          shineRy: r * 0.075,
          shineRot: -0.78,
        }
      );
      ctx.translate(-r * 0.14, 0);
      drawEyesOnBody(ctx, r, { ...opts, eyesHappy: true }, r * 0.34, 0.14);
      ctx.restore();
      break;
    }

    case "pencil": {
      ctx.save();
      ctx.rotate(0.2);

      // Glossy top eraser cap
      shadeWetGlassPath(
        ctx,
        r * 0.45,
        lerpRgb(colA, [255, 255, 255], 0.25),
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.26, -r * 0.96, r * 0.52, r * 0.34, r * 0.16);
        },
        { shineX: -r * 0.1, shineY: -r * 0.86, shineRx: r * 0.14, shineRy: r * 0.04, shineRot: 0 }
      );

      // Main chamfered translucent 3D pencil body + tapered tip
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.roundRect(-r * 0.28, -r * 0.68, r * 0.56, r * 1.18, r * 0.12);
          ctx.moveTo(-r * 0.28, r * 0.42);
          ctx.lineTo(r * 0.28, r * 0.42);
          ctx.lineTo(0, r * 0.98);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          shineX: -r * 0.12,
          shineY: -r * 0.32,
          shineRx: r * 0.075,
          shineRy: r * 0.32,
          shineRot: 0,
        }
      );

      drawEyesOnBody(ctx, r, opts, -r * 0.34, 0.11);
      ctx.restore();
      break;
    }

    case "question": {
      ctx.save();
      // Glossy 3D floating bottom sphere dot (translated to origin so shading + specular center cleanly!)
      ctx.save();
      ctx.translate(0, r * 0.72);
      shadeWetGlassPath(
        ctx,
        r * 0.24,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.21, 0, Math.PI * 2);
        },
        { curvedArc: true, fillAlpha: 0.82 }
      );
      ctx.restore();

      // Glossy sculpted `?` question curve with plump tubular silhouette
      shadeWetGlassPath(
        ctx,
        r,
        colA,
        colB,
        () => {
          ctx.beginPath();
          ctx.moveTo(-r * 0.48, -r * 0.34);
          ctx.bezierCurveTo(-r * 0.52, -r * 0.9, r * 0.62, -r * 0.96, r * 0.64, -r * 0.32);
          ctx.bezierCurveTo(r * 0.66, r * 0.06, r * 0.19, r * 0.14, r * 0.19, r * 0.34);
          ctx.arc(0, r * 0.34, r * 0.19, 0, Math.PI, false);
          ctx.bezierCurveTo(-r * 0.19, -r * 0.06, r * 0.24, -r * 0.12, r * 0.24, -r * 0.34);
          ctx.bezierCurveTo(r * 0.24, -r * 0.54, -r * 0.11, -r * 0.54, -r * 0.13, -r * 0.34);
          ctx.arc(-r * 0.305, -r * 0.345, r * 0.175, 0, Math.PI, false);
          ctx.closePath();
        },
        {
          ...sharedShadeOpts,
          fillAlpha: 0.8,
          shineX: -r * 0.16,
          shineY: -r * 0.62,
          shineRx: r * 0.3,
          shineRy: r * 0.072,
          shineRot: -0.22,
        }
      );

      ctx.translate(r * 0.08, 0);
      drawEyesOnBody(ctx, r, opts, -r * 0.56, 0.13);
      ctx.restore();
      break;
    }

    case "crown":
    default: {
      // Smooth plump organic jelly sphere (Jellico iconic glossy translucent sphere!)
      const hasPull = Boolean(opts.dragPull && opts.dragPull.strength > 0);
      const pts: { x: number; y: number }[] = [];
      const count = 32;
      for (let i = 0; i < count; i++) {
        const theta = (i / count) * Math.PI * 2;
        const wob =
          (opts.wobbleDisp ? opts.wobbleDisp[i % opts.wobbleDisp.length] : 0) +
          (opts.reducedMotion ? 0 : Math.sin(theta * 3 + t * 2.1) * r * 0.02);
        let rad = r * 0.92 + wob;
        if (opts.dragPull && opts.dragPull.strength > 0) {
          const pullAngle = Math.atan2(opts.dragPull.dy, opts.dragPull.dx);
          const align = Math.cos(theta - pullAngle);
          if (align > 0.22) {
            rad += Math.pow(align, 2.1) * opts.dragPull.strength;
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
          curvedArc: !hasPull,
          shineX: -r * 0.34,
          shineY: -r * 0.46,
          shineRx: r * 0.32,
          shineRy: r * 0.088,
        }
      );
      drawEyesOnBody(ctx, r, opts, -r * 0.06, 0.175);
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

  // Jelly aura intentionally removed for a crisp gelatin silhouette against the solid pastel backdrop

  ctx.translate(drawCx, drawCy);
  if (opts.tiltAngle) ctx.rotate(opts.tiltAngle);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);

  if (isMorphing && opts.morphToIcon) {
    if (opts.morphSpin && !opts.reducedMotion) {
      // Single smooth 180° edge-on turnaround — swaps shape ONCE at exact edge-on midpoint (blend = 0.5)
      const theta = blend * Math.PI;
      const cosT = Math.cos(theta);
      const turnScaleX = Math.max(0.18, Math.abs(cosT));
      const settleBump =
        blend > 0.5 ? Math.sin((blend - 0.5) * Math.PI * 2) * 0.04 : 0;
      const turnScaleY = 1 + Math.sin(blend * Math.PI) * 0.08 + settleBump;
      const isEdgePass = blend > 0.32 && blend < 0.68;
      const activeRole = blend < 0.5 ? opts.icon : opts.morphToIcon;
      const turnOpts: SculptedJellyOptions = {
        ...opts,
        showEyes: isEdgePass ? false : opts.showEyes,
        lookX: (opts.lookX ?? 0) + (blend < 0.5 ? blend : blend - 1) * radius * 0.14,
      };
      ctx.scale(turnScaleX, turnScaleY);
      drawRoleSculpture(ctx, activeRole, radius, turnOpts, drawCx, drawCy, 1);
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
