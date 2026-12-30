/* Browser-local free AI hair segmentation via MediaPipe ImageSegmenter (WASM),
 * self-hosted first (zero third-party dependency in China), with graceful fallback
 * to deterministic heuristic masking. Photos NEVER leave the user's browser. */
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
 * Segment hair locally in the browser.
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
      const mask = document.createElement("canvas");
      mask.width = w;
      mask.height = h;
      const mctx = mask.getContext("2d", { willReadFrequently: true })!;
      const img = mctx.createImageData(w, h);
      const dst = img.data;

      // In MediaPipe hair_segmenter, index 1 is hair confidence (index 0 is background).
      const hairConf = res.confidenceMasks?.[1] ?? res.confidenceMasks?.[0];
      if (hairConf) {
        const mw = hairConf.width;
        const mh = hairConf.height;
        const raw = hairConf.getAsFloat32Array();
        let hairPixels = 0;

        for (let y = 0; y < h; y++) {
          const sy = Math.min(mh - 1, Math.floor((y * mh) / h));
          for (let x = 0; x < w; x++) {
            const sx = Math.min(mw - 1, Math.floor((x * mw) / w));
            const prob = raw[sy * mw + sx] ?? 0;
            const soft = prob <= 0.16 ? 0 : prob >= 0.68 ? 1 : (prob - 0.16) / (0.68 - 0.16);
            const alpha = Math.round(soft * soft * (3 - 2 * soft) * 255);
            if (alpha > 0) {
              dst[(y * w + x) * 4 + 3] = alpha;
              if (alpha > 90) hairPixels++;
            }
          }
        }

        if (hairPixels > w * h * 0.008) {
          mctx.putImageData(img, 0, 0);
          const geo = deriveHairGeoFromAlpha(dst, w, h, side);
          return {
            mask,
            geo,
            engine: "mediapipe",
            note: "已用本地 AI 发丝分割（MediaPipe WASM）自动抠图，照片未离开本机",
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
