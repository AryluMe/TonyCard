import type { HairDyeState, HairMethod } from "./types";

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const WHEEL = [29, 57, 110, 128, 142, 156, 195, 249, 264, 294, 328, 357, 389];

export const HAIR_METHODS: readonly HairMethod[] = [
  "full",
  "streaks",
  "ear",
  "inner",
  "tips",
  "bangs",
  "split",
  "halo",
];

export interface HairMethodMeta {
  id: HairMethod;
  label: string;
  note: string;
  posLabel?: string;
  rangeLabel?: string;
}

export const HAIR_METHOD_META: Record<HairMethod, HairMethodMeta> = {
  full: { id: "full", label: "全染", note: "整头均匀上色，保留发丝原有的明暗层次。" },
  streaks: {
    id: "streaks",
    label: "细挑染",
    note: "沿发丝挑出细束。调整左右重心，或换一组挑染发束。",
    posLabel: "挑染重心",
    rangeLabel: "挑染密度",
  },
  ear: {
    id: "ear",
    label: "挂耳染",
    note: "只染耳侧的一绺头发。调节落点与宽度，斜侧看更清楚。",
    posLabel: "耳侧位置",
    rangeLabel: "发束宽度",
  },
  inner: {
    id: "inner",
    label: "内层染",
    note: "让颜色从内层透出来。起染位置越靠右，颜色越靠近发尾。",
    posLabel: "起染位置",
    rangeLabel: "内层范围",
  },
  tips: {
    id: "tips",
    label: "发尾染",
    note: "保留发根原色，向发尾渐变。起染位置越靠右，起点越低。",
    posLabel: "起染位置",
    rangeLabel: "渐变范围",
  },
  bangs: {
    id: "bangs",
    label: "刘海染",
    note: "只为额前发束上色。左右移动染色中心，调节覆盖宽度。",
    posLabel: "刘海位置",
    rangeLabel: "覆盖范围",
  },
  split: {
    id: "split",
    label: "分区染",
    note: "分界线左侧上色，右侧保留原色。过渡越柔和，边界越自然。",
    posLabel: "分界位置",
    rangeLabel: "过渡柔和度",
  },
  halo: {
    id: "halo",
    label: "轮廓染",
    note: "沿脸周提亮发束。移动位置可让颜色贴近或远离脸部。",
    posLabel: "轮廓位置",
    rangeLabel: "发束宽度",
  },
};

export interface GrowthTimelinePreset {
  id: string;
  label: string;
  sublabel: string;
  fade: number;
  roots: number;
}

export const GROWTH_TIMELINE_PRESETS: readonly GrowthTimelinePreset[] = [
  { id: "day-1", label: "刚染完", sublabel: "第 1 天", fade: 0, roots: 0 },
  { id: "week-2", label: "2 周后", sublabel: "轻度褪色 · 微露发根", fade: 0.28, roots: 0.16 },
  { id: "month-1", label: "1 个月", sublabel: "明显褪色 · 长出黑根", fade: 0.58, roots: 0.36 },
  { id: "month-2", label: "2 个月", sublabel: "大面积褪浅 · 明显黑根", fade: 0.85, roots: 0.62 },
];

export const DEFAULT_DYE_STATE: HairDyeState = Object.freeze({
  method: "full",
  hue: 215,
  depth: 0.85,
  saturation: 0.05,
  intensity: 0.88,
  position: 0.5,
  range: 0.5,
  fade: 0,
  roots: 0,
  lift: 0.3,
  seed: 1,
});

function polar(hue: number): number {
  const w = (((hue % 360) + 360) % 360) / 30;
  const i = Math.floor(w);
  return (mix(WHEEL[i], WHEEL[i + 1], w - i) * Math.PI) / 180;
}

