/* Local-only IndexedDB persistence + portable .hairpack.json import/export. */
import type {
  HairDyeState,
  HairGeo,
  HairPackBundle,
  HairPackStyleEntry,
  HairSavedPlan,
  HairStyleRuntime,
  HairViewRuntime,
} from "./types";
import { DEFAULT_DYE_STATE, HAIR_METHODS } from "./presets";

const DB_NAME = "tonycard-studio-v1";
const DB_VERSION = 1;
const STORE_STYLES = "styles";
const STORE_PLANS = "plans";

export const HAIR_PACK_FORMAT = "tonycard-hair-pack/v1" as const;

interface StoredStyleRecord {
  id: string;
  label: string;
  images: [Blob, Blob | null];
  masks: [Blob, Blob | null];
  geos: [HairGeo, HairGeo | null];
  sizes?: [[number, number], [number, number] | null];
  source: "local" | "pack" | "byok";
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("当前浏览器不支持本地 IndexedDB 持久化"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_STYLES)) {
        db.createObjectStore(STORE_STYLES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PLANS)) {
        db.createObjectStore(STORE_PLANS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("无法打开本地存储"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("本地写入失败"));
    tx.onabort = () => reject(tx.error ?? new Error("本地写入已中止"));
  });
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime = "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("画布编码失败"))),
      mime,
      quality,
    );
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error ?? new Error("读取图片失败"));
    fr.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  return res.blob();
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("图片解码失败"));
    im.src = src;
  });
}

export async function blobToCanvas(
  blob: Blob,
  maxSide = 1280,
): Promise<{ canvas: HTMLCanvasElement; nativeSize: [number, number] }> {
  const url = URL.createObjectURL(blob);
  try {
    const im = await loadImageElement(url);
    const nw = im.naturalWidth;
    const nh = im.naturalHeight;
    const scale = Math.min(1, maxSide / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * scale));
    const h = Math.max(1, Math.round(nh * scale));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(im, 0, 0, w, h);
    return { canvas: c, nativeSize: [nw, nh] };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function maskBlobToCanvas(blob: Blob, w: number, h: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(blob);
  try {
    const im = await loadImageElement(url);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(im, 0, 0, w, h);
    if (im.naturalWidth !== w || im.naturalHeight !== h) {
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let j = 3; j < d.length; j += 4) if (d[j] < 6) d[j] = 0;
      ctx.putImageData(img, 0, 0);
    }
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadAllStoredStyles(): Promise<HairStyleRuntime[]> {
  try {
    const db = await openDb();
    const records = await new Promise<StoredStyleRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_STYLES, "readonly");
      const req = tx.objectStore(STORE_STYLES).getAll();
      req.onsuccess = () => resolve((req.result as StoredStyleRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    records.sort((a, b) => a.createdAt - b.createdAt);
    const styles: HairStyleRuntime[] = [];
    for (const rec of records) {
      const { canvas: frontBase, nativeSize: frontNative } = await blobToCanvas(rec.images[0], 1280);
      const frontMask = await maskBlobToCanvas(rec.masks[0], frontBase.width, frontBase.height);
      const frontView: HairViewRuntime = {
        base: frontBase,
        mask: frontMask,
        geo: rec.geos[0] ?? { side: false },
        nativeSize: rec.sizes?.[0] ?? frontNative,
      };

      let sideView: HairViewRuntime | null = null;
      if (rec.images[1] && rec.masks[1]) {
        const { canvas: sideBase, nativeSize: sideNative } = await blobToCanvas(rec.images[1], 1280);
        const sideMask = await maskBlobToCanvas(rec.masks[1], sideBase.width, sideBase.height);
        sideView = {
          base: sideBase,
          mask: sideMask,
          geo: rec.geos[1] ?? { side: true },
          nativeSize: rec.sizes?.[1] ?? sideNative,
        };
      }

      styles.push({
        id: rec.id,
        label: rec.label,
        views: [frontView, sideView],
        persisted: true,
        source: rec.source,
        createdAt: rec.createdAt,
      });
    }
    return styles;
  } catch {
    return [];
  }
}

export async function saveStyleToDb(style: HairStyleRuntime): Promise<void> {
  const db = await openDb();
  const frontImg = await canvasToBlob(style.views[0].base, "image/jpeg", 0.94);
  const frontMask = await canvasToBlob(style.views[0].mask, "image/png");
  const side = style.views[1];
  const sideImg = side ? await canvasToBlob(side.base, "image/jpeg", 0.94) : null;
  const sideMask = side ? await canvasToBlob(side.mask, "image/png") : null;

  const rec: StoredStyleRecord = {
    id: style.id,
    label: style.label,
    images: [frontImg, sideImg],
    masks: [frontMask, sideMask],
    geos: [style.views[0].geo, side ? side.geo : null],
    sizes: [
      style.views[0].nativeSize ?? [style.views[0].base.width, style.views[0].base.height],
      side ? (side.nativeSize ?? [side.base.width, side.base.height]) : null,
    ],
    source: style.source === "pack" ? "pack" : style.source === "byok" ? "byok" : "local",
    createdAt: style.createdAt,
  };
  const tx = db.transaction(STORE_STYLES, "readwrite");
  tx.objectStore(STORE_STYLES).put(rec);
  await txDone(tx);
}

export async function deleteStyleFromDb(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_STYLES, "readwrite");
  tx.objectStore(STORE_STYLES).delete(id);
  await txDone(tx);
}

export function sanitizeDyeState(raw: Partial<HairDyeState> | null | undefined): HairDyeState | null {
  if (!raw || !raw.method || !HAIR_METHODS.includes(raw.method)) return null;
  const s: HairDyeState = { ...DEFAULT_DYE_STATE, method: raw.method };
  for (const key of Object.keys(DEFAULT_DYE_STATE) as (keyof HairDyeState)[]) {
    if (key === "method") continue;
    const v = raw[key];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if (key === "seed") s.seed = v >>> 0;
    else if (key === "hue") s.hue = Math.max(0, Math.min(360, v));
    else s[key] = Math.max(0, Math.min(1, v));
  }
  return s;
}

export async function loadStoredPlans(): Promise<HairSavedPlan[]> {
  try {
    const db = await openDb();
    const items = await new Promise<HairSavedPlan[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PLANS, "readonly");
      const req = tx.objectStore(STORE_PLANS).getAll();
      req.onsuccess = () => resolve((req.result as HairSavedPlan[]) || []);
      req.onerror = () => reject(req.error);
    });
    return items
      .map((p) => {
        const clean = sanitizeDyeState(p.state);
        return clean ? { ...p, state: clean } : null;
      })
      .filter((x): x is HairSavedPlan => Boolean(x))
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function savePlanToDb(plan: HairSavedPlan): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PLANS, "readwrite");
  tx.objectStore(STORE_PLANS).put(plan);
  await txDone(tx);
}

