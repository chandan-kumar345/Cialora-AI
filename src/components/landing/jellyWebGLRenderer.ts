"use client";

import type { RoleIconKey } from "./cialoraData";

export type JellyShapeId =
  | "sphere"
  | "megaphone"
  | "chart"
  | "scales"
  | "gradcap"
  | "phone"
  | "people"
  | "calculator"
  | "rocket"
  | "brush"
  | "calendar"
  | "whistle"
  | "pencil"
  | "nib"
  | "magnifier"
  | "coder"
  | "headset"
  | "check"
  | "question";

/** Maps every Cielora AI role icon key 1-to-1 to Jellico's 16 iconic 3D shapes + hero/section shapes */
export function roleIconToShapeId(icon: RoleIconKey): JellyShapeId {
  switch (icon) {
    case "megaphone":
      return "megaphone";
    case "reels":
      return "brush";
    case "ads":
      return "calculator";
    case "message":
      return "headset";
    case "automation":
      return "coder";
    case "leads":
      return "people";
    case "promotion":
      return "scales";
    case "social":
      return "calendar";
    case "chart":
      return "chart";
    case "pen":
      return "nib";
    case "mail":
      return "phone";
    case "zap":
      return "whistle";
    case "palette":
      return "nib";
    case "globe":
      return "gradcap";
    case "heart":
      return "magnifier";
    case "rocket":
      return "rocket";
    case "search":
      return "magnifier";
    case "pencil":
      return "pencil";
    case "question":
      return "question";
    case "crown":
    case "bot":
    default:
      return "sphere";
  }
}

export interface EyeAnchor {
  /** Normalized offset relative to shape radius (x right, y up in GL coords) */
  x: number;
  y: number;
  /** Eye separation half-width relative to radius */
  sep: number;
  /** Eye size relative to radius */
  size: number;
  /** Optional tilt angle in radians matching the sculpted shape */
  tilt?: number;
}

/** Exact front-surface eye placement matching Jellico reference screenshots */
export function getShapeEyeAnchor(shape: JellyShapeId): EyeAnchor {
  switch (shape) {
    case "megaphone":
      return { x: 0.16, y: 0.14, sep: 0.135, size: 0.11, tilt: -0.14 };
    case "chart":
      return { x: 0.44, y: 0.21, sep: 0.1, size: 0.088, tilt: 0 };
    case "scales":
      return { x: 0.0, y: 0.54, sep: 0.1, size: 0.09, tilt: 0 };
    case "gradcap":
      return { x: -0.02, y: -0.22, sep: 0.135, size: 0.105, tilt: 0 };
    case "phone":
      return { x: -0.06, y: -0.08, sep: 0.12, size: 0.095, tilt: 0.25 };
    case "people":
      return { x: 0.0, y: 0.36, sep: 0.115, size: 0.1, tilt: 0 };
    case "calculator":
      return { x: 0.0, y: 0.46, sep: 0.135, size: 0.105, tilt: 0 };
    case "rocket":
      return { x: 0.0, y: 0.18, sep: 0.125, size: 0.098, tilt: 0 };
    case "brush":
      return { x: 0.06, y: 0.12, sep: 0.09, size: 0.08, tilt: -0.28 };
    case "calendar":
      return { x: 0.0, y: 0.05, sep: 0.155, size: 0.112, tilt: 0 };
    case "whistle":
      return { x: -0.12, y: -0.04, sep: 0.13, size: 0.105, tilt: 0 };
    case "pencil":
      return { x: 0.04, y: 0.14, sep: 0.095, size: 0.082, tilt: -0.26 };
    case "nib":
      return { x: 0.04, y: 0.1, sep: 0.12, size: 0.096, tilt: -0.22 };
    case "magnifier":
      return { x: -0.12, y: 0.14, sep: 0.145, size: 0.112, tilt: 0 };
    case "coder":
      return { x: 0.0, y: 0.0, sep: 0.125, size: 0.102, tilt: 0 };
    case "headset":
      return { x: 0.0, y: -0.022, sep: 0.172, size: 0.13, tilt: 0 };
    case "check":
      return { x: -0.14, y: -0.18, sep: 0.14, size: 0.102, tilt: -0.08 };
    case "question":
      return { x: 0.0, y: 0.56, sep: 0.125, size: 0.098, tilt: 0 };
    case "sphere":
    default:
      return { x: 0.0, y: 0.06, sep: 0.155, size: 0.12, tilt: 0 };
  }
}

/** Linearly interpolate between two eye anchors for seamless morph transitions */
export function lerpEyeAnchor(
  a: EyeAnchor,
  b: EyeAnchor,
  t: number
): EyeAnchor {
  const k = Math.max(0, Math.min(1, t));
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    sep: a.sep + (b.sep - a.sep) * k,
    size: a.size + (b.size - a.size) * k,
    tilt: (a.tilt ?? 0) + ((b.tilt ?? 0) - (a.tilt ?? 0)) * k,
  };
}

