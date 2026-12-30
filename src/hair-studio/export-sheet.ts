/* Local-only 1800px salon design sheet exporter (supports both dual-view and single-view styles). */
import type { HairDyeState } from "./types";

const W = 1800;
const M = 84;
const GAP = 32;
const INNER = W - 2 * M;
const paper = "#FAF7F1";
const ink = "#1D1D1F";
const accent = "#5B5BD6";
const secondary = "#6E6E73";
const rule = "#E5E5EA";
const matte = "#F2F2F7";
const sans = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC",sans-serif';
const digits = '"SF Pro Display","Segoe UI","Helvetica Neue",Arial,' + sans;
const mono = '"SFMono-Regular","Consolas","Liberation Mono",monospace';

const PARAMETERS: Array<[string, keyof HairDyeState]> = [
  ["色相", "hue"],
  ["明度", "depth"],
  ["饱和度", "saturation"],
  ["浓度", "intensity"],
  ["染色位置", "position"],
  ["覆盖范围", "range"],
  ["褪色", "fade"],
  ["发根", "roots"],
  ["提浅", "lift"],
];

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const clean = (v: unknown) => String(v ?? "").replace(/\s+/gu, " ").trim() || "—";
const font = (size: number, weight = 400, family = sans) => `${weight} ${size}px ${family}`;

function labelBlock(
  ctx: CanvasRenderingContext2D,
  value: string,
  maxWidth: number,
  size: number,
  minimum: number,
  weight: number,
) {
  const text = clean(value);
  let cur = size;
  while (cur > minimum) {
    ctx.font = font(cur, weight);
    if (ctx.measureText(text).width <= maxWidth) break;
    cur -= 2;
  }
  ctx.font = font(cur, weight);
  const lines: string[] = [];
  let row = "";
  for (const ch of text) {
    if (row && ctx.measureText(row + ch).width > maxWidth) {
      lines.push(row.trim());
      row = "";
    }
    row += ch;
  }
  if (row.trim()) lines.push(row.trim());
  const lineHeight = Math.ceil(cur * 1.28);
  return { lines, size: cur, weight, lineHeight, height: lines.length * lineHeight };
}

export interface DesignSheetInput {
  front: HTMLCanvasElement;
  side: HTMLCanvasElement | null;
  baseFront: HTMLCanvasElement;
  baseSide: HTMLCanvasElement | null;
  styleLabel: string;
  methodLabel: string;
  colorName: string;
  hex: string;
  settings: HairDyeState;
}