export async function deletePlanFromDb(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PLANS, "readwrite");
  tx.objectStore(STORE_PLANS).delete(id);
  await txDone(tx);
}

export function validateHairPack(raw: unknown): HairPackBundle {
  if (!raw || typeof raw !== "object") throw new Error("造型包格式无效");
  const obj = raw as Record<string, unknown>;
  if (obj.format !== HAIR_PACK_FORMAT || !Array.isArray(obj.styles) || obj.styles.length === 0) {
    throw new Error(`不是受支持的造型包（需要 ${HAIR_PACK_FORMAT}）`);
  }
  const styles: HairPackStyleEntry[] = [];
  for (const item of obj.styles) {
    if (!item || typeof item !== "object") throw new Error("造型包条目损坏");
    const it = item as Record<string, unknown>;
    const validImageArray =
      Array.isArray(it.images) &&
      (it.images.length === 1 || it.images.length === 2) &&
      it.images.every((u) => typeof u === "string" && u.startsWith("data:image/"));
    const validMaskArray =
      Array.isArray(it.masks) &&
      it.masks.length === (Array.isArray(it.images) ? it.images.length : -1) &&
      it.masks.every((u) => typeof u === "string" && u.startsWith("data:image/"));
    if (typeof it.label !== "string" || !validImageArray || !validMaskArray) {
      throw new Error("造型包图片或发区数据无效");
    }
    const imgs = it.images as string[];
    const msks = it.masks as string[];
    const count = imgs.length;
    const rawGeos = Array.isArray(it.geos) && it.geos.length === count ? (it.geos as HairGeo[]) : null;
    const geos =
      count === 2
        ? ([rawGeos?.[0] ?? { side: false }, rawGeos?.[1] ?? { side: true }] as [HairGeo, HairGeo])
        : ([rawGeos?.[0] ?? { side: false }] as [HairGeo]);
    const sizes =
      Array.isArray(it.sizes) && it.sizes.length === count
        ? (it.sizes as [[number, number]] | [[number, number], [number, number]])
        : undefined;

    styles.push({
      id: typeof it.id === "string" && it.id.trim() ? it.id.trim() : `pack-${Date.now()}-${styles.length}`,
      label: it.label.trim().slice(0, 18) || `造型 ${styles.length + 1}`,
      images: count === 2 ? [imgs[0], imgs[1]] : [imgs[0]],
      masks: count === 2 ? [msks[0], msks[1]] : [msks[0]],
      geos,
      sizes,
    });
  }
  return {
    format: HAIR_PACK_FORMAT,
    exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : new Date().toISOString(),
    defaultStyleIndex: typeof obj.defaultStyleIndex === "number" ? obj.defaultStyleIndex : 0,
    styles,
  };
}