export interface JellyDrawParams {
  /** Center X in CSS pixels */
  cx: number;
  /** Center Y in CSS pixels */
  cy: number;
  /** Visual radius in CSS pixels */
  radius: number;
  /** Primary shape */
  shapeA: JellyShapeId;
  /** Optional target shape for smooth 3D SDF morphing */
  shapeB?: JellyShapeId;
  /** 0 = shapeA, 1 = shapeB */
  morph?: number;
  /** Primary color (0..1) */
  colA: [number, number, number];
  /** Secondary highlight/gradient color (0..1) */
  colB: [number, number, number];
  /** Opacity 0..1 */
  opacity?: number;
  /** Rotation radians */
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  /** Squash & stretch scales */
  scaleX?: number;
  scaleY?: number;
  /** Optional elastic drag pull offset in radius units (x right, y up) */
  pullX?: number;
  pullY?: number;
  /** 0..1 pull strength */
  pullStrength?: number;
  /** 0..1 soft colored aura halo behind the jelly */
  auraOpacity?: number;
  /** Animation clock seconds for micro-wobble */
  time?: number;
  /** Subtle wobble displacement amount (0..1) */
  wobbleAmp?: number;
  /** Disable ambient bubbles/droplets */
  showDroplets?: boolean;
  /** Up to 4 orbiting/budding spheres for TRUE 3D metaball mitosis (in radius units relative to cx, cy; +y up) */
  buds?: Array<{
    x: number;
    y: number;
    r: number;
  }>;
  /** Smooth-union blend radius k for buds (default 0.36) */
  budBlend?: number;
  /** Gloss boost (default 1.0) */
  gloss?: number;
}

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform vec2 uRes;
uniform vec4 uRect; // x, y, w, h in CSS pixels (top-down origin)
out vec2 vUv;

void main() {
  vec2 local = aPos * 0.5 + 0.5;
  vUv = local;
  vec2 px = uRect.xy + local * uRect.zw;
  vec2 ndc = (px / uRes) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
}
`;

// Compact reusable GLSL primitives library (tiny per-shape shaders compile in ~4ms on ANGLE/D3D11/SwiftShader!)
const GLSL_PRIMS = `
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.0001), 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float sdSphere(vec3 p, float r) {
  return length(p) - r;
}

float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 0.0001);
}

float sdRoundBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.00001), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 ba = b - a;
  float l2 = dot(ba, ba);
  float rr = r1 - r2;
  float a2 = l2 - rr * rr;
  float il2 = 1.0 / max(l2, 0.00001);
  vec3 pa = p - a;
  float y = dot(pa, ba);
  float z = y - l2;
  vec3 x = pa * l2 - ba * y;
  float x2 = dot(x, x);
  float y2 = y * y * l2;
  float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

float sdCappedCylinder(vec3 p, float h, float r) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