export function renderDesignSheet(data: DesignSheetInput): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = W;
  const ctx = c.getContext("2d")!;

  const title = labelBlock(ctx, data.styleLabel, 922, 80, 48, 600);
  const method = labelBlock(ctx, data.methodLabel, 816, 40, 32, 500);
  const color = labelBlock(ctx, data.colorName, 446, 48, 34, 600);
  const header = Math.max(185, title.height + 16 + method.height, color.height + 112);
  const imageY = 118 + header + 100;
  const usable = INNER - GAP;

  const hasSide = Boolean(data.side);
  const a = data.front.width / data.front.height;
  const b = data.side ? data.side.width / data.side.height : a;
  const left = hasSide ? Math.round(usable * clamp(a / (a + b), 0.36, 0.64)) : Math.round(usable * 0.5);
  const right = usable - left;
  const imageH = clamp(Math.round(Math.max(left / a, right / b)), 520, 1280);
  const panelY = imageY + imageH + 68;
  const noteY = panelY + 542;
  c.height = noteY + 152;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
  };
  const drawText = (
    val: string,
    x: number,
    y: number,
    size: number,
    fill = ink,
    weight = 400,
    family = sans,
    tracking = 0,
  ) => {
    ctx.fillStyle = fill;
    ctx.font = font(size, weight, family);
    if (!tracking) {
      ctx.fillText(val, x, y);
      return;
    }
    let curX = x;
    for (const ch of val) {
      ctx.fillText(ch, curX, y);
      curX += ctx.measureText(ch).width + tracking;
    }
  };
  const drawBlock = (blk: ReturnType<typeof labelBlock>, x: number, top: number) => {
    blk.lines.forEach((line, i) => drawText(line, x, top + blk.lineHeight * (i + 0.5), blk.size, ink, blk.weight));
  };
  const picture = (src: HTMLCanvasElement, x: number, y: number, w: number, h: number) => {
    rect(x, y, w, h, matte);
    const k = Math.min(w / src.width, h / src.height);
    const pw = k * src.width;
    const ph = k * src.height;
    ctx.drawImage(src, x + (w - pw) / 2, y + (h - ph) / 2, pw, ph);
  };
  const drawView = (src: HTMLCanvasElement, caption: string, x: number, w: number) => {
    drawText(caption, x, imageY - 44, 34, secondary, 500, sans, 5);
    const labelW = ctx.measureText(caption).width + 36;
    rect(x + labelW, imageY - 45, Math.max(40, w - labelW), 2, rule);
    picture(src, x, imageY, w, imageH);
  };

  rect(0, 0, W, c.height, paper);
  rect(M, 73, 46, 5, accent);
  drawText("TONYCARD · 发型设计卡", M + 68, 76, 30, accent, 600, sans, 6);

  const titleTop = 118 + (header - title.height - 16 - method.height) / 2;
  drawBlock(title, M, titleTop);
  const methodTop = titleTop + title.height + 16;
  drawText("染法", M, methodTop + method.lineHeight / 2, 32, accent, 500, sans, 5);
  drawBlock(method, M + 106, methodTop);

  const mid = 118 + header / 2;
  const chipX = W - M - 638;
  rect(chipX, mid - 78, 156, 156, rule);
  rect(chipX + 2, mid - 76, 152, 152, data.hex.toUpperCase());
  const colorX = chipX + 192;
  const colorTop = mid - (color.height + 112) / 2;
  drawText("目标发色", colorX, colorTop + 19, 30, secondary, 400, sans, 3);
  drawBlock(color, colorX, colorTop + 55);
  drawText(data.hex.toUpperCase(), colorX, colorTop + 90 + color.height, 34, secondary, 500, mono, 2);

  if (data.side) {
    drawView(data.front, "正面试色", M, left);
    drawView(data.side, "斜侧试色", M + left + GAP, right);
  } else {
    // Single-photo layout: side-by-side dyed result vs original base photo
    drawView(data.front, "目标试色", M, left);
    drawView(data.baseFront, "原色基准", M + left + GAP, right);
  }

  drawText("原色对照", M, panelY + 24, 40, ink, 600, sans, 3);
  const thumbW = data.baseSide ? 238 : 340;
  const thumbH = 320;
  const thumbY = panelY + 92;
  picture(data.baseFront, M, thumbY, thumbW, thumbH);
  drawText("正面原色", M, thumbY + thumbH + 50, 30, secondary, 400, sans, 4);
  if (data.baseSide) {
    picture(data.baseSide, M + thumbW + 24, thumbY, thumbW, thumbH);
    drawText("斜侧原色", M + thumbW + 24, thumbY + thumbH + 50, 30, secondary, 400, sans, 4);
  }

  const gridX = M + 628;
  rect(M + 562, panelY, 2, 482, rule);
  drawText("模拟参数", gridX, panelY + 24, 40, ink, 600, sans, 3);
  const col = (W - M - gridX + 48) / 3;
  PARAMETERS.forEach(([label, key], i) => {
    const x = gridX + (i % 3) * col;
    const y = panelY + 92 + Math.floor(i / 3) * 143;
    const raw = data.settings[key];
    const isNum = typeof raw === "number" && Number.isFinite(raw);
    const angle = key === "hue";
    const value = isNum ? String(Math.round(angle ? raw : 100 * clamp(raw, 0, 1))) : "—";
    const unit = isNum ? (angle ? "°" : "%") : "";
    rect(Math.round(x), y, Math.round(col - 48), 2, rule);
    drawText(label, x, y + 39, 30, secondary);
    drawText(value, x, y + 97, 52, ink, 500, digits);
    const vw = ctx.measureText(value).width;
    drawText(unit, x + vw + 5, y + (angle ? 90 : 103), angle ? 38 : 30, accent, 500, digits);
  });

  rect(M, noteY, INNER, 2, rule);
  drawText("屏幕参考", M, noteY + 69, 30, accent, 600, sans, 4);
  drawText("色号与参数仅用于与理发师沟通，实际发色会因底色、发质和光线而异。", M + 188, noteY + 69, 30, secondary);
  return c;
}

export async function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((res) => (res ? resolve(res) : reject(new Error("生成 PNG 失败"))), "image/png");
  });
  downloadBlob(blob, filename);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