export async function buildHairPackFromStyles(styles: HairStyleRuntime[]): Promise<HairPackBundle> {
  const entries: HairPackStyleEntry[] = [];
  for (const s of styles) {
    const img0 = await blobToDataUrl(await canvasToBlob(s.views[0].base, "image/jpeg", 0.94));
    const m0 = await blobToDataUrl(await canvasToBlob(s.views[0].mask, "image/png"));
    const side = s.views[1];
    if (side) {
      const img1 = await blobToDataUrl(await canvasToBlob(side.base, "image/jpeg", 0.94));
      const m1 = await blobToDataUrl(await canvasToBlob(side.mask, "image/png"));
      entries.push({
        id: s.id,
        label: s.label,
        images: [img0, img1],
        masks: [m0, m1],
        geos: [s.views[0].geo, side.geo],
        sizes: [
          s.views[0].nativeSize ?? [s.views[0].base.width, s.views[0].base.height],
          side.nativeSize ?? [side.base.width, side.base.height],
        ],
      });
    } else {
      entries.push({
        id: s.id,
        label: s.label,
        images: [img0],
        masks: [m0],
        geos: [s.views[0].geo],
        sizes: [s.views[0].nativeSize ?? [s.views[0].base.width, s.views[0].base.height]],
      });
    }
  }
  return {
    format: HAIR_PACK_FORMAT,
    exportedAt: new Date().toISOString(),
    defaultStyleIndex: 0,
    styles: entries,
  };
}

export async function hydrateHairPackEntry(
  entry: HairPackStyleEntry,
  baseTime: number,
  idx: number,
): Promise<HairStyleRuntime> {
  const frontImgBlob = await dataUrlToBlob(entry.images[0]);
  const frontMaskBlob = await dataUrlToBlob(entry.masks[0]);
  const { canvas: frontBase, nativeSize: frontNative } = await blobToCanvas(frontImgBlob, 1280);
  const frontMask = await maskBlobToCanvas(frontMaskBlob, frontBase.width, frontBase.height);
  const frontView: HairViewRuntime = {
    base: frontBase,
    mask: frontMask,
    geo: { ...(entry.geos[0] ?? {}), side: false },
    nativeSize: entry.sizes?.[0] ?? frontNative,
  };

  let sideView: HairViewRuntime | null = null;
  if (entry.images.length === 2 && entry.masks.length === 2) {
    const sideImgBlob = await dataUrlToBlob(entry.images[1]);
    const sideMaskBlob = await dataUrlToBlob(entry.masks[1]);
    const { canvas: sideBase, nativeSize: sideNative } = await blobToCanvas(sideImgBlob, 1280);
    const sideMask = await maskBlobToCanvas(sideMaskBlob, sideBase.width, sideBase.height);
    sideView = {
      base: sideBase,
      mask: sideMask,
      geo: { ...(entry.geos[1] ?? {}), side: true },
      nativeSize: entry.sizes?.[1] ?? sideNative,
    };
  }

  return {
    id: `${entry.id}-${baseTime}-${idx}`,
    label: entry.label,
    views: [frontView, sideView],
    persisted: true,
    source: "pack",
    createdAt: baseTime + idx,
  };
}