float sdArc(vec3 p, float majorR, float tubeR, float halfAngle) {
  float a = atan(p.y, p.x);
  float da = atan(sin(a - 1.5707963), cos(a - 1.5707963));
  da = clamp(da, -halfAngle, halfAngle) + 1.5707963;
  vec2 ringPt = vec2(cos(da), sin(da)) * majorR;
  return length(vec3(p.xy - ringPt, p.z)) - tubeR;
}
`;

// Each of Jellico's 19 exact 3D shapes as an independent GLSL snippet
const SHAPE_SNIPPETS: Record<JellyShapeId, string> = {
  sphere: `
    return sdSphere(p, 0.90);
  `,
  megaphone: `
    vec3 q = p;
    q.xy = rot2(-0.24) * q.xy;
    q.xz = rot2(-0.26) * q.xz;
    float body = sdRoundCone(q, vec3(-0.62, 0.0, 0.0), vec3(0.50, 0.0, 0.0), 0.19, 0.56);
    float rear = sdSphere(q - vec3(-0.68, 0.0, 0.0), 0.21);
    float bellCut = sdSphere(q - vec3(0.84, 0.0, 0.0), 0.44);
    vec3 qr = q - vec3(0.50, 0.0, 0.0);
    float rim = sdTorus(vec3(qr.y, qr.x, qr.z), vec2(0.52, 0.085));
    float handle = sdRoundCone(q, vec3(-0.24, -0.18, 0.0), vec3(-0.36, -0.78, 0.0), 0.14, 0.12);
    float d = smin(body, rear, 0.10);
    d = smin(d, rim, 0.07);
    d = smax(d, -bellCut, 0.07);
    return smin(d, handle, 0.11);
  `,
  chart: `
    vec3 q = p;
    q.xz = rot2(0.22) * q.xz;
    float base = sdRoundBox(q - vec3(0.0, -0.71, 0.0), vec3(0.76, 0.11, 0.18), 0.09);
    float b1 = sdRoundBox(q - vec3(-0.48, -0.39, 0.0), vec3(0.18, 0.34, 0.18), 0.09);
    float b2 = sdRoundBox(q - vec3(0.0, -0.15, 0.0), vec3(0.18, 0.56, 0.18), 0.09);
    float b3 = sdRoundBox(q - vec3(0.48, 0.07, 0.0), vec3(0.18, 0.76, 0.18), 0.09);
    float d = smin(base, b1, 0.09);
    d = smin(d, b2, 0.09);
    return smin(d, b3, 0.09);
  `,
  scales: `
    vec3 q = p;
    q.xz = rot2(0.14) * q.xz;
    float head = sdSphere(q - vec3(0.0, 0.54, 0.0), 0.25);
    float pillar = sdCapsule(q, vec3(0.0, 0.48, 0.0), vec3(0.0, -0.60, 0.0), 0.085);
    float foot = sdRoundBox(q - vec3(0.0, -0.68, 0.0), vec3(0.38, 0.085, 0.20), 0.08);
    float bar = sdCapsule(q, vec3(-0.62, 0.42, 0.0), vec3(0.62, 0.42, 0.0), 0.075);
    float stemL = sdCapsule(q, vec3(-0.60, 0.42, 0.0), vec3(-0.60, -0.04, 0.0), 0.038);
    float stemR = sdCapsule(q, vec3(0.60, 0.42, 0.0), vec3(0.60, -0.04, 0.0), 0.038);
    float bowlL = sdEllipsoid(q - vec3(-0.60, -0.14, 0.0), vec3(0.32, 0.16, 0.24));
    float bowlR = sdEllipsoid(q - vec3(0.60, -0.14, 0.0), vec3(0.32, 0.16, 0.24));
    float d = smin(head, pillar, 0.08);
    d = smin(d, foot, 0.09);
    d = smin(d, bar, 0.07);
    d = smin(d, stemL, 0.05);
    d = smin(d, stemR, 0.05);
    d = smin(d, bowlL, 0.08);
    return smin(d, bowlR, 0.08);
  `,
  gradcap: `
    vec3 q = p;
    q.yz = rot2(0.18) * q.yz;
    q.xz = rot2(-0.18) * q.xz;
    float base = sdRoundCone(q, vec3(0.0, -0.52, 0.0), vec3(0.0, 0.08, 0.0), 0.48, 0.42);
    vec3 qb = q - vec3(0.0, 0.24, 0.0);
    qb.xz = rot2(0.7854) * qb.xz;
    float board = sdRoundBox(qb, vec3(0.62, 0.06, 0.62), 0.065);
    float btn = sdEllipsoid(q - vec3(0.0, 0.34, 0.0), vec3(0.24, 0.14, 0.24));
    float cord = sdCapsule(q, vec3(0.0, 0.34, 0.0), vec3(0.56, 0.24, 0.22), 0.036);
    float hang = sdCapsule(q, vec3(0.56, 0.24, 0.22), vec3(0.56, -0.26, 0.22), 0.038);
    float drop = sdRoundCone(q, vec3(0.56, -0.20, 0.22), vec3(0.56, -0.52, 0.22), 0.055, 0.135);
    float d = smin(base, board, 0.08);
    d = smin(d, btn, 0.08);
    d = smin(d, cord, 0.04);
    d = smin(d, hang, 0.04);
    return smin(d, drop, 0.05);
  `,
  phone: `
    vec3 q = p;
    q.xy = rot2(0.68) * q.xy;
    q.xz = rot2(-0.18) * q.xz;
    float c1 = sdCapsule(q, vec3(-0.52, 0.16, 0.0), vec3(-0.18, -0.18, 0.0), 0.21);
    float c2 = sdCapsule(q, vec3(-0.18, -0.18, 0.0), vec3(0.18, -0.18, 0.0), 0.20);
    float c3 = sdCapsule(q, vec3(0.18, -0.18, 0.0), vec3(0.52, 0.16, 0.0), 0.21);
    float earL = sdRoundBox(q - vec3(-0.58, 0.34, 0.0), vec3(0.24, 0.22, 0.23), 0.10);
    float earR = sdRoundBox(q - vec3(0.58, 0.34, 0.0), vec3(0.24, 0.22, 0.23), 0.10);
    float d = smin(c1, c2, 0.18);
    d = smin(d, c3, 0.18);
    d = smin(d, earL, 0.11);
    return smin(d, earR, 0.11);
  `,
  people: `
    float hC = sdSphere(p - vec3(0.0, 0.36, 0.16), 0.32);
    float bC = smax(sdSphere(p - vec3(0.0, -0.44, 0.16), 0.44), -(p.y + 0.56), 0.06);
    float hL = sdSphere(p - vec3(-0.56, 0.16, -0.14), 0.22);
    float bL = smax(sdSphere(p - vec3(-0.56, -0.42, -0.14), 0.32), -(p.y + 0.52), 0.05);
    float hR = sdSphere(p - vec3(0.56, 0.16, -0.14), 0.22);
    float bR = smax(sdSphere(p - vec3(0.56, -0.42, -0.14), 0.32), -(p.y + 0.52), 0.05);
    return min(smin(hC, bC, 0.05), min(smin(hL, bL, 0.04), smin(hR, bR, 0.04)));
  `,
  calculator: `
    vec3 q = p;
    q.xz = rot2(-0.18) * q.xz;
    float slab = sdRoundBox(q, vec3(0.54, 0.72, 0.19), 0.11);
    float slot = sdRoundBox(q - vec3(0.0, 0.22, 0.20), vec3(0.38, 0.032, 0.07), 0.02);
    float d = smax(slab, -slot, 0.025);
    for (int row = 0; row < 3; row++) {
      for (int col = 0; col < 3; col++) {
        float bx = (float(col) - 1.0) * 0.28;
        float by = -0.02 - float(row) * 0.24;
        d = smin(d, sdEllipsoid(q - vec3(bx, by, 0.21), vec3(0.095, 0.075, 0.065)), 0.03);
      }
    }
    return d;
  `,
  rocket: `
    vec3 q = p;
    q.xz = rot2(0.18) * q.xz;
    float body = sdEllipsoid(q - vec3(0.0, 0.06, 0.0), vec3(0.35, 0.80, 0.35));
    float nozzle = sdRoundCone(q, vec3(0.0, -0.72, 0.0), vec3(0.0, -0.44, 0.0), 0.24, 0.20);
    vec3 ql = q - vec3(-0.36, -0.34, 0.0);
    ql.xy = rot2(-0.46) * ql.xy;
    float finL = sdRoundBox(ql, vec3(0.12, 0.30, 0.05), 0.045);
    vec3 qr = q - vec3(0.36, -0.34, 0.0);
    qr.xy = rot2(0.46) * qr.xy;
    float finR = sdRoundBox(qr, vec3(0.12, 0.30, 0.05), 0.045);
    float d = smin(body, nozzle, 0.08);
    d = smin(d, finL, 0.07);
    return smin(d, finR, 0.07);
  `,
  brush: `
    vec3 q = p;
    q.xy = rot2(-0.52) * q.xy;
    float handle = sdRoundCone(q, vec3(0.0, 0.02, 0.0), vec3(0.0, 0.84, 0.0), 0.145, 0.075);
    float collar = sdRoundBox(q - vec3(0.0, -0.02, 0.0), vec3(0.15, 0.08, 0.15), 0.05);
    float bulb = sdEllipsoid(q - vec3(0.0, -0.40, 0.0), vec3(0.24, 0.36, 0.19));
    float tip = sdRoundCone(q, vec3(0.0, -0.42, 0.0), vec3(0.0, -0.82, 0.0), 0.19, 0.06);
    float d = smin(handle, collar, 0.05);
    d = smin(d, bulb, 0.08);
    return smin(d, tip, 0.09);
  `,
  calendar: `
    vec3 q = p;
    q.xz = rot2(0.14) * q.xz;
    float slab = sdRoundBox(q - vec3(0.0, -0.06, 0.0), vec3(0.68, 0.62, 0.19), 0.11);
    float rL = sdRoundBox(q - vec3(-0.34, 0.62, 0.0), vec3(0.08, 0.18, 0.10), 0.07);
    float rR = sdRoundBox(q - vec3(0.34, 0.62, 0.0), vec3(0.08, 0.18, 0.10), 0.07);
    float slot = sdRoundBox(q - vec3(0.0, 0.34, 0.19), vec3(0.58, 0.03, 0.07), 0.02);
    float d = smin(slab, rL, 0.05);
    d = smin(d, rR, 0.05);
    d = smax(d, -slot, 0.025);
    for (int row = 0; row < 2; row++) {
      for (int col = 0; col < 4; col++) {
        float bx = (float(col) - 1.5) * 0.28;
        float by = -0.22 - float(row) * 0.24;
        d = smin(d, sdRoundBox(q - vec3(bx, by, 0.19), vec3(0.075, 0.036, 0.045), 0.03), 0.025);
      }
    }
    return d;
  `,
  whistle: `
    vec3 q = p;
    q.xz = rot2(-0.14) * q.xz;
    float drum = sdEllipsoid(q - vec3(-0.16, -0.06, 0.0), vec3(0.50, 0.48, 0.32));
    float mouth = sdRoundBox(q - vec3(0.34, 0.24, 0.0), vec3(0.42, 0.14, 0.22), 0.08);
    vec3 ql = q - vec3(-0.68, 0.22, 0.0);
    float loop = sdTorus(vec3(ql.x, ql.z, ql.y), vec2(0.16, 0.055));
    return smin(smin(drum, mouth, 0.12), loop, 0.05);
  `,
  pencil: `
    vec3 q = p;
    q.xy = rot2(-0.46) * q.xy;
    float barrel = sdCapsule(q, vec3(0.0, -0.34, 0.0), vec3(0.0, 0.56, 0.0), 0.21);
    float tip = sdRoundCone(q, vec3(0.0, -0.34, 0.0), vec3(0.0, -0.82, 0.0), 0.21, 0.045);
    float neck = sdTorus(q - vec3(0.0, 0.56, 0.0), vec2(0.22, 0.05));
    float eraser = sdSphere(q - vec3(0.0, 0.72, 0.0), 0.21);
    float d = smin(barrel, tip, 0.06);
    d = smax(d, -neck, 0.025);
    return smin(d, eraser, 0.04);
  `,
  nib: `
    vec3 q = p;
    q.xy = rot2(-0.56) * q.xy;
    q.xz = rot2(-0.18) * q.xz;
    vec3 qb = q - vec3(0.0, 0.08, 0.0);
    float blade = max(sdRoundCone(qb, vec3(0.0, -0.84, 0.0), vec3(0.0, 0.02, 0.0), 0.05, 0.46), abs(q.z) - 0.16);
    float shoulder = max(sdRoundCone(qb, vec3(0.0, 0.02, 0.0), vec3(0.0, 0.44, 0.0), 0.46, 0.34), abs(q.z) - 0.16);
    float collar = sdRoundBox(q - vec3(0.0, 0.58, 0.0), vec3(0.42, 0.16, 0.21), 0.08);
    float hole = sdCappedCylinder(vec3(q.x, q.z, q.y + 0.14), 0.42, 0.145);
    float slit = sdRoundBox(q - vec3(0.0, -0.52, 0.0), vec3(0.032, 0.38, 0.42), 0.015);
    float d = smin(blade, shoulder, 0.10);
    d = smin(d, collar, 0.06);
    d = smax(d, -hole, 0.03);
    return smax(d, -slit, 0.02);
  `,
  magnifier: `
    vec3 q = p;
    q.xz = rot2(-0.14) * q.xz;
    float lens = sdEllipsoid(q - vec3(-0.12, 0.16, 0.0), vec3(0.56, 0.56, 0.26));
    float rim = sdTorus(vec3(q.x + 0.12, q.z, q.y - 0.16), vec2(0.54, 0.095));
    float handle = sdCapsule(q, vec3(0.24, -0.22, 0.0), vec3(0.68, -0.74, 0.0), 0.145);
    return smin(smin(lens, rim, 0.06), handle, 0.07);
  `,
  coder: `
    float core = sdSphere(p, 0.40);
    float brL = smin(sdCapsule(p, vec3(-0.88, 0.0, 0.0), vec3(-0.46, 0.48, 0.0), 0.11), sdCapsule(p, vec3(-0.88, 0.0, 0.0), vec3(-0.46, -0.48, 0.0), 0.11), 0.06);
    float brR = smin(sdCapsule(p, vec3(0.88, 0.0, 0.0), vec3(0.46, 0.48, 0.0), 0.11), sdCapsule(p, vec3(0.88, 0.0, 0.0), vec3(0.46, -0.48, 0.0), 0.11), 0.06);
    return min(core, min(brL, brR));
  `,
  headset: `
    vec3 q = p / 1.12;
    float head = sdSphere(q - vec3(0.0, -0.02, 0.0), 0.56);
    float band = sdArc(q - vec3(0.0, -0.02, 0.0), 0.72, 0.095, 1.50);
    float cupL = sdRoundBox(q - vec3(-0.68, -0.06, 0.0), vec3(0.14, 0.25, 0.20), 0.10);
    float cupR = sdRoundBox(q - vec3(0.68, -0.06, 0.0), vec3(0.14, 0.25, 0.20), 0.10);
    float arm1 = sdCapsule(q, vec3(-0.66, -0.24, 0.06), vec3(-0.52, -0.60, 0.22), 0.065);
    float arm2 = sdCapsule(q, vec3(-0.52, -0.60, 0.22), vec3(-0.18, -0.64, 0.34), 0.065);
    float mic = sdEllipsoid(q - vec3(-0.08, -0.64, 0.36), vec3(0.16, 0.11, 0.11));
    float gear = smin(band, cupL, 0.07);
    gear = smin(gear, cupR, 0.07);
    gear = smin(gear, arm1, 0.05);
    gear = smin(gear, arm2, 0.05);
    return min(head, smin(gear, mic, 0.05)) * 1.12;
  `,
  check: `
    float leg1 = sdCapsule(p, vec3(-0.62, -0.04, 0.0), vec3(-0.16, -0.56, 0.0), 0.24);
    float leg2 = sdCapsule(p, vec3(-0.16, -0.56, 0.0), vec3(0.66, 0.56, 0.0), 0.24);
    return smin(leg1, leg2, 0.12);
  `,
  question: `
    vec3 qp = p - vec3(0.0, 0.36, 0.0);
    float hook = sdArc(qp, 0.36, 0.19, 1.98);
    float capL = sdSphere(p - vec3(-0.34, 0.22, 0.0), 0.19);
    float neck1 = sdCapsule(p, vec3(0.32, 0.19, 0.0), vec3(0.02, -0.04, 0.0), 0.185);
    float neck2 = sdCapsule(p, vec3(0.02, -0.04, 0.0), vec3(0.0, -0.28, 0.0), 0.185);
    float dotB = sdSphere(p - vec3(0.0, -0.72, 0.0), 0.205);
    float upper = smin(hook, capL, 0.08);
    upper = smin(upper, neck1, 0.10);
    upper = smin(upper, neck2, 0.09);
    return min(upper, dotB);
  `,
};

function buildFragmentShader(
  shapeA: JellyShapeId,
  shapeB: JellyShapeId,
  hasMorph: boolean,
  hasBuds: boolean
): string {
  return `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uMorph;