function oklabToLinearRgb(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function hexOf(vec: [number, number, number]): string {
  return (
    "#" +
    vec
      .map((v) => {
        const x = clamp(v);
        const srgb = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
        return Math.round(255 * srgb)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

export function targetHex(s: Pick<HairDyeState, "hue" | "depth" | "saturation">): string {
  const angle = polar(s.hue);
  const d = s.depth;
  const sat = s.saturation;
  const L = d < 0.12 ? (0.26988 * d) / 0.12 : d > 0.92 ? 0.78908 + (0.21092 * (d - 0.92)) / 0.08 : 0.192 + 0.649 * d;
  const C = sat <= 0.7 ? 0.234 * sat : 0.1638 + ((0.34 - 0.1638) * (sat - 0.7)) / 0.3;
  return hexOf(oklabToLinearRgb(L, C * Math.cos(angle), C * Math.sin(angle)));
}

export function hexToDyeTone(
  hex: string,
  fallbackHue = 215,
): Pick<HairDyeState, "hue" | "depth" | "saturation"> {
  const pairs = hex.slice(1).match(/../g);
  if (!pairs || pairs.length !== 3) return { hue: fallbackHue, depth: 0.5, saturation: 0.3 };
  const [r, g, b] = pairs.map((v) => {
    const x = parseInt(v, 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const v = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * v;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * v;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * v;
  const C = Math.hypot(a, y);
  const angle = (((Math.atan2(y, a) * 180) / Math.PI - 29 + 360) % 360) + 29;
  const i = Math.max(0, WHEEL.findIndex((x) => x > angle) - 1);
  return {
    hue: C < 1e-6 ? fallbackHue : (i + (angle - WHEEL[i]) / (WHEEL[i + 1] - WHEEL[i])) * 30,
    depth: clamp(
      L < 0.26988 ? (L * 0.12) / 0.26988 : L > 0.78908 ? 0.92 + (0.08 * (L - 0.78908)) / 0.21092 : (L - 0.192) / 0.649,
    ),
    saturation: C < 1e-6 ? 0 : clamp(C <= 0.1638 ? C / 0.234 : 0.7 + (0.3 * (C - 0.1638)) / (0.34 - 0.1638)),
  };
}

export function previewFadeHex(
  s: Pick<HairDyeState, "hue" | "depth" | "saturation">,
  fade: number,
  lift: number,
): string {
  const angle = polar(s.hue);
  const warm = 0.5 + 0.5 * Math.cos(((s.hue - 36) * Math.PI) / 180);
  const t = clamp((warm - 0.25) / 0.55);
  const gold = t * t * (3 - 2 * t);
  const residue = fade * fade * 0.64;
  const a = mix(Math.cos(angle), mix(-0.18, 0.23, gold), residue);
  const b = mix(Math.sin(angle), mix(-0.52, 0.97, gold), residue);
  const C = 0.234 * s.saturation * (1 - 0.73 * fade);
  const light = 0.192 + 0.649 * s.depth + lift * (0.155 - 0.087 * s.depth);
  const L = mix(light, 0.795 + 0.06 * (warm - 0.5) * s.saturation, fade * 0.32);
  return hexOf(oklabToLinearRgb(L, C * a, C * b));
}

export interface HairColorPreset {
  name: string;
  group: "silver" | "natural" | "vivid";
  patch: Pick<HairDyeState, "hue" | "depth" | "saturation" | "lift">;
  hex: string;
  light: boolean;
}

const RAW_PRESETS: Array<[string, "silver" | "natural" | "vivid", number, number, number, number]> = [
  // Row 1: Silver & White-Blonde collection
  ["纯白雪银", "silver", 215, 0.96, 0.015, 0.55],
  ["冷光白金", "silver", 48, 0.94, 0.08, 0.45],
  ["月光银", "silver", 215, 0.85, 0.05, 0.3],
  ["雾感银灰", "silver", 215, 0.68, 0.04, 0.15],
  ["枪灰暗银", "silver", 218, 0.46, 0.06, 0],
  ["冰蓝银", "silver", 208, 0.82, 0.16, 0.28],
  ["丁香紫银", "silver", 274, 0.8, 0.14, 0.25],
  // Row 2: Classic Browns & Blondes
  ["黑茶棕", "natural", 25, 0.15, 0.075, 0],
  ["浓咖棕", "natural", 18, 0.32, 0.2, 0],
  ["暖茶棕", "natural", 25, 0.5, 0.34, 0],
  ["焦糖橘棕", "natural", 29, 0.61, 0.52, 0],
  ["蜂蜜茶棕", "natural", 38, 0.7, 0.38, 0],
  ["亚麻米金", "natural", 44, 0.82, 0.29, 0.15],
  ["香槟金", "natural", 46, 0.92, 0.19, 0.25],
  // Row 3: Fashion & Accent Shades
  ["莓果红", "vivid", 355, 0.44, 0.58, 0],
  ["玫瑰粉", "vivid", 340, 0.72, 0.4, 0.12],
  ["雾芋紫", "vivid", 282, 0.6, 0.4, 0.1],
  ["烟灰蓝", "vivid", 218, 0.5, 0.34, 0],
  ["深海青", "vivid", 184, 0.38, 0.26, 0],
  ["橄榄棕", "vivid", 76, 0.51, 0.25, 0],
  ["冷灰棕", "vivid", 32, 0.42, 0.12, 0],
];

export const HAIR_COLOR_PRESETS: HairColorPreset[] = RAW_PRESETS.map(([name, group, hue, depth, saturation, lift]) => {
  const patch = { hue, depth, saturation, lift };
  const hex = targetHex(patch);
  const [r, g, b] = hex.slice(1).match(/../g)!.map((v) => parseInt(v, 16));
  const light = 0.299 * r + 0.587 * g + 0.114 * b > 182;
  return { name, group, patch, hex, light };
});

export function describeDyeState(value: Partial<HairDyeState>): {
  hex: string;
  colorName: string;
  methodLabel: string;
} {
  const s = { ...DEFAULT_DYE_STATE, ...value };
  const hex = targetHex(s);
  const preset = HAIR_COLOR_PRESETS.find((p) => p.hex === hex);
  return {
    hex,
    colorName: preset ? preset.name : "自定义色",
    methodLabel: (HAIR_METHOD_META[s.method] ?? HAIR_METHOD_META.full).label,
  };
}

export function isLightHex(hex: string): boolean {
  const m = hex.slice(1).match(/../g);
  if (!m || m.length !== 3) return false;
  const [r, g, b] = m.map((v) => parseInt(v, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 152;
}
