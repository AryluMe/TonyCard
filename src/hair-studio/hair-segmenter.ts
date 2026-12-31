/* Browser-local free AI hair segmentation via MediaPipe ImageSegmenter (WASM)
 * + fast full-resolution Edge-Aware Guided Alpha Refinement so hair strands hug
 * the actual RGB edges cleanly without coarse 512px staircasing or skin bleed.
 * Photos NEVER leave the user's browser. */
import type { HairGeo, HairSegmentResult } from "./types";
import { estimateHairMask } from "./mask-tools";

const LOCAL_WASM_ROOT = "./mediapipe/wasm";
const CDN_WASM_ROOT =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm";
const LOCAL_MODEL_URL = "./models/hair_segmenter.tflite";
const CDN_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/1/hair_segmenter.tflite";

interface MediaPipeSegmenterLike {
  segment: (image: HTMLCanvasElement) => {
    confidenceMasks?: Array<{ width: number; height: number; getAsFloat32Array: () => Float32Array }>;
    categoryMask?: { width: number; height: number; getAsUint8Array: () => Uint8Array };
    close?: () => void;
  };
}

let segmenterPromise: Promise<MediaPipeSegmenterLike> | null = null;

async function createSegmenter(wasmRoot: string, modelAssetPath: string): Promise<MediaPipeSegmenterLike> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(wasmRoot);
  const seg = await vision.ImageSegmenter.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath,
    },
    runningMode: "IMAGE",
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  });
  return seg as unknown as MediaPipeSegmenterLike;
}

async function getHairSegmenter(): Promise<MediaPipeSegmenterLike> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      try {
        return await createSegmenter(LOCAL_WASM_ROOT, LOCAL_MODEL_URL);
      } catch {
        return await createSegmenter(CDN_WASM_ROOT, CDN_MODEL_URL);
      }
    })().catch((err) => {
      segmenterPromise = null;
      throw err;
    });
  }
  return segmenterPromise;
}

function boxBlurFloat(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    let cnt = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++) {
      sum += src[row + x];
      cnt++;
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / cnt;
      const addIdx = x + r + 1;
      const subIdx = x - r;
      if (addIdx < w) {
        sum += src[row + addIdx];
        cnt++;
      }
      if (subIdx >= 0) {
        sum -= src[row + subIdx];
        cnt--;
      }
    }
  }
  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    let cnt = 0;
    for (let y = 0; y <= Math.min(r, h - 1); y++) {
      sum += tmp[y * w + x];
      cnt++;
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / cnt;
      const addIdx = y + r + 1;
      const subIdx = y - r;
      if (addIdx < h) {
        sum += tmp[addIdx * w + x];
        cnt++;
      }
      if (subIdx >= 0) {
        sum -= tmp[subIdx * w + x];
        cnt--;
      }
    }
  }
  return dst;
}

/**
 * Fast O(N) Guided Filter (He et al.) using the full-resolution luminance guide
 * to snap coarse MediaPipe hair probability maps tightly onto individual hair strands.
 */
function guidedFilterAlpha(
  guide: Float32Array,
  prob: Float32Array,
  w: number,
  h: number,
  radius = 6,
  eps = 0.0018,
): Float32Array {
  const n = w * h;
  const meanI = boxBlurFloat(guide, w, h, radius);
  const meanP = boxBlurFloat(prob, w, h, radius);

  const II = new Float32Array(n);
  const IP = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    II[i] = guide[i] * guide[i];
    IP[i] = guide[i] * prob[i];
  }
  const corrI = boxBlurFloat(II, w, h, radius);
  const corrIP = boxBlurFloat(IP, w, h, radius);

  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varI = Math.max(0, corrI[i] - meanI[i] * meanI[i]);
    const covIP = corrIP[i] - meanI[i] * meanP[i];
    a[i] = covIP / (varI + eps);
    b[i] = meanP[i] - a[i] * meanI[i];
  }

  const meanA = boxBlurFloat(a, w, h, radius);
  const meanB = boxBlurFloat(b, w, h, radius);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = meanA[i] * guide[i] + meanB[i];
    q[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return q;
}

