/* Client-side automatic hair mask initializer + zero-PII synthetic demo generator. */
import type { HairGeo, HairStyleRuntime } from "./types";

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 + 1e-6)));
  return t * t * (3 - 2 * t);
};

/**
 * Fast browser-only heuristic hair mask for freshly uploaded photos.
 * Users can immediately refine edges with the interactive brush, or plug in a
 * HairPreprocessorAdapter (e.g. local ONNX face-parsing) later.
 */
export function estimateHairMask(base: HTMLCanvasElement, side: boolean): { mask: HTMLCanvasElement; geo: HairGeo } {
  const w = base.width;
  const h = base.height;
  const ctx = base.getContext("2d", { willReadFrequently: true })!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const mask = document.createElement("canvas");
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext("2d", { willReadFrequently: true })!;
  const out = mctx.createImageData(w, h);
  const dst = out.data;

  // Estimate background lightness from top corners
  let bgLum = 210;
  let bgSamples = 0;
  let bgSum = 0;
  for (let y = 2; y < Math.min(24, h); y += 3) {
    for (const x of [4, 12, w - 5, w - 13]) {
      if (x >= 0 && x < w) {
        const j = (y * w + x) * 4;
        bgSum += 0.2126 * src[j] + 0.7152 * src[j + 1] + 0.0722 * src[j + 2];
        bgSamples++;
      }
    }
  }
  if (bgSamples > 0) bgLum = bgSum / bgSamples;
  const lumHigh = Math.min(160, Math.max(115, bgLum * 0.74));

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  const cx = side ? 0.44 : 0.5;
  const faceX = side ? 0.31 : 0.5;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    if (ny < 0.04 || ny > 0.78) continue;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      if (nx < 0.05 || nx > 0.95) continue;
      const j = (y * w + x) * 4;
      const r = src[j];
      const g = src[j + 1];
      const b = src[j + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const rg = r - g;
      const rb = r - b;

      // Soft exclusion of central eyes/nose/mouth oval
      const fdx = (nx - faceX) / (side ? 0.14 : 0.17);
      const fdy = (ny - 0.51) / 0.145;
      const faceDist = Math.hypot(fdx, fdy);
      const outsideFace = smoothstep(0.88, 1.12, faceDist);

      // Soft exclusion of lower neck/chest center
      const ndx = (nx - cx) / 0.18;
      const outsideChest = ny > 0.65 && Math.abs(ndx) < 1 ? 0 : 1;

      const dark = 1 - smoothstep(68, lumHigh, lum);
      const cool = (1 - smoothstep(14, 28, rg)) * (1 - smoothstep(22, 46, rb));
      const a = dark * cool * outsideFace * outsideChest;
      const alpha = a > 0.06 ? Math.round(Math.min(1, a * 1.35) * 255) : 0;
      if (alpha > 0) {
        dst[j + 3] = alpha;
        if (alpha > 90) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  mctx.putImageData(out, 0, 0);

  const valid = maxX > minX && maxY > minY;
  const geo: HairGeo = {
    left: valid ? minX / w : 0.16,
    right: valid ? maxX / w : 0.84,
    top: valid ? minY / h : 0.1,
    bottom: valid ? maxY / h : 0.7,
    cx,
    part: side ? 0.34 : 0.49,
    ear: 0.47,
    temple: side ? 0.56 : 0.7,
    bang: 0.36,
    side,
  };
  return { mask, geo };
}

/**
 * Procedural zero-PII illustrated portrait for demo / open-source preview.
 * Never embeds any real human photo.
 */
export function buildSyntheticDemoStyle(): HairStyleRuntime {
  const mkView = (side: boolean) => {
    const w = 540;
    const h = 720;
    const base = document.createElement("canvas");
    base.width = w;
    base.height = h;
    const ctx = base.getContext("2d", { willReadFrequently: true })!;

    // Soft studio background
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#ecebe6");
    bg.addColorStop(1, "#dfddd6");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // White crewneck T-shirt silhouette
    ctx.fillStyle = "#f4f4f2";
    ctx.beginPath();
    ctx.ellipse(side ? 290 : 270, 720, 225, 220, 0, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = "#d9d9d4";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(side ? 255 : 270, 515, 76, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();

    // Neck & head skin silhouette
    ctx.fillStyle = "#e0bea7";
    ctx.fillRect(side ? 215 : 225, 430, 92, 115);
    ctx.fillStyle = "#ebd0bc";
    ctx.beginPath();
    ctx.ellipse(side ? 235 : 270, 325, side ? 102 : 112, 146, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle schematic facial landmarks (non-identifying)
    ctx.fillStyle = "#4d3e37";
    if (!side) {
      ctx.beginPath();
      ctx.ellipse(222, 315, 11, 6, 0, 0, Math.PI * 2);
      ctx.ellipse(318, 315, 11, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#b58b77";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(246, 404);
      ctx.quadraticCurveTo(270, 412, 294, 404);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(196, 315, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#b58b77";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(160, 402);
      ctx.quadraticCurveTo(182, 408, 198, 402);
      ctx.stroke();
    }

    // Hair mask & textured hair strands
    const mask = document.createElement("canvas");
    mask.width = w;
    mask.height = h;
    const mctx = mask.getContext("2d", { willReadFrequently: true })!;

    const drawHairShape = (target: CanvasRenderingContext2D, fill: string | CanvasGradient) => {
      target.fillStyle = fill;
      target.beginPath();
      if (!side) {
        target.moveTo(270, 108);
        target.bezierCurveTo(145, 108, 92, 215, 96, 365);
        target.bezierCurveTo(96, 445, 118, 492, 152, 512);
        target.bezierCurveTo(175, 455, 162, 375, 165, 295);
        target.bezierCurveTo(195, 255, 245, 240, 270, 195);
        target.bezierCurveTo(298, 240, 345, 255, 375, 295);
        target.bezierCurveTo(378, 375, 365, 455, 388, 512);
        target.bezierCurveTo(422, 492, 444, 445, 444, 365);
        target.bezierCurveTo(448, 215, 395, 108, 270, 108);
      } else {
        target.moveTo(260, 112);
        target.bezierCurveTo(155, 118, 115, 200, 122, 305);
        target.bezierCurveTo(156, 260, 210, 232, 275, 272);
        target.bezierCurveTo(305, 315, 300, 415, 295, 498);
        target.bezierCurveTo(368, 508, 435, 468, 442, 378);
        target.bezierCurveTo(452, 225, 385, 110, 260, 112);
      }
      target.closePath();
      target.fill();
    };

    drawHairShape(mctx, "#000000");

    // Draw rich multi-strand hair texture inside mask on base canvas
    ctx.save();
    drawHairShape(ctx, "#23201e");
    ctx.clip();
    const grad = ctx.createLinearGradient(0, 110, 0, 520);
    grad.addColorStop(0, "#1c1917");
    grad.addColorStop(0.38, "#3a3531");
    grad.addColorStop(0.65, "#262220");
    grad.addColorStop(1, "#1a1816");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 90, w, 460);
    for (let i = 0; i < 240; i++) {
      const sx = 95 + (i / 240) * 355;
      const shade = 22 + ((i * 37) % 48);
      ctx.strokeStyle = `rgba(${shade + 12},${shade + 8},${shade + 4},0.55)`;
      ctx.lineWidth = 1.4 + (i % 3) * 0.6;
      ctx.beginPath();
      ctx.moveTo(sx, 110 + (i % 19));
      ctx.bezierCurveTo(
        sx + Math.sin(i * 0.7) * 28,
        245,
        sx - Math.cos(i * 0.5) * 34,
        380,
        sx + Math.sin(i * 1.1) * 24,
        520,
      );
      ctx.stroke();
    }
    ctx.restore();

    const geo: HairGeo = side
      ? { left: 0.22, right: 0.82, top: 0.15, bottom: 0.71, cx: 0.45, part: 0.34, ear: 0.47, temple: 0.56, bang: 0.36, side: true }
      : { left: 0.17, right: 0.83, top: 0.15, bottom: 0.71, cx: 0.5, part: 0.5, ear: 0.47, temple: 0.7, bang: 0.36, side: false };

    return { base, mask, geo, nativeSize: [w, h] as [number, number] };
  };

  return {
    id: "synthetic-demo",
    label: "合成示例",
    views: [mkView(false), mkView(true)],
    persisted: false,
    source: "demo",
    createdAt: 0,
  };
}
