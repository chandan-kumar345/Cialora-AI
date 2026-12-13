/**
 * Pure TypeScript ISO/IEC 18004 QR Code Matrix Generator (Byte mode, Error Correction Level M, Versions 1-15).
 * Produces deterministic boolean[][] module grids ready for XSS-safe JSX SVG rendering.
 */

interface VersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  groups: Array<{ blocks: number; dataCw: number }>;
  alignCenters: number[];
  remBits: number;
}

const VERSIONS_M: VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 16, ecPerBlock: 10, groups: [{ blocks: 1, dataCw: 16 }], alignCenters: [], remBits: 0 },
  { version: 2, size: 25, dataCodewords: 28, ecPerBlock: 16, groups: [{ blocks: 1, dataCw: 28 }], alignCenters: [6, 18], remBits: 7 },
  { version: 3, size: 29, dataCodewords: 44, ecPerBlock: 26, groups: [{ blocks: 1, dataCw: 44 }], alignCenters: [6, 22], remBits: 7 },
  { version: 4, size: 33, dataCodewords: 64, ecPerBlock: 18, groups: [{ blocks: 2, dataCw: 32 }], alignCenters: [6, 26], remBits: 7 },
  { version: 5, size: 37, dataCodewords: 86, ecPerBlock: 24, groups: [{ blocks: 2, dataCw: 43 }], alignCenters: [6, 30], remBits: 7 },
  { version: 6, size: 41, dataCodewords: 108, ecPerBlock: 16, groups: [{ blocks: 4, dataCw: 27 }], alignCenters: [6, 34], remBits: 7 },
  { version: 7, size: 45, dataCodewords: 124, ecPerBlock: 18, groups: [{ blocks: 4, dataCw: 31 }], alignCenters: [6, 22, 38], remBits: 0 },
  { version: 8, size: 49, dataCodewords: 154, ecPerBlock: 22, groups: [{ blocks: 2, dataCw: 38 }, { blocks: 2, dataCw: 39 }], alignCenters: [6, 24, 42], remBits: 0 },
  { version: 9, size: 53, dataCodewords: 182, ecPerBlock: 22, groups: [{ blocks: 3, dataCw: 36 }, { blocks: 2, dataCw: 37 }], alignCenters: [6, 26, 46], remBits: 0 },
  { version: 10, size: 57, dataCodewords: 216, ecPerBlock: 26, groups: [{ blocks: 4, dataCw: 43 }, { blocks: 1, dataCw: 44 }], alignCenters: [6, 28, 50], remBits: 0 },
  { version: 11, size: 61, dataCodewords: 254, ecPerBlock: 30, groups: [{ blocks: 1, dataCw: 50 }, { blocks: 4, dataCw: 51 }], alignCenters: [6, 30, 54], remBits: 0 },
  { version: 12, size: 65, dataCodewords: 290, ecPerBlock: 22, groups: [{ blocks: 6, dataCw: 36 }, { blocks: 2, dataCw: 37 }], alignCenters: [6, 32, 58], remBits: 0 },
  { version: 13, size: 69, dataCodewords: 334, ecPerBlock: 22, groups: [{ blocks: 8, dataCw: 37 }, { blocks: 1, dataCw: 38 }], alignCenters: [6, 34, 62], remBits: 0 },
  { version: 14, size: 73, dataCodewords: 365, ecPerBlock: 24, groups: [{ blocks: 4, dataCw: 40 }, { blocks: 5, dataCw: 41 }], alignCenters: [6, 26, 46, 66], remBits: 3 },
  { version: 15, size: 77, dataCodewords: 415, ecPerBlock: 24, groups: [{ blocks: 5, dataCw: 41 }, { blocks: 5, dataCw: 42 }], alignCenters: [6, 26, 48, 70], remBits: 3 },
];

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: number[], ecLen: number): number[] {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Array<number>(data.length + ecLen).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i];

  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
}

function encodeBits(bytes: Uint8Array, spec: VersionSpec): number[] {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Mode indicator 0100 (Byte), 8-bit count for Versions 1-9, 16-bit count for Versions 10-26
  const countBits = spec.version >= 10 ? 16 : 8;
  pushBits(0b0100, 4);
  pushBits(bytes.length, countBits);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.dataCodewords * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    codewords.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < spec.dataCodewords) {
    codewords.push(padBytes[padIdx % 2]);
    padIdx++;
  }
  return codewords;
}

function interleaveCodewords(data: number[], spec: VersionSpec): number[] {
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (const grp of spec.groups) {
    for (let b = 0; b < grp.blocks; b++) {
      const slice = data.slice(offset, offset + grp.dataCw);
      offset += grp.dataCw;
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
    }
  }

  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  const outBits: number[] = [];
  const pushByte = (byte: number) => {
    for (let i = 7; i >= 0; i--) outBits.push((byte >> i) & 1);
  };

  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) pushByte(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      if (i < ec.length) pushByte(ec[i]);
    }
  }
  for (let i = 0; i < spec.remBits; i++) outBits.push(0);
  return outBits;
}