export function deriveHairGeoFromAlpha(
  alphaData: Uint8ClampedArray,
  width: number,
  height: number,
  side: boolean,
): HairGeo {
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let sumX = 0;
  let count = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = alphaData[(y * width + x) * 4 + 3];
      if (a > 90) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        sumX += x;
        count++;
      }
    }
  }

  const valid = count > 64 && maxX > minX && maxY > minY;
  const cx = valid ? Math.max(0.25, Math.min(0.75, sumX / count / width)) : side ? 0.45 : 0.5;
  return {
    left: valid ? minX / width : 0.16,
    right: valid ? maxX / width : 0.84,
    top: valid ? minY / height : 0.1,
    bottom: valid ? maxY / height : 0.72,
    cx,
    part: side ? Math.max(0.24, cx - 0.1) : cx,
    ear: 0.48,
    temple: side ? Math.min(0.84, cx + 0.14) : Math.min(0.85, cx + 0.2),
    bang: 0.36,
    side,
  };
}

/**
 * Segment hair locally in the browser with Guided Image Filter strand refinement.
 * Uses self-hosted MediaPipe hair_segmenter (WASM) first; falls back to heuristic mask cleanly on failure.
 */
export async function segmentHairLocal(
  base: HTMLCanvasElement,
  side: boolean,
): Promise<HairSegmentResult> {
  try {
    const seg = await getHairSegmenter();
    const res = seg.segment(base);
    try {
      const w = base.width;
      const h = base.height;
      const src = base.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
      const mask = document.createElement("canvas");
      mask.width = w;
      mask.height = h;
      const mctx = mask.getContext("2d", { willReadFrequently: true })!;
      const img = mctx.createImageData(w, h);
      const dst = img.data;

      const hairConf = res.confidenceMasks?.[1] ?? res.confidenceMasks?.[0];
      if (hairConf) {
        const mw = hairConf.width;
        const mh = hairConf.height;
        const raw = hairConf.getAsFloat32Array();

        // Bilinearly upsample raw probability map and build luminance guide
        const guide = new Float32Array(w * h);
        const prob = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
          const fy = ((y + 0.5) * mh) / h - 0.5;
          const y0 = Math.max(0, Math.min(mh - 1, Math.floor(fy)));
          const y1 = Math.min(mh - 1, y0 + 1);
          const ty = Math.max(0, fy - y0);
          for (let x = 0; x < w; x++) {
            const pIdx = y * w + x;
            const j = pIdx * 4;
            guide[pIdx] = (0.2126 * src[j] + 0.7152 * src[j + 1] + 0.0722 * src[j + 2]) / 255;

            const fx = ((x + 0.5) * mw) / w - 0.5;
            const x0 = Math.max(0, Math.min(mw - 1, Math.floor(fx)));
            const x1 = Math.min(mw - 1, x0 + 1);
            const tx = Math.max(0, fx - x0);
            const v00 = raw[y0 * mw + x0] ?? 0;
            const v10 = raw[y0 * mw + x1] ?? 0;
            const v01 = raw[y1 * mw + x0] ?? 0;
            const v11 = raw[y1 * mw + x1] ?? 0;
            const top = v00 + (v10 - v00) * tx;
            const bot = v01 + (v11 - v01) * tx;
            prob[pIdx] = top + (bot - top) * ty;
          }
        }

        // Compact r=3 guided filter keeps hair-to-face edges crisp without wide cheek halos
        const refined = guidedFilterAlpha(guide, prob, w, h, Math.max(2, Math.round(w / 280)), 0.0008);

        let hairPixels = 0;
        for (let i = 0; i < w * h; i++) {
          const p = refined[i];
          const soft = p <= 0.22 ? 0 : p >= 0.78 ? 1 : (p - 0.22) / (0.78 - 0.22);
          const alpha = Math.round(soft * soft * (3 - 2 * soft) * 255);
          if (alpha > 0) {
            dst[i * 4 + 3] = alpha;
            if (alpha > 90) hairPixels++;
          }
        }

        if (hairPixels > w * h * 0.008) {
          mctx.putImageData(img, 0, 0);
          const geo = deriveHairGeoFromAlpha(dst, w, h, side);
          return {
            mask,
            geo,
            engine: "mediapipe",
            note: "已用本地 AI 发丝分割 + 边缘导向精修自动抠图，照片未离开本机",
          };
        }
      }
    } finally {
      res.close?.();
    }
  } catch {
    // Graceful fallback below
  }

  const fallback = estimateHairMask(base, side);
  return {
    mask: fallback.mask,
    geo: fallback.geo,
    engine: "heuristic",
    note: "已使用离线颜色初筛（AI 模型不可用），可用画笔快速精修边缘",
  };
}
