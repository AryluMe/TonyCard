/* Local CPU-only OKLab hair colour renderer with strand flow tracking. */
import type { HairDyeState, HairGeo, HairMethod } from "./types";
import { HAIR_METHODS } from "./presets";

const unit = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const num = (x: unknown, fallback: number) => (typeof x === "number" && Number.isFinite(x) ? x : fallback);
const param = (x: unknown, fallback: number) => unit(num(x, fallback));
const lerp = (a: number, b: number, t: number) => a + t * (b - a);
const smooth = (a: number, b: number, x: number) => {
  const t = unit((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function rand(i: number, seed: number): number {
  let h = Math.imul(i ^ seed, 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, seed: number): number {
  const i = Math.floor(x);
  const t = x - i;
  return lerp(rand(i, seed), rand(i + 1, seed), t * t * (3 - 2 * t));
}

function pct(hist: Float64Array, t: number): number {
  let n = 0;
  for (let k = 0; k < 256; k++) if ((n += hist[k]) >= t) return k;
  return 255;
}

function blur1d(src: Float32Array, r: number): Float32Array {
  const a = new Float32Array(src.length);
  let sum = 0;
  for (let i = -r; i < src.length; i++) {
    if (i + r < src.length) sum += src[i + r];
    if (i > r) sum -= src[i - r - 1];
    if (i >= 0) a[i] = sum / (1 + Math.min(i, r) + Math.min(src.length - i - 1, r));
  }
  return a;
}

interface ResolvedGeo {
  left: number;
  top: number;
  w: number;
  h: number;
  cx: number;
  part: number;
  ear: number;
  temple: number;
  bang: number;
  side: boolean;
  dir: number;
  style: number;
}

function resolveGeo(g: HairGeo): ResolvedGeo {
  const left = param(g.left, 0.18);
  const right = param(g.right, 0.82);
  const top = param(g.top, 0.06);
  const bottom = param(g.bottom, 0.85);
  const w = Math.max(0.01, right - left);
  const h = Math.max(0.01, bottom - top);
  const cx = (param(g.cx, (left + right) * 0.5) - left) / w;
  const part = (param(g.part, left + w * cx) - left) / w;
  const temple = (param(g.temple, left + w * 0.8) - left) / w;
  const ear = unit((param(g.ear, top + h * 0.61) - top) / h);
  const bang = unit((param(g.bang, top + h * 0.4) - top) / h);
  const side = !!g.side;
  const dir = side || temple >= cx ? 1 : -1;
  return { left, top, w, h, cx, part, ear, temple, bang, side, dir, style: num(g.style, 0) | 0 };
}

function traceFlow(lum: Uint8Array, alpha: Uint8ClampedArray, W: number, H: number, g: ResolvedGeo) {
  const d = Math.max(3, Math.round((g.w * W) / 86));
  const nx = Math.ceil(W / d) + 2;
  const ny = Math.ceil(H / d) + 2;
  const xx = new Float32Array(nx * ny);
  const xy = new Float32Array(nx * ny);
  const yy = new Float32Array(nx * ny);
  const lane = new Float32Array(nx * ny);
  for (let y = 1; y < H - 1; y++) {
    const k = (Math.floor(y / d) + 1) * nx;
    for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      if (alpha[4 * i + 3] < 80) continue;
      const a = lum[i + 1] - lum[i - 1];
      const b = lum[i + W] - lum[i - W];
      const j = k + Math.floor(x / d) + 1;
      xx[j] += a * a;
      xy[j] += a * b;
      yy[j] += b * b;
    }
  }
  const step = d / (W * g.w);
  const height = d / (H * g.h);
  for (let y = 0; y < ny; y++) {
    const v = (((y - 0.5) * d) / H - g.top) / g.h;
    for (let x = 0; x < nx; x++) {
      const j = y * nx + x;
      const u = (((x - 0.5) * d) / W - g.left) / g.w;
      const fan = (q: number, t: number) =>
        q -
        Math.tanh((q - g.part) * 8) * 0.114 * smooth(0, 0.54, t) +
        (g.side ? 0.083 : 0.018) * Math.sin(4.8 * t) +
        0.012 * Math.sin(10 * t + q * 6 + g.style);
      const base = fan(u, v);
      if (!y || v <= 0 || v > 1.2) {
        lane[j] = base;
        continue;
      }
      const guide = (base - fan(u, v - height)) / step;
      const prior = -guide / Math.max(0.55, (fan(u + step, v) - base) / step);
      let a = xx[j];
      let b = xy[j];
      let c = yy[j];
      if (x > 0 && x < nx - 1 && y < ny - 1) {
        a += 0.42 * (xx[j - 1] + xx[j + 1] + xx[j - nx] + xx[j + nx]);
        b += 0.42 * (xy[j - 1] + xy[j + 1] + xy[j - nx] + xy[j + nx]);
        c += 0.42 * (yy[j - 1] + yy[j + 1] + yy[j - nx] + yy[j + nx]);
      }
      const mag = Math.sqrt((a - c) * (a - c) + 4 * b * b);
      const confidence = mag / (a + c + 28 * d * d);
      const slope = (-2 * b) / (mag + a - c + 0.015 * (a + c) + 1);
      const shift = lerp(prior, Math.max(-1.6, Math.min(1.6, slope)), 0.8 * confidence);
      const from = Math.max(0, Math.min(nx - 1.001, x - shift));
      const hi = Math.floor(from);
      const prev = lerp(lane[(y - 1) * nx + hi], lane[(y - 1) * nx + hi + 1], from - hi);
      lane[j] = lerp(base, prev, 0.84);
    }
  }
  return (x: number, y: number) => {
    const a = x / d + 0.5;
    const b = y / d + 0.5;
    const x0 = Math.floor(a);
    const y0 = Math.floor(b);
    const j = x0 + y0 * nx;
    return lerp(lerp(lane[j], lane[j + 1], a - x0), lerp(lane[j + nx], lane[j + nx + 1], a - x0), b - y0);
  };
}

export interface PreparedHair {
  W: number;
  H: number;
  frame: ImageData;
  g: ResolvedGeo;
  src: Uint8ClampedArray;
  n: number;
  idx: Uint32Array;
  alpha: Float32Array;
  x: Float32Array;
  y: Float32Array;
  lane: Float32Array;
  root: Float32Array;
  t: Float32Array;
  halo: Float32Array;
  shade: Uint8Array;
  grain: Int8Array;
  weight: Float32Array;
  pattern: Float32Array;
  median: number;
  lo: number;
  hi: number;
  key: string;
  seed: number | null;
  palette: Float32Array;
}

const LVALS = Float64Array.from({ length: 256 }, (_, i) => {
  const x = i / 255;
  return Math.cbrt(x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
});

function srgb(x: number): number {
  return 255 * (x < 0.0031308 ? 12.92 * unit(x) : 1.055 * Math.pow(unit(x), 1 / 2.4) - 0.055);
}

const ANGLES = [29, 57, 110, 128, 142, 156, 195, 249, 264, 294, 328, 357, 389];

export function prepareHair(sourceCanvas: HTMLCanvasElement, maskCanvas: HTMLCanvasElement, geo: HairGeo = {}): PreparedHair {
  const W = sourceCanvas.width;
  const H = sourceCanvas.height;
  const g = resolveGeo(geo);
  if (!W || !H || maskCanvas.width !== W || maskCanvas.height !== H) {
    throw new RangeError("Source and alpha mask must have the same nonzero dimensions");
  }
  const ctx = sourceCanvas.getContext("2d", { willReadFrequently: true })!;
  const src = ctx.getImageData(0, 0, W, H).data;
  const mask = maskCanvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const frame = ctx.createImageData(W, H);
  frame.data.set(src);

  const lum = new Uint8Array(W * H);
  const hist = new Float64Array(256);
  const tail = new Float32Array(W);
  const aL = new Float32Array(H);
  const aR = new Float32Array(H);
  const center = g.left + g.cx * g.w;
  let n = 0;
  let mass = 0;

  for (let y = 0; y < H; y++) {
    let low = -1;
    let high = 2;
    let first = 2;
    for (let x = 0, p = y * W; x < W; x++, p++) {
      const j = p * 4;
      lum[p] = (54 * src[j] + 183 * src[j + 1] + 19 * src[j + 2] + 128) >> 8;
      if (!mask[j + 3] || !src[j + 3]) continue;
      n++;
      const a = mask[j + 3] / 255;
      mass += a;
      hist[lum[p]] += a;
      if (a < 0.4) continue;
      tail[x] = (y + 0.5) / H;
      const q = (x + 0.5) / W;
      if (q < first) first = q;
      if (q < center) low = q;
      else if (q < high) high = q;
    }
    aL[y] = g.side ? (first <= 1 ? first : g.left + g.temple * g.w) : low >= 0 ? low : center - 0.25 * g.w;
    aR[y] = high <= 1 ? high : center + 0.25 * g.w;
  }

  const f = () => new Float32Array(n);
  const c: PreparedHair = {
    W, H, frame, g, src, n,
    idx: new Uint32Array(n),
    alpha: f(), x: f(), y: f(), lane: f(), root: f(), t: f(), halo: f(),
    shade: new Uint8Array(n),
    grain: new Int8Array(n),
    weight: f(), pattern: f(),
    median: pct(hist, mass * 0.52),
    lo: pct(hist, mass * 0.09),
    hi: pct(hist, mass * 0.94),
    key: "", seed: null,
    palette: new Float32Array(768),
  };
  if (!n) return c;

  const trace = traceFlow(lum, mask, W, H, g);
  const radius = Math.max(1, Math.round((W * g.w) / 128));
  const end = blur1d(tail, radius * 2);
  const L = blur1d(aL, radius * 2);
  const R = blur1d(aR, radius * 2);
  let k = 0;

  for (let y = 0; y < H; y++) {
    const v = ((y + 0.5) / H - g.top) / g.h;
    for (let x = 0, p = y * W; x < W; x++, p++) {
      const j = 4 * p;
      if (!mask[j + 3] || !src[j + 3]) continue;
      const u = ((x + 0.5) / W - g.left) / g.w;
      let mean = lum[p] * 4;
      let count = 4;
      if (x >= radius && mask[j - 4 * radius + 3] > 100) { mean += lum[p - radius]; count++; }
      if (x + radius < W && mask[j + 4 * radius + 3] > 100) { mean += lum[p + radius]; count++; }
      if (y >= radius && mask[j - 4 * radius * W + 3] > 100) { mean += lum[p - radius * W]; count++; }
      if (y + radius < H && mask[j + 4 * radius * W + 3] > 100) { mean += lum[p + radius * W]; count++; }
      const detail = Math.round(Math.max(-24, Math.min(24, lum[p] - mean / count)));
      const track = trace(x, y);
      c.idx[k] = j;
      c.alpha[k] = mask[j + 3] / 255;
      c.x[k] = u;
      c.y[k] = v;
      c.lane[k] = track;
      c.grain[k] = detail;
      c.shade[k] = lum[p] - detail;
      c.root[k] = Math.sqrt(0.46 * (u - g.part) * (u - g.part) + v * v);
      const edge = unit((end[x] - g.top) / g.h);
      c.t[k] = lerp(v, unit(v / Math.max(0.35, edge)), 0.74 * smooth(0.23, 0.69, edge));
      const front = g.side || u < g.cx;
      const lip = ((front ? L[y] : R[y]) - g.left) / g.w;
      const ideal = g.side ? g.temple - 0.09 : g.cx + (front ? -0.23 : 0.23);
      const arc = lerp(g.part, ideal, smooth(0.02, Math.max(g.bang, 0.28), v));
      const trust = g.side ? 1 : smooth(0.045, 0.17, Math.abs(lip - g.cx));
      const face = lerp(arc, lip, trust * smooth(0.1, 0.52, v) * 0.83);
      c.halo[k] = (u - face) * (front && !g.side ? -1 : 1);
      k++;
    }
  }
  return c;
}

function buildPattern(c: PreparedHair, seed: number) {
  if (c.seed === seed) return;
  const s = Math.imul(seed | 0, 0x6d2b79f5) | 0;
  for (let i = 0; i < c.n; i++) {
    const u = c.lane[i];
    const v = c.y[i];
    const l = u + 0.009 * noise(u * 9 + v * 2, s + 11);
    c.pattern[i] = unit(
      0.43 * noise(l * 28, s + 17) +
        0.3 * noise(l * 72, s + 61) +
        0.17 * noise(l * 184, s + 109) +
        0.1 * noise(l * 397, s + 97) +
        0.005 * c.grain[i],
    );
  }
  c.seed = seed;
}

function selectWeights(c: PreparedHair, method: HairMethod, pos: number, range: number, roots: number, seed: number) {
  const key = [method, pos, range, roots, seed].join("|");
  if (key === c.key) return;
  buildPattern(c, seed);
  const g = c.g;
  const earX = g.temple + g.dir * ((pos - 0.5) * 0.37 + (g.side ? 0.084 : 0.036));
  const fringe = (g.side ? g.cx - 0.22 : g.cx) + (pos - 0.5) * (g.side ? 0.44 : 0.69);
  const split = (g.side ? lerp(g.part, g.cx + 0.16, 0.68) : g.part) + (pos - 0.5) * 0.78;
  const y0 = 0.51 + 0.36 * pos - 0.24 * range;
  const width = 0.05 + range * 0.19;
  const rootStart = roots * 0.37;
  const rootEnd = rootStart + 0.04 + roots * 0.19;
  const earR = 0.045 + 0.18 * range;
  const bangR = 0.092 + 0.32 * range;
  const strength = 0.92 * unit(roots * 4.5);

  for (let i = 0; i < c.n; i++) {
    const x = c.x[i];
    const y = c.y[i];
    const strand = c.pattern[i];
    const d = strand - 0.5;
    const t = c.t[i];
    const u = c.lane[i];
    const fray = 0.13 * d;
    let k = 1;
    switch (method) {
      case "streaks": {
        const bias = Math.abs(u - (0.13 + 0.74 * pos));
        const a = 0.745 - 0.32 * range + bias * (0.45 - 0.24 * range);
        k = smooth(a - 0.083, a + 0.064, strand) * (0.68 + 0.32 * strand);
        break;
      }
      case "ear": {
        const dx = x - earX - g.dir * (0.19 * (y - g.ear) + 0.04 * (u - x)) + fray * 0.64;
        k = (1 - smooth(earR * 0.3, earR, Math.abs(dx))) * smooth(g.ear - 0.38 - 0.14 * range, g.ear - 0.03, y + fray);
        break;
      }
      case "inner": {
        const under = unit(0.55 + (c.median - c.shade[i]) / (1.35 * (c.hi - c.lo) + 26));
        const rim = g.side ? smooth(g.temple - 0.18, g.temple + 0.17, x) : smooth(0.08, 0.33, Math.abs(x - g.cx));
        const line = 0.28 + 0.47 * pos - 0.21 * range + 0.13 * rim;
        k =
          smooth(line - 0.04, line + 0.23, y + fray) *
          (0.36 + 0.49 * under + 0.15 * strand) *
          (0.5 + 0.5 * smooth(0.35 - range * 0.25, 0.54 - range * 0.25, strand));
        break;
      }
      case "tips":
        k = smooth(y0 - 0.6 * width, y0 + width, t + fray) * (0.84 + 0.16 * strand);
        break;
      case "bangs": {
        const shift = x - fringe + (g.side ? 0.23 : 0.09) * (y - g.bang) + fray;
        k =
          (1 - smooth(0.42 * bangR, bangR, Math.abs(shift))) *
          smooth(0.012, Math.max(0.15, g.bang * 0.68), y + fray) *
          (1 - smooth(g.bang - 0.025, g.bang + 0.07 + 0.1 * range, y - fray));
        break;
      }
      case "split": {
        const signed = lerp(u, x, 0.23) - split + fray;
        const softness = 0.027 + 0.17 * range;
        k = 1 - smooth(-softness, softness, signed);
        break;
      }
      case "halo": {
        const distance = c.halo[i] - (pos - 0.35) * 0.29 + fray * 0.73;
        const r = 0.049 + 0.16 * range;
        k = (1 - smooth(0.25 * r, r, Math.abs(distance))) * smooth(0.03, 0.29, y + fray) * (0.79 + 0.21 * strand);
        break;
      }
    }
    const keepRoot = 1 - strength * (1 - smooth(rootStart, rootEnd, c.root[i] + fray));
    c.weight[i] = c.alpha[i] * k * keepRoot;
  }
  c.key = key;
}

export function buildPaletteLut(
  c: Pick<PreparedHair, "median" | "hi" | "palette">,
  hue: number,
  depth: number,
  sat: number,
  lift: number,
  fade: number,
) {
  const wheel = (((hue % 360) + 360) % 360) / 30;
  const i = Math.floor(wheel);
  const angle = (lerp(ANGLES[i], ANGLES[i + 1], wheel - i) * Math.PI) / 180;
  const warm = 0.5 + 0.5 * Math.cos(((wheel * 30 - 36) * Math.PI) / 180);
  const gold = smooth(0.25, 0.8, warm);
  const residue = fade * fade * 0.64;
  const a = lerp(Math.cos(angle), lerp(-0.18, 0.23, gold), residue);
  const b = lerp(Math.sin(angle), lerp(-0.52, 0.97, gold), residue);
  const chroma = 0.234 * sat * (1 - 0.73 * fade);
  const target = 0.192 + 0.649 * depth + lift * (0.155 - 0.087 * depth);
  const mid = lerp(target, 0.795 + 0.06 * (warm - 0.5) * sat, fade * 0.32);
  const srcMid = LVALS[Math.max(14, Math.min(220, c.median))];
  const slope = 0.96 + 0.15 * (mid - srcMid);
  const hi = Math.max(132, c.hi);
  // Subtle dark-strand lift floor in OKLab L space for white/silver & high-blonde dyes.
  const floor = Math.max(0, (mid - 0.56) * 0.95);

  for (let j = 0; j < 256; j++) {
    const d = LVALS[j] - srcMid;
    const f = d < 0 ? -d / srcMid : d / (1 - srcMid);
    const r = d < 0 ? srcMid / mid : (1 - srcMid) / (1 - mid);
    const baseL = unit(mid + (d * slope) / (1 + (slope * r - 1) * f));
    const L = unit(floor + baseL * (1 - floor));
    let C = chroma * smooth(0, 0.32, L) * (1 - 0.83 * smooth(hi * 0.77, 255, j));
    const request = C;
    const minRGB = 0.055 * L * L * L;
    const maxRGB = 1 - 0.04 * (1 - L * L * L);
    let R = 0;
    let G = 0;
    let B = 0;
    let low = 0;
    let high = 2 * C;
    for (let n = 0; n <= 11; n++) {
      if (n === 11) C = low > 0 ? request / Math.pow(1 + (request / low) ** 4, 0.25) : 0;
      const l = (L + C * (0.3963377774 * a + 0.2158037573 * b)) ** 3;
      const m = (L - C * (0.1055613458 * a + 0.0638541728 * b)) ** 3;
      const s = (L - C * (0.0894841775 * a + 1.291485548 * b)) ** 3;
      R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
      G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
      B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
      if (Math.min(R, G, B) >= minRGB && Math.max(R, G, B) <= maxRGB) low = C;
      else high = C;
      C = (low + high) * 0.5;
    }
    c.palette[j * 3] = srgb(R);
    c.palette[j * 3 + 1] = srgb(G);
    c.palette[j * 3 + 2] = srgb(B);
  }
}

export function paintHair(
  c: PreparedHair,
  targetCanvas: HTMLCanvasElement,
  state: Partial<HairDyeState> = {},
): HTMLCanvasElement {
  if (targetCanvas.width !== c.W) targetCanvas.width = c.W;
  if (targetCanvas.height !== c.H) targetCanvas.height = c.H;
  const method: HairMethod =
    state.method && HAIR_METHODS.includes(state.method) ? state.method : "full";
  const intensity = param(state.intensity, 0.88);
  selectWeights(
    c,
    method,
    param(state.position, 0.5),
    param(state.range, 0.5),
    param(state.roots, 0),
    num(state.seed, 1) | 0,
  );
  buildPaletteLut(
    c,
    num(state.hue, 215),
    param(state.depth, 0.85),
    param(state.saturation, 0.05),
    param(state.lift, 0.3),
    param(state.fade, 0),
  );
  const src = c.src;
  const dst = c.frame.data;
  const lut = c.palette;
  for (let i = 0; i < c.n; i++) {
    const j = c.idx[i];
    const amount = c.weight[i] * intensity;
    const k = c.shade[i] * 3;
    const grain = c.grain[i];
    dst[j] = src[j] + amount * (lut[k] + grain - src[j]);
    dst[j + 1] = src[j + 1] + amount * (lut[k + 1] + grain - src[j + 1]);
    dst[j + 2] = src[j + 2] + amount * (lut[k + 2] + grain - src[j + 2]);
  }
  targetCanvas.getContext("2d")!.putImageData(c.frame, 0, 0);
  return targetCanvas;
}