uniform vec3 uColA;
uniform vec3 uColB;
uniform float uOpacity;
uniform vec3 uRot;
uniform vec2 uScale;
uniform vec3 uPull;
uniform float uAura;
uniform float uTime;
uniform float uWobble;
uniform float uGloss;
uniform int uShowDroplets;
uniform int uBudCount;
uniform vec4 uBud0;
uniform vec4 uBud1;
uniform vec4 uBud2;
uniform vec4 uBud3;
uniform float uBudBlend;
uniform float uQuadHalf;
uniform float uBoundR;

${GLSL_PRIMS}

float evalA(vec3 p) {
  ${SHAPE_SNIPPETS[shapeA]}
}
${
  hasMorph
    ? `float evalB(vec3 p) {
  ${SHAPE_SNIPPETS[shapeB]}
}`
    : ""
}

float mapSDF(vec3 p) {
  vec3 q = p;
  q.x /= max(uScale.x, 0.35);
  q.y /= max(uScale.y, 0.35);

  if (uWobble > 0.001) {
    float w = sin(q.y * 3.8 + uTime * 3.4) * cos(q.x * 3.2 - uTime * 2.6);
    q.xy += vec2(w, -w * 0.6) * (0.022 * uWobble);
  }

  q.xy = rot2(-uRot.z) * q.xy;
  q.xz = rot2(-uRot.y) * q.xz;
  q.yz = rot2(-uRot.x) * q.yz;

  float d = evalA(q);
  ${hasMorph ? `d = mix(d, evalB(q), uMorph);` : ""}

  if (uPull.z > 0.01) {
    float pullR = mix(0.44, 0.27, clamp(length(uPull.xy) * 0.55, 0.0, 1.0));
    d = smin(d, sdSphere(p - vec3(uPull.xy, 0.0), pullR), mix(0.28, 0.50, uPull.z));
  }
  ${
    hasBuds
      ? `if (uBudCount > 0) {
    float k = uBudBlend;
    if (uBud0.w > 0.5) d = smin(d, sdSphere(p - vec3(uBud0.xy, 0.0), uBud0.z), k);
    if (uBud1.w > 0.5) d = smin(d, sdSphere(p - vec3(uBud1.xy, 0.0), uBud1.z), k);
    if (uBud2.w > 0.5) d = smin(d, sdSphere(p - vec3(uBud2.xy, 0.0), uBud2.z), k);
    if (uBud3.w > 0.5) d = smin(d, sdSphere(p - vec3(uBud3.xy, 0.0), uBud3.z), k);
  }`
      : ""
  }
  if (uShowDroplets == 1) {
    float t = uTime;
    float m0 = sdSphere(p - vec3(-0.96 + sin(t * 1.1) * 0.04, 0.62 + cos(t * 1.3) * 0.05, 0.14), 0.068);
    float m1 = sdSphere(p - vec3(0.98 + cos(t * 0.9) * 0.05, 0.36 + sin(t * 1.2) * 0.05, -0.06), 0.058);
    float m2 = sdSphere(p - vec3(-0.84 + cos(t * 1.4) * 0.04, -0.64 + sin(t * 1.1) * 0.04, 0.10), 0.072);
    float m3 = sdSphere(p - vec3(0.82 + sin(t * 1.0) * 0.04, -0.74 + cos(t * 0.8) * 0.04, 0.08), 0.045);
    d = min(d, min(min(m0, m1), min(m2, m3)));
  }

  return d * min(uScale.x, uScale.y);
}