function bchFormatBits(maskIdx: number): number {
  // Error Correction Level M = 00
  const data = (0b00 << 3) | (maskIdx & 7);
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >> bit) & 1) rem ^= poly << (bit - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionBits(version: number): number {
  let rem = version << 12;
  const poly = 0b1111100100101;
  for (let bit = 17; bit >= 12; bit--) {
    if ((rem >> bit) & 1) rem ^= poly << (bit - 12);
  }
  return (version << 12) | rem;
}

function buildFunctionGrid(spec: VersionSpec): {
  modules: number[][];
  isFunc: boolean[][];
} {
  const n = spec.size;
  const modules = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const isFunc = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));

  const setFunc = (r: number, c: number, val: number) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      modules[r][c] = val;
      isFunc[r][c] = true;
    }
  };

  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isDark =
          inOuter &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, isDark ? 1 : 0);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Alignment patterns
  const centers = spec.alignCenters;
  for (const r of centers) {
    for (const c of centers) {
      const overlapsFinder =
        (r <= 8 && c <= 8) ||
        (r <= 8 && c >= n - 9) ||
        (r >= n - 9 && c <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isDark =
            Math.max(Math.abs(dr), Math.abs(dc)) === 2 || (dr === 0 && dc === 0);
          setFunc(r + dr, c + dc, isDark ? 1 : 0);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    const bit = i % 2 === 0 ? 1 : 0;
    if (!isFunc[6][i]) setFunc(6, i, bit);
    if (!isFunc[i][6]) setFunc(i, 6, bit);
  }

  // Dark module
  setFunc(n - 8, 8, 1);

  // Reserve format info coordinates
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (!isFunc[8][i]) setFunc(8, i, 0);
      if (!isFunc[i][8]) setFunc(i, 8, 0);
    }
  }
  for (let i = n - 8; i < n; i++) {
    if (!isFunc[8][i]) setFunc(8, i, 0);
    if (i < n - 1 && !isFunc[i][8]) setFunc(i, 8, 0);
  }
  if (!isFunc[n - 1][8]) setFunc(n - 1, 8, 0);

  // Reserve and write Version info if version >= 7
  if (spec.version >= 7) {
    const vBits = bchVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >> i) & 1;
      const a = Math.floor(i / 3);
      const b = n - 11 + (i % 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  return { modules, isFunc };
}

function writeFormatInfo(modules: number[][], n: number, maskIdx: number) {
  const fmt = bchFormatBits(maskIdx);
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> (14 - i)) & 1;
    // Copy 1: top-left around finder (skipping timing col/row 6)
    if (i < 6) modules[8][i] = bit;
    else if (i === 6) modules[8][7] = bit;
    else if (i === 7) modules[8][8] = bit;
    else if (i === 8) modules[7][8] = bit;
    else modules[14 - i][8] = bit;

    // Copy 2: bottom-left & top-right
    if (i < 7) modules[n - 1 - i][8] = bit;
    else modules[8][n - 15 + i] = bit;
  }
}

function maskCondition(maskIdx: number, r: number, c: number): boolean {
  switch (maskIdx) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penaltyScore(grid: number[][]): number {
  const n = grid.length;
  let score = 0;

  const linePenalty = (isRow: boolean) => {
    for (let i = 0; i < n; i++) {
      let runColor = -1;
      let runLen = 0;
      let finderMatch = 0;
      for (let j = 0; j < n; j++) {
        const val = isRow ? grid[i][j] : grid[j][i];
        if (val === runColor) {
          runLen++;
          if (runLen === 5) score += 3;
          else if (runLen > 5) score += 1;
        } else {
          runColor = val;
          runLen = 1;
        }
        finderMatch = ((finderMatch << 1) | val) & 0x7ff;
        if (j >= 10 && (finderMatch === 0b10111010000 || finderMatch === 0b00001011101)) {
          score += 40;
        }
      }
    }
  };
  linePenalty(true);
  linePenalty(false);

  let darkCount = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c] === 1) darkCount++;
      if (
        r < n - 1 &&
        c < n - 1 &&
        grid[r][c] === grid[r][c + 1] &&
        grid[r][c] === grid[r + 1][c] &&
        grid[r][c] === grid[r + 1][c + 1]
      ) {
        score += 3;
      }
    }
  }

  const pct = (darkCount * 100) / (n * n);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  score += k * 10;
  return score;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSIONS_M.find((v) => {
    const headerCw = v.version >= 10 ? 3 : 2;
    return v.dataCodewords >= bytes.length + headerCw;
  });
  if (!spec) {
    throw new Error("QR payload exceeds maximum supported version length.");
  }

  const codewords = encodeBits(bytes, spec);
  const stream = interleaveCodewords(codewords, spec);
  const { modules: base, isFunc } = buildFunctionGrid(spec);
  const n = spec.size;

  // Place data bits in zig-zag order
  let bitIdx = 0;
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = right + dc;
        if (!isFunc[r][c] && bitIdx < stream.length) {
          base[r][c] = stream[bitIdx++];
        }
      }
    }
    upward = !upward;
  }

  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid = base;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row, r) =>
      row.map((val, c) =>
        isFunc[r][c] ? val : maskCondition(mask, r, c) ? val ^ 1 : val
      )
    );
    writeFormatInfo(candidate, n, mask);
    const sc = penaltyScore(candidate);
    if (sc < bestScore) {
      bestScore = sc;
      bestMask = mask;
      bestGrid = candidate;
    }
  }

  writeFormatInfo(bestGrid, n, bestMask);
  return bestGrid.map((row) => row.map((v) => v === 1));
}