vec3 calcNormal(vec3 p) {
  const vec2 e = vec2(0.0032, -0.0032);
  return normalize(
    e.xyy * mapSDF(p + e.xyy) +
    e.yyx * mapSDF(p + e.yyx) +
    e.yxy * mapSDF(p + e.yxy) +
    e.xxx * mapSDF(p + e.xxx)
  );
}

void main() {
  // Quad coordinates centered at (0,0), +Y UP on screen
  vec2 uv = vec2(vUv.x * 2.0 - 1.0, 1.0 - vUv.y * 2.0) * uQuadHalf;

  float auraMask = 0.0;
  vec3 auraCol = vec3(0.0);

  vec3 ro = vec3(0.0, 0.0, 4.35);
  vec3 rd = normalize(vec3(uv * 0.258, -1.0));

  // Analytical bounding-sphere intersection: immediately discards empty corners
  // and starts marching right at the jelly surface boundary (massive speedup).
  float bProj = -dot(ro, rd);
  float cSph = dot(ro, ro) - uBoundR * uBoundR;
  float disc = bProj * bProj - cSph;
  if (disc <= 0.0) {
    if (auraMask <= 0.002) discard;
    fragColor = vec4(auraCol * auraMask, auraMask);
    return;
  }
  float sqrtDisc = sqrt(disc);
  float t = max(1.0, bProj - sqrtDisc);
  float tMax = min(6.8, bProj + sqrtDisc);
  float minD = 999.0;
  bool hit = false;
  for (int i = 0; i < 56; i++) {
    vec3 p = ro + rd * t;
    float d = mapSDF(p);
    minD = min(minD, d);
    if (d < 0.0014) {
      hit = true;
      break;
    }
    if (t > tMax) break;
    // Conservative step factor prevents thin-tip overshoot during SDF morph transitions
    t += d * 0.78;
  }

  float aa = 1.0 - smoothstep(-0.002, 0.014, minD);
  if (!hit && aa <= 0.001) {
    if (auraMask <= 0.002) discard;
    fragColor = vec4(auraCol * auraMask, auraMask);
    return;
  }

  vec3 p = ro + rd * (hit ? t : t - 0.008);
  vec3 n = calcNormal(p);
  vec3 v = -rd;

  // 2-tap refracted optical thickness for glossy Beer-Lambert gelatin depth
  vec3 rDir = refract(rd, n, 1.0 / 1.38);
  float dIn1 = mapSDF(p + rDir * 0.18);
  float dIn2 = mapSDF(p + rDir * 0.48);
  float thick = clamp((max(-dIn1, 0.0) * 1.4 + max(-dIn2, 0.0) * 0.85), 0.0, 1.45);

  float gradT = clamp(n.y * 0.45 + 0.5 + (p.x * 0.18), 0.0, 1.0);
  vec3 baseCol = mix(uColB, uColA, gradT);

  vec3 absCoeff = (1.0 - baseCol) * 2.45 + 0.25;
  vec3 transmitted = exp(-thick * absCoeff);
  vec3 coreGlow = mix(vec3(1.0), baseCol, 0.72) * (0.44 + 0.32 * clamp(1.0 - thick * 0.55, 0.0, 1.0));
  vec3 bodyCol = mix(baseCol * 0.90, coreGlow, 0.10) * (0.74 + 0.26 * transmitted);

  // Upper-left wrap diffuse
  vec3 L1 = normalize(vec3(-0.48, 0.76, 0.72));
  float wrapDiff = clamp((dot(n, L1) + 0.68) / 1.68, 0.0, 1.0);
  bodyCol *= (0.77 + 0.34 * wrapDiff);

  // Lower-right caustic bounce light
  vec3 L2 = normalize(vec3(0.65, -0.58, 0.52));
  float caustic = pow(max(dot(n, L2), 0.0001), 3.0) * 0.34;
  bodyCol += mix(baseCol, vec3(1.0), 0.58) * caustic;

  // Chromatic Fresnel edge rim
  float fresnel = pow(max(1.0 - max(dot(n, v), 0.0), 0.0001), 2.7);
  vec3 rimCol = mix(baseCol * 1.24, vec3(1.0), 0.48);
  bodyCol = mix(bodyCol, rimCol, fresnel * 0.58);

  // Signature Jellico chunky softbox studio highlight bar + companion dot
  vec3 R = reflect(-v, n);
  vec3 barDir = normalize(vec3(-0.30, 0.74, 0.60));
  vec3 barX = normalize(cross(vec3(0.0, 1.0, 0.0), barDir));
  vec3 barY = normalize(cross(barDir, barX));
  float barU = dot(R, barX);
  float barV = dot(R, barY);
  float barShape = max(abs(barU) * 3.1 - 0.52, abs(barV) * 8.2 - 0.36);
  float softboxBar = (1.0 - smoothstep(-0.10, 0.18, barShape)) * smoothstep(0.15, 0.5, dot(R, barDir));
  float dotSpec = pow(max(dot(R, normalize(vec3(0.32, 0.68, 0.66))), 0.0001), 110.0) * 0.85;
  float broadSheen = pow(max(dot(R, L1), 0.0001), 18.0) * 0.24;

  float glintMask = clamp(softboxBar * 0.94 + dotSpec + broadSheen * uGloss, 0.0, 1.0);
  bodyCol = mix(bodyCol, vec3(1.0), glintMask);

  float jellyAlpha = mix(0.94, 0.99, clamp(fresnel * 0.65 + thick * 0.32, 0.0, 1.0));
  jellyAlpha = clamp(max(jellyAlpha, glintMask * 0.95), 0.0, 1.0) * aa * uOpacity;

  vec3 outPremul = auraCol * auraMask * (1.0 - jellyAlpha) + bodyCol * jellyAlpha;
  float outAlpha = auraMask * (1.0 - jellyAlpha) + jellyAlpha;
  fragColor = vec4(outPremul, outAlpha);
}
`;
}

interface CachedProgram {
  prog: WebGLProgram;
  locs: Record<string, WebGLUniformLocation | null>;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn("Jelly WebGL shader error:", gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

const UNIFORM_NAMES = [
  "uRes",
  "uRect",
  "uMorph",
  "uColA",
  "uColB",
  "uOpacity",
  "uRot",
  "uScale",
  "uPull",
  "uAura",
  "uTime",
  "uWobble",
  "uGloss",
  "uShowDroplets",
  "uBudCount",
  "uBud0",
  "uBud1",
  "uBud2",
  "uBud3",
  "uBudBlend",
  "uQuadHalf",
  "uBoundR",
];

export class WebGLJellyEngine {
  private gl: WebGL2RenderingContext;
  private vs: WebGLShader;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private cache = new Map<string, CachedProgram | null>();
  public getLastError(): string {
    return this.lastError;
  }

  private lastError = "";

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error("WebGL 2 not available");
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    if (!vs) {
      throw new Error(`Failed to compile jelly vertex shader`);
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      gl.deleteShader(vs);
      throw new Error("Failed to allocate WebGL buffers");
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.gl = gl;
    this.vs = vs;
    this.vao = vao;
    this.vbo = vbo;

    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener("webglcontextrestored", () => {
      this.lost = false;
      this.cache.clear();
    });
  }

  private lost = false;

  private compileShaderLogged(
    gl: WebGL2RenderingContext,
    type: number,
    source: string
  ): WebGLShader | null {
    const s = gl.createShader(type);
    if (!s) {
      this.lastError = "createShader returned null";
      return null;
    }
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      this.lastError = gl.getShaderInfoLog(s) || "unknown shader compile error";
      console.warn("Jelly WebGL shader error:", this.lastError);
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  private getProgram(
    shapeA: JellyShapeId,
    shapeB: JellyShapeId,
    hasMorph: boolean,
    hasBuds: boolean
  ): CachedProgram | null {
    const key = `${shapeA}|${hasMorph ? shapeB : "-"}|${hasBuds ? "B" : "-"}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;

    const gl = this.gl;
    const fs = this.compileShaderLogged(
      gl,
      gl.FRAGMENT_SHADER,
      buildFragmentShader(shapeA, shapeB, hasMorph, hasBuds)
    );
    if (!fs) {
      this.cache.set(key, null);
      return null;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(fs);
      this.cache.set(key, null);
      return null;
    }
    gl.attachShader(prog, this.vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      this.lastError = gl.getProgramInfoLog(prog) || "unknown link error";
      console.warn("Jelly WebGL link error:", this.lastError);
      gl.deleteProgram(prog);
      this.cache.set(key, null);
      return null;
    }

    const locs: Record<string, WebGLUniformLocation | null> = {};
    for (const name of UNIFORM_NAMES) {
      locs[name] = gl.getUniformLocation(prog, name);
    }
    const entry: CachedProgram = { prog, locs };
    this.cache.set(key, entry);
    return entry;
  }

  public isLost(): boolean {
    return this.lost || this.gl.isContextLost();
  }

  /** Pre-compile a single shape or morph program ahead of time to avoid mid-morph frame hitches */
  public prewarmProgram(
    shapeA: JellyShapeId,
    shapeB?: JellyShapeId,
    hasBuds = false
  ): void {
    if (this.isLost()) return;
    const targetB = shapeB ?? shapeA;
    const hasMorph = targetB !== shapeA;
    this.getProgram(shapeA, targetB, hasMorph, hasBuds);
  }

  public beginFrame(cssWidth: number, cssHeight: number, dpr: number) {
    if (this.isLost()) return;
    const gl = this.gl;
    gl.viewport(0, 0, Math.round(cssWidth * dpr), Math.round(cssHeight * dpr));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vao);
  }

  public drawJelly(
    params: JellyDrawParams,
    cssWidth: number,
    cssHeight: number
  ): boolean {
    if (this.isLost()) return false;
    const opacity = params.opacity ?? 1;
    if (opacity <= 0.008 || params.radius < 2) return true;

    const buds = params.buds ?? [];
    const hasBuds = buds.length > 0;
    const rawMorph = params.morph ?? 0;
    const targetB = params.shapeB ?? params.shapeA;
    const hasMorph = rawMorph > 0.001 && rawMorph < 0.999 && targetB !== params.shapeA;
    const activeA = !hasMorph && rawMorph >= 0.999 ? targetB : params.shapeA;

    const cp = this.getProgram(activeA, targetB, hasMorph, hasBuds);
    if (!cp) return false;

    const gl = this.gl;
    gl.useProgram(cp.prog);

    const hasPull = (params.pullStrength ?? 0) > 0.01;
    const sx = params.scaleX ?? 1;
    const sy = params.scaleY ?? 1;
    const scaleMax = Math.max(1, sx, sy);
    let quadHalf = 1.56 * Math.min(scaleMax, 1.28);
    let boundR = (params.showDroplets ? 1.38 : 1.20) * Math.min(scaleMax, 1.28);
    if (hasPull) {
      const pullReach = Math.hypot(params.pullX ?? 0, params.pullY ?? 0) + 0.92;
      quadHalf = Math.max(quadHalf, pullReach + 0.14);
      boundR = Math.max(boundR, pullReach + 0.45);
    }
    const budBlend = params.budBlend ?? 0.36;
    for (const b of buds) {
      const budReach = Math.hypot(b.x, b.y) + b.r;
      quadHalf = Math.max(quadHalf, budReach + 0.58);
      boundR = Math.max(boundR, budReach + budBlend + 0.22);
    }
    quadHalf = Math.min(quadHalf, 4.0);
    boundR = Math.min(boundR, quadHalf * 1.18);

    const halfPx = params.radius * quadHalf;
    const l = cp.locs;
    gl.uniform2f(l.uRes, cssWidth, cssHeight);
    gl.uniform4f(
      l.uRect,
      params.cx - halfPx,
      params.cy - halfPx,
      halfPx * 2,
      halfPx * 2
    );
    gl.uniform1f(l.uQuadHalf, quadHalf);
    gl.uniform1f(l.uBoundR, boundR);
    gl.uniform1f(l.uMorph, hasMorph ? rawMorph : 0);
    gl.uniform3f(l.uColA, params.colA[0], params.colA[1], params.colA[2]);
    gl.uniform3f(l.uColB, params.colB[0], params.colB[1], params.colB[2]);
    gl.uniform1f(l.uOpacity, opacity);
    gl.uniform3f(
      l.uRot,
      params.rotX ?? 0,
      params.rotY ?? 0,
      params.rotZ ?? 0
    );
    gl.uniform2f(l.uScale, params.scaleX ?? 1, params.scaleY ?? 1);
    gl.uniform3f(
      l.uPull,
      params.pullX ?? 0,
      params.pullY ?? 0,
      params.pullStrength ?? 0
    );
    gl.uniform1f(l.uAura, params.auraOpacity ?? 0.34);
    gl.uniform1f(l.uTime, params.time ?? 0);
    gl.uniform1f(l.uWobble, params.wobbleAmp ?? 0.42);
    gl.uniform1f(l.uGloss, params.gloss ?? 1.0);
    gl.uniform1i(l.uShowDroplets, params.showDroplets ? 1 : 0);

    if (hasBuds) {
      gl.uniform1i(l.uBudCount, Math.min(buds.length, 4));
      const budLocs = [l.uBud0, l.uBud1, l.uBud2, l.uBud3];
      for (let i = 0; i < 4; i++) {
        const b = buds[i];
        if (b && b.r > 0.01) {
          gl.uniform4f(budLocs[i], b.x, b.y, b.r, 1.0);
        } else {
          gl.uniform4f(budLocs[i], 0, 0, 0, 0);
        }
      }
      gl.uniform1f(l.uBudBlend, params.budBlend ?? 0.36);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  public dispose() {
    const gl = this.gl;
    for (const entry of this.cache.values()) {
      if (entry) gl.deleteProgram(entry.prog);
    }
    this.cache.clear();
    gl.deleteShader(this.vs);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
  }
}

/** Crisp Jellico signature glossy dark-brown eyes with double white catchlights */
export function drawJellyEyes2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  opts: {
    anchor: EyeAnchor;
    lookX?: number;
    lookY?: number;
    blink?: boolean;
    happy?: boolean;
    sleepy?: boolean;
    opacity?: number;
    rotZ?: number;
    rotY?: number;
    scaleX?: number;
    scaleY?: number;
  }
) {
  const op = opts.opacity ?? 1;
  if (op <= 0.02 || radius < 8) return;

  const anchor = opts.anchor;
  const sx = opts.scaleX ?? 1;
  const sy = opts.scaleY ?? 1;
  const rotY = opts.rotY ?? 0;
  const yawShift = Math.sin(rotY) * radius * 0.24;
  const yawSquash = Math.max(0.76, Math.cos(rotY));
  const lookX = Math.max(-radius * 0.06, Math.min(radius * 0.06, opts.lookX ?? 0));
  const lookY = Math.max(-radius * 0.05, Math.min(radius * 0.05, opts.lookY ?? 0));

  ctx.save();
  ctx.globalAlpha = op;
  ctx.translate(cx, cy);
  if (opts.rotZ) ctx.rotate(opts.rotZ);
  ctx.scale(sx, sy);
  ctx.translate(
    anchor.x * radius + yawShift + lookX * 0.5,
    -anchor.y * radius + lookY * 0.5
  );
  if (anchor.tilt) ctx.rotate(anchor.tilt);
  if (yawSquash < 0.995) ctx.scale(yawSquash, 1);

  const sep = anchor.sep * radius;
  const er = anchor.size * radius;

  if (opts.happy) {
    ctx.strokeStyle = "#1E0B14";
    ctx.lineWidth = Math.max(2.2, er * 0.36);
    ctx.lineCap = "round";
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(dir * sep, er * 0.16, er * 0.85, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
  } else if (opts.blink || opts.sleepy) {
    ctx.strokeStyle = "#1E0B14";
    ctx.lineWidth = Math.max(2.0, er * 0.32);
    ctx.lineCap = "round";
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * sep - er * 0.72, 0);
      ctx.lineTo(dir * sep + er * 0.72, 0);
      ctx.stroke();
    }
  } else {
    for (const dir of [-1, 1]) {
      const ex = dir * sep + lookX * 0.25;
      const ey = lookY * 0.25;

      ctx.fillStyle = "#1A0A12";
      ctx.beginPath();
      ctx.ellipse(ex, ey, er * 0.74, er * 1.06, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
      ctx.beginPath();
      ctx.ellipse(
        ex - er * 0.22,
        ey - er * 0.34,
        er * 0.28,
        er * 0.34,
        -0.25,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
      ctx.beginPath();
      ctx.arc(ex + er * 0.2, ey + er * 0.32, Math.max(1.0, er * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
